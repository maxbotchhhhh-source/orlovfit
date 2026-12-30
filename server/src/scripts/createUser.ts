// npm run user:create -- <логин> <пароль> <admin|manager> "ФИО"
import bcrypt from 'bcryptjs';
import { pool } from '../db';

async function main() {
  const [login, password, role, fullName] = process.argv.slice(2);
  if (!login || !password || !role || !fullName) {
    console.error('Использование: npm run user:create -- <логин> <пароль> <admin|manager> "ФИО"');
    process.exit(1);
  }
  await pool.query(
    'INSERT INTO users (role_id, login, password_hash, full_name) VALUES ((SELECT id FROM roles WHERE code = $1), $2, $3, $4)',
    [role, login, await bcrypt.hash(password, 10), fullName],
  );
  console.log(`Пользователь ${login} создан.`);
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
