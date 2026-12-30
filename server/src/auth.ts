import { NextFunction, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { config } from './config';
import { audit, exec, q1 } from './db';
import { PERMISSIONS, clientIp, newToken, safeEqual } from './lib';

export interface SessionUser {
  id: number; login: string; fullName: string; role: string; roleName: string; permissions: string[];
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request { user?: SessionUser | null }
  }
}

const DUMMY_HASH = bcrypt.hashSync('dummy-password', 10);

export function csrfToken(req: Request): string {
  const s = req.session!;
  if (!s.csrf) s.csrf = newToken();
  return s.csrf as string;
}

/** Проверка CSRF-токена из заголовка X-CSRF-Token для всех изменяющих запросов. */
export function requireCsrf(req: Request, res: Response, next: NextFunction): void {
  const token = String(req.get('x-csrf-token') ?? '');
  const own = String(req.session?.csrf ?? '');
  if (!token || !own || !safeEqual(token, own)) {
    res.status(419).json({ ok: false, error: 'Сессия устарела. Обновите страницу и повторите действие.' });
    return;
  }
  next();
}

export async function loadUser(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    req.user = null;
    const uid = req.session?.uid;
    if (uid) {
      const u = await q1<{ id: number; login: string; full_name: string; role: string; role_name: string }>(
        `SELECT u.id, u.login, u.full_name, r.code AS role, r.name AS role_name
           FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = $1 AND NOT u.is_deleted`, [uid]);
      if (u) {
        req.user = { id: u.id, login: u.login, fullName: u.full_name, role: u.role, roleName: u.role_name, permissions: PERMISSIONS[u.role] ?? [] };
      } else {
        delete req.session!.uid;
      }
    }
    next();
  } catch (e) {
    next(e);
  }
}

export function can(req: Request, perm: string): boolean {
  return !!req.user && req.user.permissions.includes(perm);
}

export function requirePerm(perm: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) { res.status(401).json({ ok: false, error: 'Требуется вход в систему.' }); return; }
    if (!can(req, perm)) {
      res.status(403).json({ ok: false, error: `У вашей роли («${req.user.roleName}») нет доступа к этому разделу.` });
      return;
    }
    next();
  };
}

/** Возвращает null при успехе или текст ошибки. */
export async function attemptLogin(req: Request, login: string, password: string): Promise<string | null> {
  const ip = clientIp(req);
  const fails = await q1<{ n: string }>(
    "SELECT count(*) AS n FROM login_attempts WHERE ip_address = $1 AND created_at > now() - interval '15 minutes'", [ip]);
  if (Number(fails?.n ?? 0) >= config.security.loginMaxFail) return 'Слишком много попыток входа. Повторите через 15 минут.';
  const u = await q1<{ id: number; password_hash: string }>(
    'SELECT id, password_hash FROM users WHERE login = $1 AND NOT is_deleted', [login]);
  // сравнение хеша выполняем всегда, чтобы не выдавать наличие логина по времени ответа
  const ok = await bcrypt.compare(password, u?.password_hash ?? DUMMY_HASH);
  if (!ok || !u) {
    await exec('INSERT INTO login_attempts (ip_address, login) VALUES ($1, $2)', [ip, login.slice(0, 50)]);
    return 'Неверный логин или пароль.';
  }
  req.session = { uid: u.id, csrf: newToken() }; // новая сессия после входа
  await exec('DELETE FROM login_attempts WHERE ip_address = $1', [ip]);
  await audit(u.id, 'login', 'users', u.id);
  return null;
}
