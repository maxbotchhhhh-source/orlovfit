import bcrypt from 'bcryptjs';
import { Request, Response, NextFunction, Router } from 'express';
import { audit, q, q1, exec, withTx } from './db';
import { requireCsrf, requirePerm } from './auth';

type FieldType = 'text' | 'textarea' | 'number' | 'select' | 'checkbox' | 'password';
export interface Field {
  type: FieldType; label: string; required?: boolean; requiredOnCreate?: boolean;
  max?: number; min?: number; step?: string; default?: string | number | boolean; rows?: number; hint?: string;
  options?: Record<string, string>; optionsFrom?: 'services' | 'roles' | 'clients';
}
type Row = Record<string, any>;
interface Resource {
  table: string; perm: string; fields: Record<string, Field>; listSql: string;
  validate?: (vals: Record<string, string>, existing: Row | null, userId: number) => Promise<string | null>;
  canDelete?: (row: Row, userId: number) => Promise<string | null>;
}

export const RESOURCES: Record<string, Resource> = {
  services: {
    table: 'services', perm: 'services.edit',
    fields: {
      title: { type: 'text', label: 'Название', required: true, max: 150 },
      format: { type: 'select', label: 'Формат', required: true, options: { 'очно': 'Очно', 'онлайн': 'Онлайн' } },
      sort_order: { type: 'number', label: 'Порядок вывода', default: 10, min: 0, max: 9999 },
      description: { type: 'textarea', label: 'Описание', required: true, max: 1000 },
    },
    listSql: 'SELECT * FROM services WHERE NOT is_deleted ORDER BY sort_order, id',
    canDelete: async (row) => {
      const n = await q1<{ n: string }>('SELECT count(*) AS n FROM tariffs WHERE service_id = $1 AND NOT is_deleted', [row.id]);
      return Number(n?.n) > 0 ? 'Нельзя удалить услугу: к ней привязаны тарифы. Сначала удалите или перенесите тарифы.' : null;
    },
  },
  tariffs: {
    table: 'tariffs', perm: 'tariffs.edit',
    fields: {
      service_id: { type: 'select', label: 'Услуга', required: true, optionsFrom: 'services' },
      title: { type: 'text', label: 'Название', required: true, max: 100 },
      price: { type: 'number', label: 'Цена, ₽', required: true, min: 0, max: 10000000, step: '0.01' },
      sessions_count: { type: 'number', label: 'Количество занятий', required: true, min: 1, max: 1000 },
      sort_order: { type: 'number', label: 'Порядок вывода', default: 10, min: 0, max: 9999 },
      is_featured: { type: 'checkbox', label: 'Выделить как «Популярный»' },
      description: { type: 'textarea', label: 'Что входит (каждый пункт с новой строки)', rows: 5, max: 1000 },
    },
    listSql: `SELECT t.*, t.price::float AS price, s.title AS service_title FROM tariffs t JOIN services s ON s.id = t.service_id
              WHERE NOT t.is_deleted ORDER BY t.sort_order, t.id`,
    validate: async (v) => (v.sessions_count !== '' && !/^\+?\d+$/.test(v.sessions_count) ? 'Количество занятий — целое число.' : null),
  },
  reviews: {
    table: 'reviews', perm: 'reviews.edit',
    fields: {
      user_id: { type: 'select', label: 'Клиент (автор)', required: true, optionsFrom: 'clients' },
      service_id: { type: 'select', label: 'Услуга', required: true, optionsFrom: 'services' },
      rating: { type: 'select', label: 'Оценка', required: true, default: '5', options: { '5': '5', '4': '4', '3': '3', '2': '2', '1': '1' } },
      is_published: { type: 'checkbox', label: 'Опубликован на сайте', default: true },
      text: { type: 'textarea', label: 'Текст отзыва', required: true, max: 1500 },
    },
    listSql: `SELECT r.*, u.full_name AS client_name, s.title AS service_title FROM reviews r
                JOIN users u ON u.id = r.user_id JOIN services s ON s.id = r.service_id
               WHERE NOT r.is_deleted ORDER BY r.is_published, r.created_at DESC, r.id DESC`,
  },
  users: {
    table: 'users', perm: 'users.edit',
    fields: {
      full_name: { type: 'text', label: 'ФИО', required: true, max: 150 },
      login: { type: 'text', label: 'Логин', required: true, max: 50 },
      role_id: { type: 'select', label: 'Роль', required: true, optionsFrom: 'roles' },
      phone: { type: 'text', label: 'Телефон (+7 (XXX) XXX-XX-XX)', max: 18 },
      password: { type: 'password', label: 'Пароль', requiredOnCreate: true, hint: 'При редактировании оставьте пустым, чтобы не менять. Минимум 8 символов.' },
    },
    listSql: `SELECT u.id, u.login, u.full_name, u.phone, u.role_id, u.created_at, r.name AS role_name
                FROM users u JOIN roles r ON r.id = u.role_id WHERE NOT u.is_deleted ORDER BY u.id`,
    validate: async (v, existing, userId) => {
      if (v.phone !== '' && !/^\+7 \(\d{3}\) \d{3}-\d{2}-\d{2}$/.test(v.phone)) return 'Телефон: формат +7 (XXX) XXX-XX-XX.';
      if (v.phone === '') delete v.phone;
      else {
        const pd = await q1('SELECT 1 FROM users WHERE phone = $1 AND id <> $2', [v.phone, existing?.id ?? 0]);
        if (pd) return 'Пользователь с таким телефоном уже существует.';
      }
      if (!/^[A-Za-z0-9_.\-]{3,50}$/.test(v.login)) return 'Логин: 3–50 символов (латиница, цифры, _ . -).';
      const dup = await q1('SELECT 1 FROM users WHERE login = $1 AND id <> $2', [v.login, existing?.id ?? 0]);
      if (dup) return 'Пользователь с таким логином уже существует.';
      if (v.password !== '') {
        if ([...v.password].length < 8) return 'Пароль должен содержать не менее 8 символов.';
        v.password_hash = await bcrypt.hash(v.password, 10);
      }
      delete v.password;
      if (existing && existing.id === userId && Number(v.role_id) !== existing.role_id) return 'Нельзя изменить собственную роль.';
      return null;
    },
    canDelete: async (row, userId) => (row.id === userId ? 'Нельзя удалить самого себя.' : null),
  },
};

/** Выбираемые значения для select-полей (услуги, роли). */
async function optionsFor(res: Resource): Promise<Record<string, { value: string; label: string }[]>> {
  const out: Record<string, { value: string; label: string }[]> = {};
  for (const [name, f] of Object.entries(res.fields)) {
    if (f.optionsFrom === 'services') {
      out[name] = (await q('SELECT id, title FROM services WHERE NOT is_deleted ORDER BY sort_order, id')).map((r) => ({ value: String(r.id), label: r.title }));
    } else if (f.optionsFrom === 'clients') {
      out[name] = (await q("SELECT u.id, u.full_name FROM users u JOIN roles r ON r.id = u.role_id WHERE r.code = 'client' AND NOT u.is_deleted ORDER BY u.full_name"))
        .map((r) => ({ value: String(r.id), label: r.full_name }));
    } else if (f.optionsFrom === 'roles') {
      out[name] = (await q('SELECT id, name FROM roles ORDER BY id')).map((r) => ({ value: String(r.id), label: r.name }));
    }
  }
  return out;
}

async function allowedOptions(res: Resource, name: string): Promise<Set<string>> {
  const f = res.fields[name];
  if (f.options) return new Set(Object.keys(f.options));
  return new Set(((await optionsFor(res))[name] ?? []).map((o) => o.value));
}

const norm = (f: Field | undefined, v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (f?.type === 'number' && v !== '' && !Number.isNaN(Number(v))) return String(Number(v));
  return String(v);
};

export function crudRouter(): Router {
  const r = Router();
  const guard = (req: Request, res: Response, next: NextFunction) => {
    const resource = RESOURCES[req.params.res];
    if (!resource) { res.status(404).json({ ok: false, error: 'Раздел не найден.' }); return; }
    requirePerm(resource.perm)(req, res, next);
  };

  r.get('/:res', guard, async (req, res, next) => {
    try {
      const resource = RESOURCES[req.params.res];
      res.json({ ok: true, fields: resource.fields, rows: await q(resource.listSql), options: await optionsFor(resource) });
    } catch (e) { next(e); }
  });

  // создание и изменение
  const save = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const resource = RESOURCES[req.params.res];
      const userId = req.user!.id;
      const id = req.params.id ? Number(req.params.id) : 0;
      const existing = id ? await q1<Row>(`SELECT * FROM ${resource.table} WHERE id = $1 AND NOT is_deleted`, [id]) : null;
      if (id && !existing) return void res.status(404).json({ ok: false, error: 'Запись не найдена.' });

      const body = (req.body ?? {}) as Record<string, unknown>;
      const vals: Record<string, string> = {};
      for (const [name, f] of Object.entries(resource.fields)) {
        const raw = body[name];
        if (f.type === 'checkbox') vals[name] = raw === true || raw === 'true' || raw === 1 || raw === '1' ? 'true' : 'false';
        else if (f.type === 'number') vals[name] = String(raw ?? '').trim().replace(',', '.');
        else if (f.type === 'textarea') vals[name] = String(raw ?? '').replace(/\r\n/g, '\n').trim();
        else vals[name] = String(raw ?? '').trim();
      }

      let error: string | null = null;
      for (const [name, f] of Object.entries(resource.fields)) {
        const v = vals[name];
        const req_ = f.required || (f.requiredOnCreate && !existing);
        if (req_ && v === '') { error = `Заполните поле «${f.label}».`; break; }
        if (v === '') { if (f.type === 'number') vals[name] = String(f.default ?? 0); continue; }
        if (f.type === 'number' && Number.isNaN(Number(v))) { error = `Поле «${f.label}» должно быть числом.`; break; }
        if (f.min !== undefined && f.type === 'number' && Number(v) < f.min) { error = `Поле «${f.label}»: минимум ${f.min}.`; break; }
        if (f.max !== undefined && f.type === 'number' && Number(v) > f.max) { error = `Поле «${f.label}»: максимум ${f.max}.`; break; }
        if (f.max !== undefined && (f.type === 'text' || f.type === 'textarea') && [...v].length > f.max) { error = `Поле «${f.label}» слишком длинное (до ${f.max}).`; break; }
        if (f.type === 'select' && !(await allowedOptions(resource, name)).has(v)) { error = `Недопустимое значение поля «${f.label}».`; break; }
      }
      if (!error && resource.validate) error = await resource.validate(vals, existing, userId);
      if (error) return void res.status(422).json({ ok: false, error });

      const cols = Object.keys(vals);
      const bind = cols.map((c) => (resource.fields[c]?.type === 'checkbox' ? vals[c] === 'true' : vals[c]));
      try {
        const savedId = await withTx(async (c) => {
          if (existing) {
            const set = cols.map((col, i) => `${col} = $${i + 1}`).join(', ');
            await c.query(`UPDATE ${resource.table} SET ${set}, updated_at = now() WHERE id = $${cols.length + 1}`, [...bind, id]);
            const oldV: Record<string, string | null> = {};
            const newV: Record<string, string | null> = {};
            for (const col of cols) { oldV[col] = norm(resource.fields[col], existing[col]); newV[col] = norm(resource.fields[col], vals[col]); }
            await audit(userId, 'update', resource.table, id, oldV, newV, c);
            return id;
          }
          const ph = cols.map((_, i) => `$${i + 1}`).join(', ');
          const ins = await c.query(`INSERT INTO ${resource.table} (${cols.join(', ')}) VALUES (${ph}) RETURNING id`, bind);
          const newId = ins.rows[0].id as number;
          await audit(userId, 'create', resource.table, newId, {}, vals, c);
          return newId;
        });
        res.json({ ok: true, id: savedId, message: existing ? 'Изменения сохранены.' : 'Запись добавлена.' });
      } catch (e) {
        res.status(422).json({ ok: false, error: 'Не удалось сохранить: проверьте данные (возможно, значение уже существует).' });
      }
    } catch (e) { next(e); }
  };
  r.post('/:res', requireCsrf, guard, save);
  r.put('/:res/:id', requireCsrf, guard, save);

  // мягкое удаление
  r.delete('/:res/:id', requireCsrf, guard, async (req, res, next) => {
    try {
      const resource = RESOURCES[req.params.res];
      const userId = req.user!.id;
      const id = Number(req.params.id);
      const existing = await q1<Row>(`SELECT * FROM ${resource.table} WHERE id = $1 AND NOT is_deleted`, [id]);
      if (!existing) return void res.status(404).json({ ok: false, error: 'Запись не найдена.' });
      const msg = resource.canDelete ? await resource.canDelete(existing, userId) : null;
      if (msg) return void res.status(422).json({ ok: false, error: msg });
      await withTx(async (c) => {
        await exec(`UPDATE ${resource.table} SET is_deleted = TRUE, deleted_by = $1, updated_at = now() WHERE id = $2`, [userId, id], c);
        await audit(userId, 'delete', resource.table, id, { is_deleted: 'false' }, { is_deleted: 'true' }, c);
      });
      res.json({ ok: true, message: 'Запись удалена (скрыта). Данные сохранены в базе.' });
    } catch (e) { next(e); }
  });
  return r;
}
