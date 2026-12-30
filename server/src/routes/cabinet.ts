import { Router } from 'express';
import { config } from '../config';
import { audit, exec, q, q1, withTx } from '../db';
import { requireCsrf, requirePerm } from '../auth';
import { fmtWhen } from '../lib';
import { notifyTrainers } from '../notify';

/** Личный кабинет клиента: расписание, запись на занятие, уведомления, профиль, отзыв. */
export const cabinetRouter = Router();
cabinetRouter.use(requirePerm('cabinet.use'));

const toId = (v: unknown): number | null => (/^\d+$/.test(String(v ?? '')) ? Number(v) : null);

// Профиль, свои записи, свободные окна на ближайшие 30 дней
cabinetRouter.get('/me', async (req, res, next) => {
  try {
    const uid = req.user!.id;
    const profile = await q1('SELECT id, full_name, phone, max_user_id, notify_enabled FROM users WHERE id = $1', [uid]);
    const mine = await q(
      `SELECT w.id, w.starts_at, w.duration_min, w.status, s.title AS service_title, t.full_name AS trainer_name
         FROM workouts w JOIN services s ON s.id = w.service_id JOIN users t ON t.id = w.trainer_id
        WHERE w.client_id = $1 AND NOT w.is_deleted AND w.status <> 'cancelled'
          AND w.starts_at > now() - interval '30 days'
        ORDER BY w.starts_at`, [uid]);
    const free = await q(
      `SELECT w.id, w.starts_at, w.duration_min, s.title AS service_title, t.full_name AS trainer_name
         FROM workouts w JOIN services s ON s.id = w.service_id JOIN users t ON t.id = w.trainer_id
        WHERE w.status = 'free' AND NOT w.is_deleted AND w.starts_at > now() AND w.starts_at < now() + interval '30 days'
        ORDER BY w.starts_at`);
    const services = await q('SELECT id, title FROM services WHERE NOT is_deleted ORDER BY sort_order, id');
    const review = await q1('SELECT id, is_published FROM reviews WHERE user_id = $1 AND NOT is_deleted ORDER BY id DESC LIMIT 1', [uid]);
    const done = await q1<{ n: string }>("SELECT count(*) AS n FROM workouts WHERE client_id = $1 AND status = 'done' AND NOT is_deleted", [uid]);
    res.json({ ok: true, profile, mine, free, services, review, canReview: Number(done?.n ?? 0) > 0, cancelBeforeHours: config.security.cancelBeforeHours });
  } catch (e) { next(e); }
});

// Запись на свободное занятие. Условный UPDATE гарантирует, что одно окно займёт только один клиент.
cabinetRouter.post('/book', requireCsrf, async (req, res, next) => {
  try {
    const uid = req.user!.id;
    const id = toId(req.body?.workout_id);
    if (!id) return void res.status(422).json({ ok: false, error: 'Не выбрано занятие.' });
    const active = await q1<{ n: string }>(
      "SELECT count(*) AS n FROM workouts WHERE client_id = $1 AND status = 'booked' AND starts_at > now() AND NOT is_deleted", [uid]);
    if (Number(active?.n ?? 0) >= config.security.maxActiveBookings) {
      return void res.status(422).json({ ok: false, error: `Нельзя иметь более ${config.security.maxActiveBookings} предстоящих записей.` });
    }
    const w = await q1<{ id: number; starts_at: string }>(
      `UPDATE workouts SET client_id = $1, status = 'booked', reminder_sent_at = NULL, updated_at = now()
        WHERE id = $2 AND status = 'free' AND NOT is_deleted AND starts_at > now()
        RETURNING id, starts_at`, [uid, id]);
    if (!w) return void res.status(409).json({ ok: false, error: 'Это время уже занято или прошло. Выберите другое.' });
    await audit(uid, 'update', 'workouts', id, { status: 'free', client_id: null }, { status: 'booked', client_id: uid });
    void notifyTrainers('booking', `Клиент ${req.user!.fullName} записался на ${fmtWhen(w.starts_at)}.`, id).catch(() => undefined);
    res.json({ ok: true, message: `Вы записаны на ${fmtWhen(w.starts_at)}. Напоминание придёт накануне.` });
  } catch (e) { next(e); }
});

// Отмена своей записи (окно снова становится свободным)
cabinetRouter.post('/cancel', requireCsrf, async (req, res, next) => {
  try {
    const uid = req.user!.id;
    const id = toId(req.body?.workout_id);
    if (!id) return void res.status(422).json({ ok: false, error: 'Не выбрано занятие.' });
    const w = await q1(
      `UPDATE workouts SET client_id = NULL, status = 'free', reminder_sent_at = NULL, updated_at = now()
        WHERE id = $1 AND client_id = $2 AND status = 'booked' AND NOT is_deleted
          AND starts_at > now() + ($3 * interval '1 hour')
        RETURNING id, starts_at`, [id, uid, config.security.cancelBeforeHours]);
    if (!w) return void res.status(422).json({ ok: false, error: `Отменить можно не позднее чем за ${config.security.cancelBeforeHours} ч. до начала.` });
    await audit(uid, 'update', 'workouts', id, { status: 'booked', client_id: uid }, { status: 'free', client_id: null });
    void notifyTrainers('cancel', `Клиент ${req.user!.fullName} отменил запись на ${fmtWhen(w.starts_at)}. Время снова свободно.`, id).catch(() => undefined);
    res.json({ ok: true, message: 'Запись отменена.' });
  } catch (e) { next(e); }
});

// Уведомления
cabinetRouter.get('/notifications', async (req, res, next) => {
  try {
    const rows = await q('SELECT id, kind, text, is_read, created_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 50', [req.user!.id]);
    res.json({ ok: true, notifications: rows });
  } catch (e) { next(e); }
});
cabinetRouter.post('/notifications/read', requireCsrf, async (req, res, next) => {
  try {
    await exec('UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND NOT is_read', [req.user!.id]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// Настройки уведомлений: идентификатор в MAX и согласие на рассылку
cabinetRouter.patch('/profile', requireCsrf, async (req, res, next) => {
  try {
    const uid = req.user!.id;
    const maxId = String(req.body?.max_user_id ?? '').trim();
    if (maxId !== '' && !/^\d{1,30}$/.test(maxId)) return void res.status(422).json({ ok: false, error: 'Идентификатор MAX состоит только из цифр.' });
    const notify = req.body?.notify_enabled === true;
    const old = await q1<{ max_user_id: string | null; notify_enabled: boolean }>('SELECT max_user_id, notify_enabled FROM users WHERE id = $1', [uid]);
    await exec('UPDATE users SET max_user_id = $1, notify_enabled = $2, updated_at = now() WHERE id = $3', [maxId || null, notify, uid]);
    await audit(uid, 'update', 'users', uid, { max_user_id: old?.max_user_id, notify_enabled: old?.notify_enabled }, { max_user_id: maxId || null, notify_enabled: notify });
    res.json({ ok: true, message: 'Настройки сохранены.' });
  } catch (e) { next(e); }
});

// Отзыв: привязан к клиенту и услуге, на сайте появляется после проверки администратором
cabinetRouter.post('/review', requireCsrf, async (req, res, next) => {
  try {
    const uid = req.user!.id;
    const serviceId = toId(req.body?.service_id);
    const rating = Number(req.body?.rating);
    const text = String(req.body?.text ?? '').replace(/\r\n/g, '\n').trim();
    if (!serviceId || !(await q1('SELECT 1 FROM services WHERE id = $1 AND NOT is_deleted', [serviceId]))) return void res.status(422).json({ ok: false, error: 'Выберите услугу.' });
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return void res.status(422).json({ ok: false, error: 'Оценка — от 1 до 5.' });
    if ([...text].length < 10 || [...text].length > 1500) return void res.status(422).json({ ok: false, error: 'Текст отзыва — от 10 до 1500 символов.' });
    const done = await q1("SELECT 1 FROM workouts WHERE client_id = $1 AND status = 'done' AND NOT is_deleted LIMIT 1", [uid]);
    if (!done) return void res.status(422).json({ ok: false, error: 'Оставить отзыв можно после первого проведённого занятия.' });
    const id = await withTx(async (c) => {
      const r = await c.query('INSERT INTO reviews (user_id, service_id, text, rating, is_published) VALUES ($1,$2,$3,$4,FALSE) RETURNING id', [uid, serviceId, text, rating]);
      await audit(uid, 'create', 'reviews', r.rows[0].id, {}, { service_id: serviceId, rating, text, is_published: 'false' }, c);
      return r.rows[0].id as number;
    });
    res.json({ ok: true, id, message: 'Спасибо! Отзыв появится на сайте после проверки.' });
  } catch (e) { next(e); }
});
