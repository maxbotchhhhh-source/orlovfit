import { config } from './config';
import { exec, q, q1 } from './db';

type Kind = 'reminder' | 'booking' | 'cancel' | 'new_lead' | 'manual';

/** Отправка сообщения пользователю в мессенджер MAX через API бота. Возвращает true при успехе. */
async function sendMax(maxUserId: string, text: string): Promise<boolean> {
  const token = config.integrations.maxToken;
  if (!token || !/^\d{1,30}$/.test(maxUserId)) return false;
  try {
    const r = await fetch(`https://platform-api.max.ru/messages?user_id=${maxUserId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: token },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(5000),
    });
    return r.ok;
  } catch {
    return false;
  }
}

/**
 * Уведомление пользователю: всегда сохраняется в кабинете (таблица notifications),
 * дополнительно уходит в MAX, если задан токен бота и клиент указал свой MAX-идентификатор.
 * Ошибки отправки не прерывают основную операцию.
 */
export async function notifyUser(userId: number, kind: Kind, text: string, workoutId: number | null = null): Promise<void> {
  const u = await q1<{ max_user_id: string | null; notify_enabled: boolean }>(
    'SELECT max_user_id, notify_enabled FROM users WHERE id = $1 AND NOT is_deleted', [userId]);
  if (!u) return;
  let status: 'none' | 'sent' | 'failed' = 'none';
  if (u.notify_enabled && u.max_user_id && config.integrations.maxToken) {
    status = (await sendMax(u.max_user_id, text)) ? 'sent' : 'failed';
  }
  await exec('INSERT INTO notifications (user_id, workout_id, kind, text, max_status) VALUES ($1,$2,$3,$4,$5)',
    [userId, workoutId, kind, text, status]);
}

/** Уведомление всем тренерам (новая заявка, запись клиента, отмена). */
export async function notifyTrainers(kind: Kind, text: string, workoutId: number | null = null): Promise<void> {
  const rows = await q<{ id: number }>(
    "SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.code = 'trainer' AND NOT u.is_deleted");
  for (const t of rows) await notifyUser(t.id, kind, text, workoutId);
}
