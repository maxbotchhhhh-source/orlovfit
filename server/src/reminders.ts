import { config } from './config';
import { q } from './db';
import { fmtWhen } from './lib';
import { notifyUser } from './notify';

/**
 * Рассылка напоминаний: клиентам, у которых завтра есть тренировка (status = booked),
 * один раз после заданного часа (по умолчанию 18:00). Метка reminder_sent_at ставится
 * одним UPDATE ... RETURNING, поэтому повторной отправки не будет даже при параллельных запусках.
 */
export async function sendTomorrowReminders(): Promise<number> {
  const rows = await q<{ id: number; client_id: number; trainer_name: string; starts_at: string }>(
    `UPDATE workouts w SET reminder_sent_at = now()
       FROM users t
      WHERE t.id = w.trainer_id AND w.status = 'booked' AND NOT w.is_deleted AND w.reminder_sent_at IS NULL
        AND w.starts_at >= (current_date + 1)::timestamptz AND w.starts_at < (current_date + 2)::timestamptz
        AND extract(hour FROM now()) >= $1
    RETURNING w.id, w.client_id, t.full_name AS trainer_name, w.starts_at`, [config.reminder.hour]);
  for (const w of rows) {
    await notifyUser(w.client_id, 'reminder',
      `Напоминание: завтра, ${fmtWhen(w.starts_at)} — тренировка с тренером ${w.trainer_name}. ` +
      `Адрес: ${config.site.address}. Если не получается прийти — отмените запись в личном кабинете.`, w.id);
  }
  return rows.length;
}

export function startReminderJob(): void {
  const run = () => sendTomorrowReminders().catch((e) => console.error('Рассылка напоминаний:', e));
  setTimeout(run, 15_000);
  setInterval(run, config.reminder.checkEveryMin * 60_000).unref();
}
