import path from 'path';
import fs from 'fs';
import express, { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import cookieSession from 'cookie-session';
import { config } from './config';
import { loadUser } from './auth';
import { publicRouter } from './routes/public';
import { adminRouter } from './routes/admin';
import { cabinetRouter } from './routes/cabinet';
import { trainerRouter } from './routes/trainer';
import { startReminderJob } from './reminders';

const app = express();
// сайт открывается через туннель tuna.am (reverse proxy): доверяем X-Forwarded-*
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      'script-src': ["'self'", 'https://mc.yandex.ru', 'https://api-maps.yandex.ru', 'https://yastatic.net'],
      'img-src': ["'self'", 'data:', 'https://mc.yandex.ru', 'https://*.maps.yandex.net', 'https://yandex.ru'],
      'connect-src': ["'self'", 'https://mc.yandex.ru', 'https://*.yandex.ru', 'https://*.yandex.net'],
      'frame-src': ["'self'", 'https://yandex.ru'],
      'upgrade-insecure-requests': null,
    },
  },
  crossOriginEmbedderPolicy: false,
}));
app.use(express.json({ limit: '50kb' }));
app.use(cookieSession({
  name: 'sid',
  keys: [config.sessionSecret],
  httpOnly: true,
  sameSite: 'lax',
  maxAge: 8 * 60 * 60 * 1000,
}));
app.use('/api', loadUser, publicRouter);
app.use('/api/admin', adminRouter);
app.use('/api/cabinet', cabinetRouter);
app.use('/api/trainer', trainerRouter);
app.use('/api', (_req, res) => { res.status(404).json({ ok: false, error: 'Не найдено' }); });

// клиентское приложение (Vite build)
const dist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { maxAge: config.isProd ? '7d' : 0, index: false }));
  app.get('*', (_req, res) => { res.sendFile(path.join(dist, 'index.html')); });
}

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ ok: false, error: config.isProd ? 'Внутренняя ошибка сервера' : err.message });
});

app.listen(config.port, () => {
  console.log(`Сервер запущен: http://localhost:${config.port}`);
  startReminderJob();
});
