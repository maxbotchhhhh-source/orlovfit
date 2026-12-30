# ОрловFIT — React + Express + PostgreSQL

Сайт фитнес-тренера Максима Орлова (Тольятти).

| Слой | Технологии |
|---|---|
| Клиент | React 18, TypeScript, Vite, react-router-dom |
| Сервер | Node.js, Express 4, TypeScript, pg, bcryptjs, helmet, cookie-session |
| БД | PostgreSQL 15/16 (`database/schema.sql`, `database/seed.sql`) |
| Хостинг | tuna.am (туннель к локальному серверу) |

Один процесс Express отдаёт и API (`/api`, `/api/cabinet`, `/api/trainer`, `/api/admin`), и собранный клиент (`client/dist`).

## 1. Установка
```bash
npm install                      # ставит зависимости client и server (workspaces)
cp .env.example .env             # отредактируйте DATABASE_URL, SESSION_SECRET и контакты
```
Создайте БД и пользователя:
```sql
CREATE USER orlov WITH PASSWORD 'orlov_pass';
CREATE DATABASE orlov_fitness OWNER orlov;
```
Установка схемы, тестовых данных и администратора:
```bash
npm run db:install               # пароль администратора будет выведен в консоль
npm run user:create              # (опционально) создать ещё пользователя
```

## 2. Разработка
```bash
npm run dev:server               # API на :3000
npm run dev:client               # Vite на :5173 (прокси /api → :3000)
```

## 3. Продакшен + tuna.am
```bash
npm run build                    # сборка client/dist и server/dist
NODE_ENV=production npm start    # сервер на http://localhost:3000
```
В другом терминале (https://tuna.am — установите клиент и выполните `tuna config save-token <токен>`):
```bash
tuna http 3000                   # выдаст публичный https-адрес
```
Укажите этот адрес в `.env` (`SITE_URL=...`). Сервер уже работает с `trust proxy`, cookie получают флаг `secure` автоматически.

## 4. Роли и кабинеты
| Роль | Адрес | Что доступно |
|---|---|---|
| Клиент | `/cabinet` | регистрация по телефону; расписание свободных окон и кнопка «Записаться»; отмена записи; уведомления о предстоящей тренировке; рассылка в MAX; отзыв после первого занятия |
| Тренер (Максим) | `/trainer` | расписание (день / неделя / месяц), добавление свободных окон, новые заявки, клиенты, кнопка «Уведомить клиента», отметка «Проведено / Не пришёл», отмена |
| Администратор | `/admin` | услуги, тарифы, отзывы (проверка и публикация), пользователи, журнал действий. Заявки администратор не видит |

Заявки с сайта и связь с тренером — только через мессенджер MAX (Telegram и WhatsApp с сайта убраны).

Логины после `npm run db:install`: администратор (`admin`) и тренер (`trainer`), пароли выводятся в консоль.

### Рассылка о тренировке на следующий день
Сервер раз в 10 минут проверяет записи на завтра. После 18:00 (`REMINDER_HOUR`) каждому клиенту один раз уходит напоминание: оно появляется в кабинете и, если в `.env` задан `MAX_BOT_TOKEN`, а клиент указал свой идентификатор MAX и согласился на рассылку, — в мессенджер MAX. Тренер может отправить напоминание вручную кнопкой «Уведомить клиента».

Удаление данных — мягкое, все изменения пишутся в журнал.

## Структура
```
client/   React-приложение (src/pages, src/admin, src/components, src/lib)
server/   Express API (src/routes, crud.ts, auth.ts, db.ts, scripts/)
database/ schema.sql, seed.sql
```
