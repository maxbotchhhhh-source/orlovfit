// Установка БД: npm run db:install -- [логин_админа] [пароль_админа] [пароль_тренера]
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { pool, q1 } from '../db';

async function main() {
  const login = process.argv[2] ?? 'admin';
  const password = process.argv[3] ?? crypto.randomBytes(6).toString('hex');
  const exists = await q1<{ t: string | null }>("SELECT to_regclass('public.users') AS t");
  if (exists?.t) {
    console.error('Таблицы уже существуют. Для создания пользователя: npm run user:create -- <логин> <пароль> <admin|manager> "ФИО"');
    process.exit(1);
  }
  const dir = path.resolve(__dirname, '../../../database');
  await pool.query(fs.readFileSync(path.join(dir, 'schema.sql'), 'utf8'));
  await pool.query(fs.readFileSync(path.join(dir, 'seed.sql'), 'utf8'));
  await pool.query(
    'INSERT INTO users (role_id, login, password_hash, full_name) VALUES ((SELECT id FROM roles WHERE code = $1), $2, $3, $4)',
    ['admin', login, await bcrypt.hash(password, 10), 'Максим Орлов'],
  );
  const trainerPass = process.argv[4] ?? crypto.randomBytes(6).toString('hex');
  await pool.query(
    'INSERT INTO users (role_id, login, password_hash, full_name, phone) VALUES ((SELECT id FROM roles WHERE code = $1), $2, $3, $4, $5)',
    ['trainer', 'trainer', await bcrypt.hash(trainerPass, 10), 'Максим Орлов', '+7 (900) 000-00-00'],
  );
  // демо-расписание: свободные окна на ближайшие 14 дней и две тестовые записи
  await pool.query(`
    INSERT INTO workouts (trainer_id, service_id, starts_at, duration_min)
    SELECT (SELECT id FROM users WHERE login = 'trainer'), 1, (d::date + h * interval '1 hour')::timestamptz, 60
      FROM generate_series(current_date + 1, current_date + 14, interval '1 day') d, unnest(ARRAY[9, 10, 11, 17, 18, 19]) h
     WHERE extract(isodow FROM d) < 7`);
  await pool.query(`
    UPDATE workouts SET status = 'booked', client_id = (SELECT id FROM users WHERE login = 'demo_anna')
     WHERE id = (SELECT id FROM workouts WHERE starts_at >= (current_date + 1)::timestamptz ORDER BY starts_at LIMIT 1)`);
  console.log(`База данных создана.
Администратор (сайт): логин «${login}», пароль «${password}»
Тренер (кабинет /trainer): логин «trainer», пароль «${trainerPass}»
Сразу смените пароли в разделе «Пользователи».`);
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
