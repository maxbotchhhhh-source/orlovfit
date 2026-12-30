import { Router } from 'express';
import { audit, exec, q, q1, withTx } from '../db';
import { requireCsrf, requirePerm } from '../auth';
import { LEAD_STATUSES, WORKOUT_STATUSES, fmtWhen, isDate, isTime } from '../lib';
import { notifyUser } from '../notify';

/** Кабинет тренера: расписание (день / неделя / месяц), новые заявки, клиенты, уведомления клиентам. */
export const trainerRouter = Router();

const toId = (v: unknown): number | null => (/^\d+$/.test(String(v ?? '')) ? Number(v) : null);
const bad = (res: import('express').Response, error: string) => res.status(422).json({ ok: false, error });

// ---- сводка для главной страницы кабинета ----
trainerRouter.get('/summary', requirePerm('schedule.manage'), async (_req, res, next) => {
  try {
    const row = await q1(
      `SELECT
         (SELECT count(*) FROM leads WHERE status = 'new' AND NOT is_deleted)::int AS new_leads,
         (SELECT count(*) FROM workouts WHERE status = 'booked' AND NOT is_deleted
             AND starts_at >= current_date::timestamptz AND starts_at < (current_date + 1)::timestamptz)::int AS today,
         (SELECT count(*) FROM workouts WHERE status = 'booked' AND NOT is_deleted
             AND starts_at >= (current_date + 1)::timestamptz AND starts_at < (current_date + 2)::timestamptz)::int AS tomorrow,
         (SELECT count(*) FROM workouts WHERE status = 'free' AND NOT is_deleted AND starts_at > now())::int AS free_slots`);
    res.json({ ok: true, ...row });
  } catch (e) { next(e); }
});

// ---- расписание: ?from=YYYY-MM-DD&to=YYYY-MM-DD (включительно) ----
trainerRouter.get('/schedule', requirePerm('schedule.manage'), async (req, res, next) => {
  try {
    const { from, to } = req.query;
    if (!isDate(from) || !isDate(to) || Date.parse(to) < Date.parse(from) || Date.parse(to) - Date.parse(from) > 62 * 86400000) {
      return void bad(res, 'Укажите период (не более 62 дней).');
    }
    const rows = await q(
      `SELECT w.id, w.starts_at, w.duration_min, w.status, w.reminder_sent_at, w.service_id,
              s.title AS service_title, c.id AS client_id, c.full_name AS client_name, c.phone AS client_phone
         FROM workouts w JOIN services s ON s.id = w.service_id LEFT JOIN users c ON c.id = w.client_id
        WHERE NOT w.is_deleted AND w.status <> 'cancelled'
          AND w.starts_at >= $1::date::timestamptz AND w.starts_at < ($2::date + 1)::timestamptz
        ORDER BY w.starts_at`, [from, to]);
    const services = await q('SELECT id, title FROM services WHERE NOT is_deleted ORDER BY sort_order, id');
    res.json({ ok: true, workouts: rows, services, statuses: WORKOUT_STATUSES });
  } catch (e) { next(e); }
});

// ---- создание свободных окон: дата, время, длительность, повтор по неделям ----
trainerRouter.post('/slots', requireCsrf, requirePerm('schedule.manage'), async (req, res, next) => {
  try {
    const b = req.body ?? {};
    const serviceId = toId(b.service_id);
    const duration = Number(b.duration_min ?? 60);
    const weeks = Math.min(Math.max(Number(b.repeat_weeks ?? 1) || 1, 1), 12);
    if (!isDate(b.date) || !isTime(b.time)) return void bad(res, 'Укажите дату и время.');
    if (!serviceId || !(await q1('SELECT 1 FROM services WHERE id = $1 AND NOT is_deleted', [serviceId]))) return void bad(res, 'Выберите услугу.');
    if (!Number.isInteger(duration) || duration < 15 || duration > 180) return void bad(res, 'Длительность — от 15 до 180 минут.');
    const uid = req.user!.id;
    let created = 0;
    let skipped = 0;
    await withTx(async (c) => {
      for (let i = 0; i < weeks; i++) {
        const exists = await c.query(
          `SELECT 1 FROM workouts WHERE trainer_id = $1 AND NOT is_deleted AND status <> 'cancelled'
              AND tstzrange(starts_at, starts_at + duration_min * interval '1 minute')
               && tstzrange(($2::date + $3::int * 7 + $4::time)::timestamptz, ($2::date + $3::int * 7 + $4::time)::timestamptz + $5 * interval '1 minute')`,
          [uid, b.date, i, b.time, duration]);
        if (exists.rowCount) { skipped++; continue; }
        const r = await c.query(
          `INSERT INTO workouts (trainer_id, service_id, starts_at, duration_min)
           VALUES ($1, $2, ($3::date + $4::int * 7 + $5::time)::timestamptz, $6)
           RETURNING id, starts_at`, [uid, serviceId, b.date, i, b.time, duration]);
        await audit(uid, 'create', 'workouts', r.rows[0].id, {}, { starts_at: r.rows[0].starts_at, service_id: serviceId, duration_min: duration, status: 'free' }, c);
        created++;
      }
    });
    if (!created) return void bad(res, 'На это время уже есть занятие.');
    res.json({ ok: true, created, skipped, message: `Добавлено окон: ${created}${skipped ? `, пропущено (время занято): ${skipped}` : ''}.` });
  } catch (e) { next(e); }
});

// ---- смена статуса: проведено / не пришёл / отменить (с уведомлением клиента) ----
trainerRouter.patch('/workouts/:id', requireCsrf, requirePerm('schedule.manage'), async (req, res, next) => {
  try {
    const id = toId(req.params.id);
    const status = String(req.body?.status ?? '');
    if (!id || !['done', 'no_show', 'cancelled'].includes(status)) return void bad(res, 'Недопустимое действие.');
    const w = await q1<{ id: number; status: string; client_id: number | null; starts_at: string }>(
      'SELECT id, status, client_id, starts_at FROM workouts WHERE id = $1 AND NOT is_deleted', [id]);
    if (!w) return void res.status(404).json({ ok: false, error: 'Занятие не найдено.' });
    if (w.status === 'free') {
      if (status !== 'cancelled') return void bad(res, 'Свободное окно можно только удалить.');
      await exec('UPDATE workouts SET is_deleted = TRUE, deleted_by = $1, updated_at = now() WHERE id = $2', [req.user!.id, id]);
      await audit(req.user!.id, 'delete', 'workouts', id, { is_deleted: 'false' }, { is_deleted: 'true' });
      return void res.json({ ok: true, message: 'Окно удалено.' });
    }
    if (w.status !== 'booked') return void bad(res, 'Статус этого занятия уже изменён.');
    if (status !== 'cancelled' && new Date(w.starts_at) > new Date()) return void bad(res, 'Отметить можно только начавшееся занятие.');
    await exec('UPDATE workouts SET status = $1, updated_at = now() WHERE id = $2', [status, id]);
    await audit(req.user!.id, 'update', 'workouts', id, { status: 'booked' }, { status });
    if (status === 'cancelled' && w.client_id) {
      await notifyUser(w.client_id, 'cancel', `Тренер отменил тренировку ${fmtWhen(w.starts_at)}. Выберите другое время в личном кабинете.`, id);
    }
    res.json({ ok: true, message: `Статус занятия: «${WORKOUT_STATUSES[status]}».` });
  } catch (e) { next(e); }
});

// ---- ручное уведомление клиента о предстоящей тренировке ----
trainerRouter.post('/workouts/:id/notify', requireCsrf, requirePerm('schedule.manage'), async (req, res, next) => {
  try {
    const id = toId(req.params.id);
    const w = id ? await q1<{ client_id: number | null; starts_at: string }>(
      "SELECT client_id, starts_at FROM workouts WHERE id = $1 AND status = 'booked' AND NOT is_deleted AND starts_at > now()", [id]) : null;
    if (!w || !w.client_id) return void bad(res, 'Уведомить можно клиента с предстоящей записью.');
    await notifyUser(w.client_id, 'manual', `Напоминаю: тренировка ${fmtWhen(w.starts_at)}. До встречи!`, id);
    res.json({ ok: true, message: 'Клиент уведомлён.' });
  } catch (e) { next(e); }
});

// ---- заявки (видит только тренер) ----
trainerRouter.get('/leads', requirePerm('leads.view'), async (req, res, next) => {
  try {
    const filter = typeof req.query.status === 'string' && LEAD_STATUSES[req.query.status] ? req.query.status : '';
    const counts = await q<{ status: string; n: string }>('SELECT status, count(*) AS n FROM leads WHERE NOT is_deleted GROUP BY status');
    const leads = await q(
      `SELECT l.*, s.title AS service_title, t.title AS tariff_title, u.full_name AS processed_name
         FROM leads l
         LEFT JOIN services s ON s.id = l.service_id
         LEFT JOIN tariffs t ON t.id = l.tariff_id
         LEFT JOIN users u ON u.id = l.processed_by
        WHERE NOT l.is_deleted AND ($1::text = '' OR l.status = $1)
        ORDER BY (l.status = 'new') DESC, l.created_at DESC, l.id DESC LIMIT 300`, [filter]);
    res.json({ ok: true, filter, leads, statuses: LEAD_STATUSES, counts: Object.fromEntries(counts.map((c) => [c.status, Number(c.n)])) });
  } catch (e) { next(e); }
});

trainerRouter.patch('/leads/:id', requireCsrf, requirePerm('leads.edit'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const status = String(req.body?.status ?? '');
    const old = await q1<{ status: string; processed_by: number | null }>('SELECT status, processed_by FROM leads WHERE id = $1 AND NOT is_deleted', [id]);
    if (!old || !LEAD_STATUSES[status]) return void res.status(404).json({ ok: false, error: 'Заявка или статус не найдены.' });
    if (old.status !== status) {
      const uid = req.user!.id;
      await exec('UPDATE leads SET status = $1, processed_by = $2, updated_at = now() WHERE id = $3', [status, uid, id]);
      await audit(uid, 'update', 'leads', id, { status: old.status, processed_by: old.processed_by }, { status, processed_by: uid });
    }
    res.json({ ok: true, message: `Статус заявки #${id} изменён на «${LEAD_STATUSES[status]}».` });
  } catch (e) { next(e); }
});

// ---- клиенты ----
trainerRouter.get('/clients', requirePerm('clients.view'), async (_req, res, next) => {
  try {
    const rows = await q(
      `SELECT u.id, u.full_name, u.phone, u.max_user_id IS NOT NULL AS has_max, u.notify_enabled,
              count(w.id) FILTER (WHERE w.status = 'done')::int AS done,
              count(w.id) FILTER (WHERE w.status = 'booked' AND w.starts_at > now())::int AS upcoming,
              min(w.starts_at) FILTER (WHERE w.status = 'booked' AND w.starts_at > now()) AS next_at
         FROM users u JOIN roles r ON r.id = u.role_id AND r.code = 'client'
         LEFT JOIN workouts w ON w.client_id = u.id AND NOT w.is_deleted
        WHERE NOT u.is_deleted GROUP BY u.id ORDER BY u.full_name`);
    res.json({ ok: true, clients: rows });
  } catch (e) { next(e); }
});

// ---- уведомления тренера ----
trainerRouter.get('/notifications', requirePerm('schedule.manage'), async (req, res, next) => {
  try {
    res.json({ ok: true, notifications: await q('SELECT id, kind, text, is_read, created_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 30', [req.user!.id]) });
  } catch (e) { next(e); }
});
trainerRouter.post('/notifications/read', requireCsrf, requirePerm('schedule.manage'), async (req, res, next) => {
  try {
    await exec('UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND NOT is_read', [req.user!.id]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});
