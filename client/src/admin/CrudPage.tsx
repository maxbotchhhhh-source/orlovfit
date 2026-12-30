import { FormEvent, ReactNode, useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { fmtDt, money } from '../lib/format';
import { Guard, useFlash } from './AdminLayout';

interface Field {
  type: 'text' | 'textarea' | 'number' | 'select' | 'checkbox' | 'password'; label: string; required?: boolean; max?: number; min?: number;
  step?: string; default?: string | number | boolean; rows?: number; hint?: string; options?: Record<string, string>; optionsFrom?: string;
}
type Row = Record<string, any> & { id: number };
interface Data { fields: Record<string, Field>; rows: Row[]; options: Record<string, { value: string; label: string }[]> }

export interface CrudConfig {
  res: string; perm: string; title: string; singular: string;
  columns: [string, (r: Row) => ReactNode][];
}

function Inner({ cfg }: { cfg: CrudConfig }) {
  const setFlash = useFlash();
  const [data, setData] = useState<Data | null>(null);
  const [form, setForm] = useState<{ id: number; vals: Record<string, any> } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setData(await api<Data>(`/api/admin/${cfg.res}`)); } catch (e) { setFlash({ type: 'err', msg: (e as Error).message }); }
  }, [cfg.res, setFlash]);
  useEffect(() => { setForm(null); setData(null); load(); }, [load]);

  const opts = (name: string, f: Field) =>
    f.options ? Object.entries(f.options).map(([value, label]) => ({ value, label })) : data?.options[name] ?? [];

  function openForm(row?: Row) {
    if (!data) return;
    const vals: Record<string, any> = {};
    for (const [name, f] of Object.entries(data.fields)) {
      let v: any = row ? row[name] : f.default ?? '';
      if (f.type === 'checkbox') v = !!v;
      else if (f.type === 'password') v = '';
      else if (v === null || v === undefined) v = '';
      else v = String(v);
      if (!row && f.type === 'select' && !v && f.required && !f.options) v = '';
      vals[name] = v;
    }
    setForm({ id: row?.id ?? 0, vals });
    setFlash(null);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    try {
      const r = await api<{ message: string }>(form.id ? `/api/admin/${cfg.res}/${form.id}` : `/api/admin/${cfg.res}`, { method: form.id ? 'PUT' : 'POST', body: form.vals });
      setFlash({ type: 'ok', msg: r.message });
      setForm(null);
      await load();
    } catch (err) { setFlash({ type: 'err', msg: (err as Error).message }); }
    finally { setBusy(false); }
  }

  async function del(id: number) {
    if (!window.confirm('Удалить запись? Данные останутся в базе (мягкое удаление).')) return;
    try {
      await api(`/api/admin/${cfg.res}/${id}`, { method: 'DELETE', body: {} });
      setFlash({ type: 'ok', msg: 'Запись удалена (скрыта). Данные сохранены в базе.' });
      await load();
    } catch (err) { setFlash({ type: 'err', msg: (err as Error).message }); }
  }

  if (!data) return <p className="muted">Загрузка…</p>;
  return (
    <>
      {!form && <p><button type="button" className="btn btn-accent btn-sm" onClick={() => openForm()}>+ Добавить: {cfg.singular}</button></p>}
      {form && (
        <div className="panel">
          <h2>{form.id ? 'Редактирование' : 'Новая запись'}: {cfg.singular}</h2>
          <form className="lead-form" onSubmit={save}>
            <div className="form-grid">
              {Object.entries(data.fields).map(([name, f]) => {
                const val = form.vals[name];
                const set = (v: any) => setForm({ ...form, vals: { ...form.vals, [name]: v } });
                const id = `f-${name}`;
                return (
                  <div className={`field${f.type === 'textarea' ? ' full' : ''}`} key={name}>
                    {f.type === 'checkbox' ? (
                      <label className="check"><input type="checkbox" checked={!!val} onChange={(e) => set(e.target.checked)} /><span>{f.label}</span></label>
                    ) : (
                      <>
                        <label htmlFor={id}>{f.label}{f.required ? ' *' : ''}</label>
                        {f.type === 'textarea' ? (
                          <textarea id={id} rows={f.rows ?? 4} required={f.required} value={val} onChange={(e) => set(e.target.value)} />
                        ) : f.type === 'select' ? (
                          <select id={id} required={f.required} value={val} onChange={(e) => set(e.target.value)}>
                            {!val && <option value="">— выберите —</option>}
                            {opts(name, f).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                          </select>
                        ) : (
                          <input id={id} type={f.type === 'number' ? 'number' : f.type === 'password' ? 'password' : 'text'}
                            step={f.type === 'number' ? f.step ?? '1' : undefined} min={f.type === 'number' ? f.min : undefined}
                            maxLength={f.type === 'text' ? f.max : undefined} required={f.required}
                            autoComplete={f.type === 'password' ? 'new-password' : undefined} value={val} onChange={(e) => set(e.target.value)} />
                        )}
                        {f.hint && <div className="hint">{f.hint}</div>}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="row-actions">
              <button className="btn btn-accent" type="submit" disabled={busy}>Сохранить</button>
              <button className="btn btn-outline-dark" type="button" onClick={() => setForm(null)}>Отмена</button>
            </div>
          </form>
        </div>
      )}
      <div className="table-wrap">
        <table className="t">
          <thead><tr>{cfg.columns.map(([label]) => <th key={label}>{label}</th>)}<th>Действия</th></tr></thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.id}>
                {cfg.columns.map(([label, fmt]) => <td key={label}>{fmt(r)}</td>)}
                <td><div className="row-actions">
                  <button type="button" className="btn btn-outline-dark btn-sm" onClick={() => openForm(r)}>Изменить</button>
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => del(r.id)}>Удалить</button>
                </div></td>
              </tr>
            ))}
            {!data.rows.length && <tr><td colSpan={cfg.columns.length + 1} className="muted">Записей пока нет.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function CrudPage({ cfg }: { cfg: CrudConfig }) {
  return <Guard perm={cfg.perm} title={cfg.title}><Inner cfg={cfg} /></Guard>;
}

const short = (s: string, n: number) => (s.length > n ? s.slice(0, n) + '…' : s);
export const CONFIGS: Record<string, CrudConfig> = {
  services: {
    res: 'services', perm: 'services.edit', title: 'Услуги', singular: 'услуга',
    columns: [['№', (r) => r.id], ['Название', (r) => r.title], ['Формат', (r) => r.format], ['Порядок', (r) => r.sort_order], ['Описание', (r) => short(r.description, 90)]],
  },
  tariffs: {
    res: 'tariffs', perm: 'tariffs.edit', title: 'Тарифы', singular: 'тариф',
    columns: [['№', (r) => r.id], ['Название', (r) => r.title], ['Услуга', (r) => r.service_title], ['Цена', (r) => money(r.price)], ['Занятий', (r) => r.sessions_count], ['Популярный', (r) => (r.is_featured ? 'да' : '—')]],
  },
  reviews: {
    res: 'reviews', perm: 'reviews.edit', title: 'Отзывы', singular: 'отзыв',
    columns: [['№', (r) => r.id], ['Клиент', (r) => r.client_name], ['Услуга', (r) => r.service_title], ['Оценка', (r) => '★'.repeat(r.rating)], ['На сайте', (r) => (r.is_published ? 'да' : 'скрыт')], ['Текст', (r) => short(r.text, 90)]],
  },
  users: {
    res: 'users', perm: 'users.edit', title: 'Пользователи', singular: 'пользователь',
    columns: [['№', (r) => r.id], ['ФИО', (r) => r.full_name], ['Логин', (r) => r.login], ['Телефон', (r) => r.phone || '—'], ['Роль', (r) => r.role_name], ['Создан', (r) => fmtDt(r.created_at)]],
  },
};
