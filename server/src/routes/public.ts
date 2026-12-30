import { Router } from 'express';
import { config } from '../config';
import bcrypt from 'bcryptjs';
import { audit, exec, q, q1 } from '../db';
import { attemptLogin, csrfToken, requireCsrf } from '../auth';
import { clientIp, normalizePhone } from '../lib';
import { notifyTrainers } from '../notify';

export const publicRouter = Router();

/** Текущая сессия: CSRF-токен и пользователь (если вошёл). */
publicRouter.get('/session', (req, res) => {
  res.json({ csrf: csrfToken(req), user: req.user ?? null });
});

/** Публичные данные для лендинга: настройки сайта, услуги, тарифы, опубликованные отзывы. */
publicRouter.get('/content', async (_req, res, next) => {
  try {
    const services = await q('SELECT id, title, description, format FROM services WHERE NOT is_deleted ORDER BY sort_order, id');
    const tariffs = await q(
      `SELECT t.id, t.service_id, t.title, t.description, t.price::float AS price, t.sessions_count, t.is_featured, s.title AS service_title
         FROM tariffs t JOIN services s ON s.id = t.service_id
        WHERE NOT t.is_deleted AND NOT s.is_deleted ORDER BY t.sort_order, t.id`);
    // имя автора берётся из его учётной записи и сокращается («Анна К.»)
    const reviews = await q(
      `SELECT r.id, u.full_name AS full_name, r.text, r.rating, s.title AS service_title
         FROM reviews r JOIN users u ON u.id = r.user_id JOIN services s ON s.id = r.service_id
        WHERE r.is_published AND NOT r.is_deleted ORDER BY r.created_at DESC, r.id DESC`);
    for (const r of reviews) {
      const [first, last] = String(r.full_name).split(' ');
      r.client_name = last ? `${first} ${last[0]}.` : first;
      delete r.full_name;
    }
    res.json({
      site: config.site,
      integrations: { ymapsKey: config.integrations.ymapsKey, metrikaId: config.integrations.metrikaId },
      services, tariffs, reviews,
    });
  } catch (e) { next(e); }
});

const fail = (res: import('express').Response, code: number, error: string, field?: string) =>
  res.status(code).json({ ok: false, error, field: field ?? null });

const toId = (v: unknown): number | null => (/^\d+$/.test(String(v ?? '')) ? Number(v) : null);

/** Приём заявки на пробное занятие (JSON). */
publicRouter.post('/lead', requireCsrf, async (req, res, next) => {
  try {
    const b = (req.body ?? {}) as Record<string, unknown>;
    // Антиспам: honeypot и слишком быстрая отправка (< 2 сек. после открытия формы)
    if (String(b.website ?? '').trim() !== '') { res.json({ ok: true }); return; } // боту делаем вид, что всё хорошо
    const elapsed = Number(b.elapsed ?? -1); // мс с момента открытия формы (время считает клиент)
    if (elapsed >= 0 && elapsed < 2000) return void fail(res, 429, 'Слишком быстрая отправка. Попробуйте ещё раз.');

    const name = String(b.name ?? '').replace(/\s+/gu, ' ').trim();
    const phone = normalizePhone(String(b.phone ?? ''));
    const comment = String(b.comment ?? '').trim();
    const consent = b.consent === true || b.consent === 'true' || b.consent === 1 || b.consent === '1';

    if (name === '' || [...name].length > 100) return void fail(res, 422, 'Введите имя (не более 100 символов).', 'name');
    if (!/^[\p{L}\p{M}\s.'\-]+$/u.test(name)) return void fail(res, 422, 'Имя может содержать только буквы, пробел и дефис.', 'name');
    if (phone === null) return void fail(res, 422, 'Укажите телефон в формате +7 (XXX) XXX-XX-XX.', 'phone');
    if (!consent) return void fail(res, 422, 'Необходимо согласие на обработку персональных данных.', 'consent');
    if ([...comment].length > 1000) return void fail(res, 422, 'Комментарий слишком длинный (до 1000 символов).', 'comment');

    // Ссылочная целостность: услуга и тариф должны существовать
    const serviceId = toId(b.service_id);
    const tariffId = toId(b.tariff_id);
    let service = serviceId ? await q1<{ id: number; title: string }>('SELECT id, title FROM services WHERE id = $1 AND NOT is_deleted', [serviceId]) : null;
    const tariff = tariffId ? await q1<{ id: number; title: string; service_id: number }>('SELECT id, title, service_id FROM tariffs WHERE id = $1 AND NOT is_deleted', [tariffId]) : null;
    if (tariff && !service) service = await q1('SELECT id, title FROM services WHERE id = $1 AND NOT is_deleted', [tariff.service_id]);

    // Ограничения частоты: 1 заявка с номера в 5 минут, не более N с IP в час
    const ip = clientIp(req);
    const dup = await q1("SELECT 1 FROM leads WHERE phone = $1 AND created_at > now() - ($2 * interval '1 second')", [phone, config.security.leadCooldownSec]);
    if (dup) return void fail(res, 429, 'Заявка с этого номера уже отправлена. Повторить можно через 5 минут.', 'phone');
    const byIp = await q1<{ n: string }>("SELECT count(*) AS n FROM leads WHERE ip_address = $1 AND created_at > now() - interval '1 hour'", [ip]);
    if (Number(byIp?.n ?? 0) >= config.security.leadIpLimit) return void fail(res, 429, 'Слишком много заявок. Попробуйте позже или позвоните по телефону.');

    let utm = String(b.utm ?? '').trim().slice(0, 255);
    if (!/^[\w\-=&%.+?]*$/u.test(utm)) utm = '';

    const row = await q1<{ id: number }>(
      `INSERT INTO leads (service_id, tariff_id, client_id, name, phone, comment, consent, source_url, ip_address)
       VALUES ($1,$2,(SELECT id FROM users WHERE phone = $4 AND NOT is_deleted),$3,$4,$5,TRUE,$6,$7) RETURNING id`,
      [service?.id ?? null, tariff?.id ?? null, name, phone, comment, utm, ip]);
    const id = row!.id;

    await audit(null, 'create', 'leads', id, {}, {
      name, phone, service_id: service?.id ?? null, tariff_id: tariff?.id ?? null, comment, status: 'new', consent: 'true',
    });
    // заявка видна только тренеру: уведомление приходит ему в кабинет (и в MAX)
    void notifyTrainers('new_lead',
      `Новая заявка #${id}: ${name}, ${phone}. Услуга: ${service?.title ?? '—'}. Тариф: ${tariff?.title ?? '—'}. Комментарий: ${comment || '—'}`)
      .catch(() => undefined);

    res.json({ ok: true, id });
  } catch (e) { next(e); }
});

// ---- единый вход и регистрация клиентов ----
/** Вход для всех ролей. В поле «логин» клиент может ввести номер телефона. */
publicRouter.post('/auth/login', requireCsrf, async (req, res, next) => {
  try {
    if (req.user) return void res.json({ ok: true, csrf: csrfToken(req) });
    let login = String(req.body?.login ?? '').trim();
    const ph = normalizePhone(login);
    if (ph) login = ph.replace(/\D/g, '');
    const error = await attemptLogin(req, login, String(req.body?.password ?? ''));
    if (error) return void res.status(401).json({ ok: false, error });
    res.json({ ok: true, csrf: csrfToken(req) });
  } catch (e) { next(e); }
});

publicRouter.post('/auth/logout', requireCsrf, async (req, res, next) => {
  try {
    if (req.user) await audit(req.user.id, 'logout', 'users', req.user.id);
    req.session = null;
    res.json({ ok: true });
  } catch (e) { next(e); }
});

/** Самостоятельная регистрация клиента: ФИО, телефон, пароль. Логином служит номер телефона (11 цифр). */
publicRouter.post('/auth/register', requireCsrf, async (req, res, next) => {
  try {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const name = String(b.name ?? '').replace(/\s+/gu, ' ').trim();
    const phone = normalizePhone(String(b.phone ?? ''));
    const password = String(b.password ?? '');
    const consent = b.consent === true;
    if (name === '' || [...name].length > 150 || !/^[\p{L}\p{M}\s.'\-]+$/u.test(name)) return void fail(res, 422, 'Введите имя и фамилию (только буквы).', 'name');
    if (phone === null) return void fail(res, 422, 'Укажите телефон в формате +7 (XXX) XXX-XX-XX.', 'phone');
    if ([...password].length < 8) return void fail(res, 422, 'Пароль должен содержать не менее 8 символов.', 'password');
    if (!consent) return void fail(res, 422, 'Необходимо согласие на обработку персональных данных.', 'consent');
    const login = phone.replace(/\D/g, '');
    const dup = await q1('SELECT 1 FROM users WHERE login = $1 OR phone = $2', [login, phone]);
    if (dup) return void fail(res, 422, 'Клиент с таким телефоном уже зарегистрирован. Войдите в кабинет.', 'phone');
    const hash = await bcrypt.hash(password, 10);
    const row = await q1<{ id: number }>(
      `INSERT INTO users (role_id, login, password_hash, full_name, phone)
       VALUES ((SELECT id FROM roles WHERE code = 'client'), $1, $2, $3, $4) RETURNING id`, [login, hash, name, phone]);
    await audit(null, 'create', 'users', row!.id, {}, { login, full_name: name, phone, role: 'client' });
    // привязываем ранее оставленные заявки с этим телефоном
    await exec('UPDATE leads SET client_id = $1 WHERE phone = $2 AND client_id IS NULL', [row!.id, phone]);
    const error = await attemptLogin(req, login, password);
    if (error) return void res.status(500).json({ ok: false, error });
    res.json({ ok: true, csrf: csrfToken(req) });
  } catch (e) { next(e); }
});
