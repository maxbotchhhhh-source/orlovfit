import { Router } from 'express';
import { requirePerm } from '../auth';
import { q, q1 } from '../db';
import { crudRouter } from '../crud';

export const adminRouter = Router();

// ---- журнал ----
adminRouter.get('/audit', requirePerm('audit.view'), async (req, res, next) => {
  try {
    const per = 50;
    const page = Math.max(1, Number(req.query.p ?? 1) || 1);
    const total = Number((await q1<{ n: string }>('SELECT count(*) AS n FROM audit_log'))?.n ?? 0);
    const rows = await q(
      `SELECT a.*, u.login, u.full_name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
        ORDER BY a.created_at DESC, a.id DESC LIMIT $1 OFFSET $2`, [per, (page - 1) * per]);
    res.json({ ok: true, rows, total, page, per });
  } catch (e) { next(e); }
});

// ---- справочники: services, tariffs, reviews, users ----
adminRouter.use('/', crudRouter());
