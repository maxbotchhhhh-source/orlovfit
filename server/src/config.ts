import 'dotenv/config';

const isProd = process.env.NODE_ENV === 'production';
const sessionSecret = process.env.SESSION_SECRET ?? 'dev-secret-change-me';
if (isProd && (sessionSecret === 'dev-secret-change-me' || sessionSecret === 'change-me')) {
  throw new Error('Задайте SESSION_SECRET в .env (openssl rand -hex 32)');
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  isProd,
  sessionSecret,
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://orlov:orlov_pass@localhost:5432/orlov_fitness',
  site: {
    name: 'Максим Орлов — персональный тренер',
    trainer: 'Максим Орлов',
    url: process.env.SITE_URL ?? '',
    phone: '+7 (900) 000-00-00', // заменить на реальный
    email: 'info@example.ru',
    max: process.env.MAX_LINK ?? 'https://max.ru/', // ссылка на аккаунт тренера в мессенджере MAX (единственный мессенджер для связи)
    vk: 'https://vk.com/',
    address: 'г. Тольятти, ул. Мира, 1 (фитнес-студия)',
    mapLat: 53.5078,
    mapLon: 49.4204,
    workHours: 'Ежедневно, 07:00 – 22:00',
    operator: 'Орлов Максим (оператор персональных данных)',
  },
  reminder: {
    hour: Number(process.env.REMINDER_HOUR ?? 18), // с этого часа клиентам уходит напоминание о тренировке на завтра
    checkEveryMin: 10, // как часто сервер проверяет, не пора ли разослать напоминания
  },
  integrations: {
    ymapsKey: process.env.YMAPS_KEY ?? '',
    metrikaId: Number(process.env.METRIKA_ID ?? 0) || 0,
    maxToken: process.env.MAX_BOT_TOKEN ?? '', // токен бота MAX для рассылки уведомлений (необязательно)
  },
  security: {
    leadCooldownSec: 300, // не чаще 1 заявки с номера в 5 минут
    leadIpLimit: 10, // не более N заявок с одного IP в час
    loginMaxFail: 5, // неудачных входов за 15 минут
    maxActiveBookings: 10, // не более N предстоящих записей у одного клиента
    cancelBeforeHours: 2, // клиент может отменить запись не позже чем за N часов
  },
};
