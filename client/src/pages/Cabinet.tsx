import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useApp } from '../context';
import { api, setCsrf } from '../lib/api';
import { fmtDt } from '../lib/format';
import { usePage } from '../lib/page';
import { dayKey, fmtDay, timeOf } from '../lib/dates';
import AuthPanel from '../components/AuthPanel';

interface Slot { id: number; starts_at: string; duration_min: number; service_title: string; trainer_name: string; status?: string }
interface Notice { id: number; kind: string; text: string; is_read: boolean; created_at: string }
interface Me {
  profile: { full_name: string; phone: string | null; max_user_id: string | null; notify_enabled: boolean };
  mine: Slot[]; free: Slot[]; services: { id: number; title: string }[];
  review: { id: number; is_published: boolean } | null; canReview: boolean; cancelBeforeHours: number;
}
const STATUS: Record<string, string> = { booked: 'Вы записаны', done: 'Проведено', no_show: 'Пропущено' };

function groupByDay<T extends { starts_at: string }>(items: T[]): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const it of items) { const k = dayKey(it.starts_at); m.set(k, [...(m.get(k) ?? []), it]); }
  return [...m.entries()];
}

/** Личный кабинет клиента: расписание, запись на занятие, уведомления о тренировке, отзыв. */
export default function Cabinet() {
  usePage('Личный кабинет — Максим Орлов', 'Расписание тренировок и запись на занятие.', true);
  const { user, ready, refreshSession } = useApp();
  if (!ready) return null;
  if (user?.role === 'trainer') return <Navigate to="/trainer" replace />;
  if (user?.role === 'admin') return <Navigate to="/admin/services" replace />;
  return (
    <main id="main" className="inner-page">
      <div className="container">
        <h1 className="page-title">Личный кабинет</h1>
        {user ? <Client name={user.fullName} onLogout={async () => { await api('/api/auth/logout', { method: 'POST', body: {} }); setCsrf(''); await refreshSession(); }} /> : <AuthPanel />}
      </div>
    </main>
  );
}

function Client({ name, onLogout }: { name: string; onLogout: () => void }) {
  const [me, setMe] = useState<Me | null>(null);
  const [notes, setNotes] = useState<Notice[]>([]);
  const [flash, setFlash] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [maxId, setMaxId] = useState('');
  const [notify, setNotify] = useState(true);
  const [rev, setRev] = useState({ service_id: '', rating: '5', text: '' });

  const load = useCallback(async () => {
    try {
      const m = await api<Me & { ok: boolean }>('/api/cabinet/me');
      setMe(m); setMaxId(m.profile.max_user_id ?? ''); setNotify(m.profile.notify_enabled);
      setNotes((await api<{ notifications: Notice[] }>('/api/cabinet/notifications')).notifications);
    } catch (e) { setFlash({ type: 'err', msg: (e as Error).message }); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function act(url: string, body: unknown, method = 'POST') {
    try { const r = await api<{ message?: string }>(url, { method, body }); setFlash({ type: 'ok', msg: r.message ?? 'Готово.' }); await load(); return true; }
    catch (e) { setFlash({ type: 'err', msg: (e as Error).message }); await load(); return false; }
  }
  const saveProfile = (e: FormEvent) => { e.preventDefault(); act('/api/cabinet/profile', { max_user_id: maxId, notify_enabled: notify }, 'PATCH'); };
  const sendReview = async (e: FormEvent) => { e.preventDefault(); if (await act('/api/cabinet/review', { ...rev, service_id: Number(rev.service_id), rating: Number(rev.rating) })) setRev({ service_id: '', rating: '5', text: '' }); };

  if (!me) return <p className="muted">Загрузка…</p>;
  const upcoming = me.mine.filter((w) => w.status === 'booked' && new Date(w.starts_at) > new Date());
  const past = me.mine.filter((w) => !(w.status === 'booked' && new Date(w.starts_at) > new Date()));
  const unread = notes.filter((n) => !n.is_read).length;

  return (
    <>
      <p className="cab-hello">Здравствуйте, <strong>{name}</strong>! <button type="button" className="btn btn-outline-dark btn-sm" onClick={onLogout}>Выйти</button></p>
      {flash && <div className={`alert alert-${flash.type}`} role={flash.type === 'err' ? 'alert' : 'status'}>{flash.msg}</div>}

      <section className="panel" aria-labelledby="c-mine">
        <h2 id="c-mine">Мои тренировки</h2>
        {!upcoming.length && <p className="muted">Предстоящих записей нет. Выберите время в расписании ниже.</p>}
        <ul className="slot-list">
          {upcoming.map((w) => (
            <li key={w.id}>
              <span><strong>{fmtDay(dayKey(w.starts_at))}, {timeOf(w.starts_at)}</strong> · {w.service_title} · {w.duration_min} мин</span>
              <button type="button" className="btn btn-danger btn-sm" onClick={() => { if (confirm(`Отменить запись на ${fmtDay(dayKey(w.starts_at))}, ${timeOf(w.starts_at)}? Отмена возможна не позднее чем за ${me.cancelBeforeHours} ч.`)) act('/api/cabinet/cancel', { workout_id: w.id }); }}>Отменить</button>
            </li>
          ))}
        </ul>
        {past.length > 0 && <details><summary>История занятий ({past.length})</summary>
          <ul className="slot-list">{past.map((w) => <li key={w.id}><span>{fmtDay(dayKey(w.starts_at))}, {timeOf(w.starts_at)} · {w.service_title}</span><span className={`status status-${w.status}`}>{STATUS[w.status ?? ''] ?? w.status}</span></li>)}</ul>
        </details>}
      </section>

      <section className="panel" aria-labelledby="c-free">
        <h2 id="c-free">Расписание: свободное время</h2>
        {!me.free.length && <p className="muted">Свободных окон пока нет. Напишите тренеру в MAX — он добавит время.</p>}
        {groupByDay<Slot>(me.free).map(([k, items]) => (
          <div key={k} className="day-block">
            <h3>{fmtDay(k)}</h3>
            <div className="slot-grid">
              {items.map((w) => (
                <button key={w.id} type="button" className="slot-btn" onClick={() => act('/api/cabinet/book', { workout_id: w.id })} title={`${w.service_title}, ${w.duration_min} мин`}>
                  <strong>{timeOf(w.starts_at)}</strong><small>{w.service_title}</small><span className="slot-act">Записаться</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </section>

      <section className="panel" aria-labelledby="c-notes">
        <h2 id="c-notes">Уведомления {unread > 0 && <span className="status status-new">{unread} новых</span>}</h2>
        {!notes.length && <p className="muted">Уведомлений пока нет. Накануне тренировки здесь появится напоминание.</p>}
        <ul className="notice-list">{notes.map((n) => <li key={n.id} className={n.is_read ? '' : 'unread'}><small>{fmtDt(n.created_at)}</small><br />{n.text}</li>)}</ul>
        {unread > 0 && <button type="button" className="btn btn-outline-dark btn-sm" onClick={() => act('/api/cabinet/notifications/read', {})}>Отметить прочитанными</button>}
      </section>

      <section className="panel" aria-labelledby="c-set">
        <h2 id="c-set">Рассылка в MAX</h2>
        <p className="muted">Напоминание о завтрашней тренировке всегда показывается в кабинете. Чтобы получать его ещё и в мессенджере MAX, укажите свой числовой идентификатор (его пришлёт бот после команды /start) и включите рассылку.</p>
        <form className="lead-form" onSubmit={saveProfile}>
          <div className="field"><label htmlFor="maxid">Идентификатор в MAX</label><input id="maxid" inputMode="numeric" pattern="\d*" value={maxId} onChange={(e) => setMaxId(e.target.value)} /></div>
          <label className="check"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Присылать напоминания о тренировках</label>
          <button className="btn btn-accent" type="submit">Сохранить</button>
        </form>
      </section>

      <section className="panel" aria-labelledby="c-rev">
        <h2 id="c-rev">Оставить отзыв</h2>
        {me.review && <p className="muted">Ваш отзыв {me.review.is_published ? 'опубликован на сайте.' : 'принят и ожидает проверки.'}</p>}
        {!me.canReview && <p className="muted">Отзыв можно оставить после первого проведённого занятия.</p>}
        {me.canReview && (
          <form className="lead-form" onSubmit={sendReview}>
            <div className="form-row">
              <div className="field"><label htmlFor="rv-s">Услуга</label>
                <select id="rv-s" required value={rev.service_id} onChange={(e) => setRev({ ...rev, service_id: e.target.value })}><option value="">Выберите…</option>{me.services.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select></div>
              <div className="field"><label htmlFor="rv-r">Оценка</label>
                <select id="rv-r" value={rev.rating} onChange={(e) => setRev({ ...rev, rating: e.target.value })}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}</option>)}</select></div>
            </div>
            <div className="field"><label htmlFor="rv-t">Текст отзыва</label><textarea id="rv-t" rows={4} required minLength={10} maxLength={1500} value={rev.text} onChange={(e) => setRev({ ...rev, text: e.target.value })} /></div>
            <button className="btn btn-accent" type="submit">Отправить</button>
          </form>
        )}
      </section>
      <p><Link to="/">← На главную</Link></p>
    </>
  );
}
