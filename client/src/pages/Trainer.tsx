import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useApp } from '../context';
import { api, setCsrf } from '../lib/api';
import { fmtDt } from '../lib/format';
import { usePage } from '../lib/page';
import { WEEKDAYS, addDays, addMonths, dayKey, dayNum, fmtDay, fmtMonth, isoWeekday, monthEnd, monthStart, timeOf, todayKey, weekStart } from '../lib/dates';

type Flash = { type: 'ok' | 'err'; msg: string } | null;
interface Workout {
  id: number; starts_at: string; duration_min: number; status: string; reminder_sent_at: string | null;
  service_title: string; client_id: number | null; client_name: string | null; client_phone: string | null;
}
interface Service { id: number; title: string }
interface Lead {
  id: number; created_at: string; name: string; phone: string; comment: string | null; status: string;
  service_title: string | null; tariff_title: string | null; processed_name: string | null;
}
interface Notice { id: number; kind: string; text: string; is_read: boolean; created_at: string }
interface Client { id: number; full_name: string; phone: string | null; has_max: boolean; notify_enabled: boolean; done: number; upcoming: number; next_at: string | null }
interface Summary { new_leads: number; today: number; tomorrow: number; free_slots: number }
type Tab = 'schedule' | 'leads' | 'clients' | 'notices';
type View = 'day' | 'week' | 'month';
const STATUS_LABEL: Record<string, string> = { free: 'Свободно', booked: 'Записан', done: 'Проведено', no_show: 'Не пришёл' };

/** Кабинет тренера: расписание (день / неделя / месяц), новые заявки, клиенты, уведомления. */
export default function Trainer() {
  usePage('Кабинет тренера', 'Расписание и заявки.', true);
  const { user, ready, refreshSession } = useApp();
  const [tab, setTab] = useState<Tab>('schedule');
  const [flash, setFlash] = useState<Flash>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const loadSummary = useCallback(async () => { try { setSummary(await api<Summary>('/api/trainer/summary')); } catch { /* не критично */ } }, []);
  useEffect(() => { if (user?.role === 'trainer') loadSummary(); }, [user, loadSummary, tab]);

  if (!ready) return null;
  if (!user) return <Navigate to="/cabinet" replace />;
  if (user.role === 'client') return <Navigate to="/cabinet" replace />;
  if (user.role !== 'trainer') return <Navigate to="/admin/services" replace />;

  async function logout() { await api('/api/auth/logout', { method: 'POST', body: {} }); setCsrf(''); await refreshSession(); }
  const tabs: [Tab, string][] = [['schedule', 'Расписание'], ['leads', `Заявки${summary?.new_leads ? ` (${summary.new_leads})` : ''}`], ['clients', 'Клиенты'], ['notices', 'Уведомления']];
  return (
    <main id="main" className="inner-page">
      <div className="container">
        <h1 className="page-title">Кабинет тренера</h1>
        <p className="cab-hello">{user.fullName} · {user.roleName} <button type="button" className="btn btn-outline-dark btn-sm" onClick={logout}>Выйти</button></p>
        {summary && (
          <div className="stat-row">
            <div className="stat"><b>{summary.new_leads}</b><span>новых заявок</span></div>
            <div className="stat"><b>{summary.today}</b><span>тренировок сегодня</span></div>
            <div className="stat"><b>{summary.tomorrow}</b><span>тренировок завтра</span></div>
            <div className="stat"><b>{summary.free_slots}</b><span>свободных окон</span></div>
          </div>
        )}
        <div className="filters" role="tablist">
          {tabs.map(([k, label]) => <a key={k} href="#" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={(e) => { e.preventDefault(); setTab(k); setFlash(null); }}>{label}</a>)}
        </div>
        {flash && <div className={`alert alert-${flash.type}`} role={flash.type === 'err' ? 'alert' : 'status'}>{flash.msg}</div>}
        {tab === 'schedule' && <Schedule setFlash={setFlash} onChange={loadSummary} />}
        {tab === 'leads' && <Leads setFlash={setFlash} onChange={loadSummary} />}
        {tab === 'clients' && <Clients setFlash={setFlash} />}
        {tab === 'notices' && <Notices setFlash={setFlash} />}
        <p><Link to="/">← На сайт</Link></p>
      </div>
    </main>
  );
}

function Schedule({ setFlash, onChange }: { setFlash: (f: Flash) => void; onChange: () => void }) {
  const [view, setView] = useState<View>('week');
  const [anchor, setAnchor] = useState(todayKey());
  const [rows, setRows] = useState<Workout[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [form, setForm] = useState({ date: todayKey(), time: '18:00', duration_min: '60', service_id: '', repeat_weeks: '1' });

  const range = (): [string, string] => {
    if (view === 'day') return [anchor, anchor];
    if (view === 'week') { const s = weekStart(anchor); return [s, addDays(s, 6)]; }
    const s = weekStart(monthStart(anchor)); return [s, addDays(weekStart(monthEnd(anchor)), 6)];
  };
  const [from, to] = range();

  const load = useCallback(async () => {
    try {
      const r = await api<{ workouts: Workout[]; services: Service[] }>(`/api/trainer/schedule?from=${from}&to=${to}`);
      setRows(r.workouts); setServices(r.services);
      setForm((f) => (f.service_id || !r.services.length ? f : { ...f, service_id: String(r.services[0].id) }));
    } catch (e) { setFlash({ type: 'err', msg: (e as Error).message }); }
  }, [from, to, setFlash]);
  useEffect(() => { load(); }, [load]);

  async function act(url: string, body: unknown, method = 'POST') {
    try { const r = await api<{ message: string }>(url, { method, body }); setFlash({ type: 'ok', msg: r.message }); await load(); onChange(); }
    catch (e) { setFlash({ type: 'err', msg: (e as Error).message }); }
  }
  const addSlot = (e: FormEvent) => { e.preventDefault(); act('/api/trainer/slots', { ...form, service_id: Number(form.service_id), duration_min: Number(form.duration_min), repeat_weeks: Number(form.repeat_weeks) }); };

  const step = (n: number) => setAnchor(view === 'month' ? addMonths(anchor, n) : addDays(anchor, view === 'week' ? 7 * n : n));
  const title = view === 'day' ? fmtDay(anchor) : view === 'week' ? `${fmtDay(from)} — ${fmtDay(to)}` : fmtMonth(anchor);
  const byDay = new Map<string, Workout[]>();
  for (const w of rows) { const k = dayKey(w.starts_at); byDay.set(k, [...(byDay.get(k) ?? []), w]); }

  const card = (w: Workout) => (
    <li key={w.id} className={`wk wk-${w.status}`}>
      <div><strong>{timeOf(w.starts_at)}</strong> · {w.duration_min} мин · {w.service_title}<br />
        {w.status === 'free' ? <span className="muted">свободное окно</span> : <>{w.client_name} {w.client_phone && <a href={`tel:+${w.client_phone.replace(/\D/g, '')}`}>{w.client_phone}</a>}</>}
        {' '}<span className={`status status-${w.status === 'booked' ? 'in_progress' : w.status === 'done' ? 'done' : w.status === 'free' ? 'rejected' : 'new'}`}>{STATUS_LABEL[w.status]}</span>
        {w.reminder_sent_at && <small className="muted"> · напоминание отправлено</small>}
      </div>
      <div className="row-actions">
        {w.status === 'booked' && new Date(w.starts_at) > new Date() && <button type="button" className="btn btn-outline-dark btn-sm" onClick={() => act(`/api/trainer/workouts/${w.id}/notify`, {})}>Уведомить клиента</button>}
        {w.status === 'booked' && new Date(w.starts_at) <= new Date() && <>
          <button type="button" className="btn btn-accent btn-sm" onClick={() => act(`/api/trainer/workouts/${w.id}`, { status: 'done' }, 'PATCH')}>Проведено</button>
          <button type="button" className="btn btn-outline-dark btn-sm" onClick={() => act(`/api/trainer/workouts/${w.id}`, { status: 'no_show' }, 'PATCH')}>Не пришёл</button></>}
        {(w.status === 'booked' || w.status === 'free') && new Date(w.starts_at) > new Date() &&
          <button type="button" className="btn btn-danger btn-sm" onClick={() => { if (confirm(w.status === 'free' ? 'Удалить свободное окно?' : 'Отменить тренировку? Клиент получит уведомление.')) act(`/api/trainer/workouts/${w.id}`, { status: 'cancelled' }, 'PATCH'); }}>{w.status === 'free' ? 'Удалить' : 'Отменить'}</button>}
      </div>
    </li>
  );

  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const month = anchor.slice(0, 7);

  return (
    <>
      <div className="panel">
        <h2>Добавить свободное время</h2>
        <form className="slot-form" onSubmit={addSlot}>
          <div className="field"><label htmlFor="sl-d">Дата</label><input id="sl-d" type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
          <div className="field"><label htmlFor="sl-t">Время</label><input id="sl-t" type="time" required value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} /></div>
          <div className="field"><label htmlFor="sl-m">Минут</label><input id="sl-m" type="number" min={15} max={180} step={5} required value={form.duration_min} onChange={(e) => setForm({ ...form, duration_min: e.target.value })} /></div>
          <div className="field"><label htmlFor="sl-s">Услуга</label><select id="sl-s" required value={form.service_id} onChange={(e) => setForm({ ...form, service_id: e.target.value })}>{services.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select></div>
          <div className="field"><label htmlFor="sl-w">Повторять, недель</label><input id="sl-w" type="number" min={1} max={12} required value={form.repeat_weeks} onChange={(e) => setForm({ ...form, repeat_weeks: e.target.value })} /></div>
          <button className="btn btn-accent" type="submit">Добавить</button>
        </form>
      </div>

      <div className="sched-bar">
        <div className="filters">
          {(['day', 'week', 'month'] as View[]).map((v) => <a key={v} href="#" className={view === v ? 'on' : ''} onClick={(e) => { e.preventDefault(); setView(v); }}>{v === 'day' ? 'День' : v === 'week' ? 'Неделя' : 'Месяц'}</a>)}
        </div>
        <div className="sched-nav">
          <button type="button" className="btn btn-outline-dark btn-sm" onClick={() => step(-1)} aria-label="Назад">←</button>
          <strong>{title}</strong>
          <button type="button" className="btn btn-outline-dark btn-sm" onClick={() => step(1)} aria-label="Вперёд">→</button>
          <button type="button" className="btn btn-outline-dark btn-sm" onClick={() => setAnchor(todayKey())}>Сегодня</button>
        </div>
      </div>

      {view === 'month' ? (
        <div className="month-grid">
          {WEEKDAYS.map((d) => <div key={d} className="mg-h">{d}</div>)}
          {days.map((d) => {
            const list = byDay.get(d) ?? [];
            const booked = list.filter((w) => w.status !== 'free').length;
            return (
              <button type="button" key={d} className={`mg-d${d.slice(0, 7) !== month ? ' out' : ''}${d === todayKey() ? ' today' : ''}`} onClick={() => { setAnchor(d); setView('day'); }} aria-label={`${fmtDay(d)}: записей ${booked}, свободно ${list.length - booked}`} data-wd={isoWeekday(d)}>
                <span className="mg-n">{dayNum(d)}</span>
                {booked > 0 && <span className="mg-b">{booked} зап.</span>}
                {list.length - booked > 0 && <span className="mg-f">{list.length - booked} св.</span>}
              </button>
            );
          })}
        </div>
      ) : (
        days.map((d) => (
          <div key={d} className="panel day-panel">
            <h3>{fmtDay(d)}{d === todayKey() && ' · сегодня'}</h3>
            {(byDay.get(d) ?? []).length ? <ul className="wk-list">{(byDay.get(d) ?? []).map(card)}</ul> : <p className="muted">Занятий нет.</p>}
          </div>
        ))
      )}
    </>
  );
}

function Leads({ setFlash, onChange }: { setFlash: (f: Flash) => void; onChange: () => void }) {
  const [status, setStatus] = useState('');
  const [data, setData] = useState<{ leads: Lead[]; statuses: Record<string, string>; counts: Record<string, number> } | null>(null);
  const load = useCallback(async () => {
    try { setData(await api(`/api/trainer/leads${status ? `?status=${status}` : ''}`)); } catch (e) { setFlash({ type: 'err', msg: (e as Error).message }); }
  }, [status, setFlash]);
  useEffect(() => { load(); }, [load]);
  async function change(id: number, st: string) {
    try { const r = await api<{ message: string }>(`/api/trainer/leads/${id}`, { method: 'PATCH', body: { status: st } }); setFlash({ type: 'ok', msg: r.message }); load(); onChange(); }
    catch (e) { setFlash({ type: 'err', msg: (e as Error).message }); }
  }
  if (!data) return <p className="muted">Загрузка…</p>;
  const total = Object.values(data.counts).reduce((a, b) => a + b, 0);
  return (
    <>
      <div className="filters">
        <a href="#" className={status === '' ? 'on' : ''} onClick={(e) => { e.preventDefault(); setStatus(''); }}>Все ({total})</a>
        {Object.entries(data.statuses).map(([k, label]) => <a key={k} href="#" className={status === k ? 'on' : ''} onClick={(e) => { e.preventDefault(); setStatus(k); }}>{label} ({data.counts[k] ?? 0})</a>)}
      </div>
      <div className="table-wrap">
        <table className="t">
          <thead><tr><th>№</th><th>Дата</th><th>Имя</th><th>Телефон</th><th>Услуга / тариф</th><th>Комментарий</th><th>Статус</th></tr></thead>
          <tbody>
            {data.leads.map((l) => (
              <tr key={l.id}>
                <td>{l.id}</td><td className="nowrap">{fmtDt(l.created_at)}</td><td>{l.name}</td>
                <td className="nowrap"><a href={`tel:+${l.phone.replace(/\D/g, '')}`}>{l.phone}</a></td>
                <td>{l.service_title || '—'}{l.tariff_title && <><br /><small>Тариф: {l.tariff_title}</small></>}</td>
                <td className="audit-val">{l.comment || '—'}</td>
                <td><span className={`status status-${l.status}`}>{data.statuses[l.status]}</span>
                  <div className="inline-form" style={{ marginTop: 6 }}>
                    <label htmlFor={`st${l.id}`} style={{ position: 'absolute', left: -9999 }}>Статус заявки {l.id}</label>
                    <select id={`st${l.id}`} value={l.status} onChange={(e) => change(l.id, e.target.value)}>{Object.entries(data.statuses).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select>
                  </div></td>
              </tr>
            ))}
            {!data.leads.length && <tr><td colSpan={7} className="muted">Заявок пока нет.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Clients({ setFlash }: { setFlash: (f: Flash) => void }) {
  const [rows, setRows] = useState<Client[] | null>(null);
  useEffect(() => { api<{ clients: Client[] }>('/api/trainer/clients').then((r) => setRows(r.clients)).catch((e) => setFlash({ type: 'err', msg: (e as Error).message })); }, [setFlash]);
  if (!rows) return <p className="muted">Загрузка…</p>;
  return (
    <div className="table-wrap">
      <table className="t">
        <thead><tr><th>Клиент</th><th>Телефон</th><th>Проведено</th><th>Предстоит</th><th>Ближайшая</th><th>Рассылка в MAX</th></tr></thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id}><td>{c.full_name}</td><td className="nowrap">{c.phone ?? '—'}</td><td>{c.done}</td><td>{c.upcoming}</td><td className="nowrap">{c.next_at ? fmtDt(c.next_at) : '—'}</td><td>{c.has_max && c.notify_enabled ? 'подключена' : 'нет'}</td></tr>
          ))}
          {!rows.length && <tr><td colSpan={6} className="muted">Клиентов пока нет.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function Notices({ setFlash }: { setFlash: (f: Flash) => void }) {
  const [rows, setRows] = useState<Notice[] | null>(null);
  const load = useCallback(() => { api<{ notifications: Notice[] }>('/api/trainer/notifications').then((r) => setRows(r.notifications)).catch((e) => setFlash({ type: 'err', msg: (e as Error).message })); }, [setFlash]);
  useEffect(() => { load(); }, [load]);
  if (!rows) return <p className="muted">Загрузка…</p>;
  return (
    <div className="panel">
      {!rows.length && <p className="muted">Уведомлений нет.</p>}
      <ul className="notice-list">{rows.map((n) => <li key={n.id} className={n.is_read ? '' : 'unread'}><small>{fmtDt(n.created_at)}</small><br />{n.text}</li>)}</ul>
      {rows.some((n) => !n.is_read) && <button type="button" className="btn btn-outline-dark btn-sm" onClick={async () => { await api('/api/trainer/notifications/read', { method: 'POST', body: {} }); load(); }}>Отметить прочитанными</button>}
    </div>
  );
}
