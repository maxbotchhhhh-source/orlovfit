import { useEffect, useState, createContext, useContext, useCallback } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useApp } from '../context';
import { api, setCsrf } from '../lib/api';

interface Flash { type: 'ok' | 'err'; msg: string }
const FlashCtx = createContext<(f: Flash | null) => void>(() => {});
export const useFlash = () => useContext(FlashCtx);

const MENU: [string, string, string][] = [
  ['/admin/services', 'Услуги', 'services.edit'], ['/admin/tariffs', 'Тарифы', 'tariffs.edit'],
  ['/admin/reviews', 'Отзывы', 'reviews.edit'], ['/admin/users', 'Пользователи', 'users.edit'], ['/admin/audit', 'Журнал действий', 'audit.view'],
];

/** Каркас админ-панели; сам по себе не требует входа — страницы проверяют user. */
export default function AdminLayout() {
  const { user, ready, refreshSession } = useApp();
  const nav = useNavigate();
  const [flash, setFlashState] = useState<Flash | null>(null);
  const setFlash = useCallback((f: Flash | null) => setFlashState(f), []);

  useEffect(() => {
    document.body.classList.add('admin');
    document.title = 'Панель администратора';
    let m = document.head.querySelector<HTMLMetaElement>('meta[name=robots]');
    if (!m) { m = document.createElement('meta'); m.name = 'robots'; document.head.appendChild(m); }
    m.content = 'noindex, nofollow';
    return () => { document.body.classList.remove('admin'); };
  }, []);

  async function logout() {
    try { await api('/api/auth/logout', { method: 'POST', body: {} }); } catch { /* ignore */ }
    setCsrf('');
    await refreshSession();
    nav('/admin/login');
  }

  if (!ready) return null;
  return (
    <FlashCtx.Provider value={setFlash}>
      <header className="site-header">
        <div className="container header-inner">
          <Link className="logo" to="/admin"><span>ОРЛОВ<b>FIT</b></span><small className="logo-sub">админ-панель</small></Link>
          {user && (
            <>
              <nav className="main-nav admin-nav open-always" aria-label="Разделы панели">
                {MENU.filter(([, , p]) => user.permissions.includes(p)).map(([to, label]) => <NavLink key={to} to={to}>{label}</NavLink>)}
              </nav>
              <div className="header-actions">
                <span className="whoami">{user.fullName} · {user.roleName}</span>
                <button className="btn btn-ghost btn-sm" type="button" onClick={logout}>Выйти</button>
              </div>
            </>
          )}
        </div>
      </header>
      <main className="admin-main container">
        {flash && <div className={`alert alert-${flash.type}`} role={flash.type === 'err' ? 'alert' : 'status'}>{flash.msg}</div>}
        <Outlet />
      </main>
      <footer className="admin-foot container"><a href="/" target="_blank" rel="noopener noreferrer">Открыть сайт</a></footer>
    </FlashCtx.Provider>
  );
}

/** Защита страницы: требует вход и право. */
export function Guard({ perm, title, children }: { perm: string; title: string; children: React.ReactNode }) {
  const { user, ready } = useApp();
  const nav = useNavigate();
  const setFlash = useFlash();
  useEffect(() => { if (ready && !user) nav('/admin/login', { replace: true }); }, [ready, user, nav]);
  useEffect(() => { setFlash(null); }, [title, setFlash]);
  if (!ready || !user) return null;
  if (!user.permissions.includes(perm)) return <div className="alert alert-err">Недостаточно прав для просмотра этого раздела.</div>;
  return (<><h1 className="page-title">{title}</h1>{children}</>);
}
