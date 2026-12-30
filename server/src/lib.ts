import { Request } from 'express';
import crypto from 'crypto';
import { config } from './config';

/** Телефон -> «+7 (XXX) XXX-XX-XX» или null, если формат неверный. */
export function normalizePhone(raw: string): string | null {
  let d = raw.replace(/\D+/g, '');
  if (d.length === 11 && (d[0] === '7' || d[0] === '8')) d = d.slice(1);
  if (d.length !== 10 || !['9', '3', '4', '8'].includes(d[0])) return null;
  return `+7 (${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6, 8)}-${d.slice(8, 10)}`;
}

export function clientIp(req: Request): string {
  return (req.ip ?? '').replace(/^::ffff:/, '').slice(0, 45);
}

export const LEAD_STATUSES: Record<string, string> = {
  new: 'Новая', in_progress: 'В работе', done: 'Обработана', rejected: 'Отклонена',
};

export const WORKOUT_STATUSES: Record<string, string> = {
  free: 'Свободно', booked: 'Записан', done: 'Проведено', no_show: 'Не пришёл', cancelled: 'Отменено',
};

/** Права ролей. Заявки (leads.*) доступны только тренеру. */
export const PERMISSIONS: Record<string, string[]> = {
  admin: ['services.edit', 'tariffs.edit', 'reviews.edit', 'users.edit', 'audit.view'],
  trainer: ['leads.view', 'leads.edit', 'schedule.manage', 'clients.view'],
  client: ['cabinet.use'],
};

const TZ = 'Europe/Samara';
/** «пн, 28.12 в 18:00» в часовом поясе тренера. */
export function fmtWhen(d: Date | string): string {
  const x = new Date(d);
  const day = new Intl.DateTimeFormat('ru-RU', { timeZone: TZ, weekday: 'short', day: '2-digit', month: '2-digit' }).format(x);
  const time = new Intl.DateTimeFormat('ru-RU', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(x);
  return `${day} в ${time}`;
}

export const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
export const isTime = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

export function newToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
