import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { fmtDt } from '../lib/format';
import { Guard, useFlash } from './AdminLayout';

interface Row { id: number; created_at: string; user_id: number | null; login: string | null; full_name: string | null; action: string; table_name: string; record_id: number | null; field_name: string | null; old_value: string | null; new_value: string | null }
const NAMES: Record<string, string> = { leads: 'Заявки', services: 'Услуги', tariffs: 'Тарифы', reviews: 'Отзывы', users: 'Пользователи' };
const ACTS: Record<string, string> = { create: 'создание', update: 'изменение', delete: 'удаление', login: 'вход', logout: 'выход' };

function Inner() {
  const setFlash = useFlash();
  const [sp, setSp] = useSearchParams();
  const page = Math.max(1, Number(sp.get('p') ?? 1) || 1);
  const [d, setD] = useState<{ rows: Row[]; total: number; per: number } | null>(null);
  useEffect(() => {
    api<{ rows: Row[]; total: number; per: number }>(`/api/admin/audit?p=${page}`).then(setD).catch((e) => setFlash({ type: 'err', msg: e.message }));
  }, [page, setFlash]);
  if (!d) return <p className="muted">Загрузка…</p>;
  const pages = Math.max(1, Math.ceil(d.total / d.per));
  return (
    <>
      <div className="table-wrap"><table className="t">
        <thead><tr><th>Дата и время</th><th>Кто</th><th>Действие</th><th>Таблица</th><th>ID записи</th><th>Поле</th><th>Было</th><th>Стало</th></tr></thead>
        <tbody>
          {d.rows.map((r) => (
            <tr key={r.id}>
              <td className="nowrap">{fmtDt(r.created_at, true)}</td>
              <td>{r.user_id ? <>{r.full_name} <small>({r.login})</small></> : <span className="muted">посетитель сайта</span>}</td>
              <td>{ACTS[r.action] ?? r.action}</td>
              <td>{NAMES[r.table_name] ?? r.table_name}</td>
              <td>{r.record_id ?? ''}</td>
              <td>{r.field_name ?? ''}</td>
              <td className="audit-val">{r.old_value ?? ''}</td>
              <td className="audit-val">{r.new_value ?? ''}</td>
            </tr>
          ))}
          {!d.rows.length && <tr><td colSpan={8} className="muted">Записей нет.</td></tr>}
        </tbody>
      </table></div>
      <div className="pager">
        {page > 1 && <button className="btn btn-outline-dark btn-sm" type="button" onClick={() => setSp({ p: String(page - 1) })}>← Новее</button>}
        <span className="muted">Стр. {page} из {pages} · записей: {d.total}</span>
        {page < pages && <button className="btn btn-outline-dark btn-sm" type="button" onClick={() => setSp({ p: String(page + 1) })}>Старше →</button>}
      </div>
    </>
  );
}
export default function Audit() { return <Guard perm="audit.view" title="Журнал действий"><Inner /></Guard>; }
