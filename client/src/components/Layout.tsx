import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useApp, useUi } from '../context';
import { goal } from '../lib/analytics';
import { phoneHref } from '../lib/format';
import LeadForm from './LeadForm';

const NAV: [string, string][] = [['about', 'Обо мне'], ['services', 'Услуги'], ['tariffs', 'Тарифы'], ['results', 'Результаты'], ['reviews', 'Отзывы'], ['contacts', 'Контакты']];

/** Каркас публичных страниц: шапка, подвал, «Наверх», cookie-баннер, модальное окно с формой. */
export default function Layout() {
  const { content, user } = useApp();
  const { openModal, modalOpen, closeModal, preset } = useUi();
  const { pathname } = useLocation();
  const home = pathname === '/' ? '' : '/';
  const [menu, setMenu] = useState(false);
  const [showTop, setShowTop] = useState(false);
  const [cookieOk, setCookieOk] = useState(true);
  const dlg = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    try { setCookieOk(!!localStorage.getItem('cookie_ok')); } catch { setCookieOk(false); }
    const onScroll = () => setShowTop(window.scrollY >= 700);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('scroll', onScroll); document.removeEventListener('keydown', onKey); };
  }, []);
  useEffect(() => { setMenu(false); }, [pathname]);

  useEffect(() => {
    const d = dlg.current;
    if (!d) return;
    if (modalOpen && !d.open) {
      if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
      d.querySelector<HTMLInputElement>('input[name=name]')?.focus();
    }
    if (!modalOpen && d.open) d.close();
  }, [modalOpen]);

  if (!content) return null;
  const s = content.site;
  const ph = phoneHref(s.phone);

  return (
    <>
      <a className="skip-link" href="#main">Перейти к содержимому</a>
      <header className="site-header" id="top">
        <div className="container header-inner">
          <a className="logo" href={`${home}#top`} aria-label="Максим Орлов — на главную">
            <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><rect width="34" height="34" rx="8" fill="#FF5A1F" /><path d="M8 13v8M11 10v14M23 10v14M26 13v8M11 17h12" stroke="#111" strokeWidth="2.4" strokeLinecap="round" /></svg>
            <span>ОРЛОВ<b>FIT</b></span>
          </a>
          <nav className={`main-nav${menu ? ' open' : ''}`} id="main-nav" aria-label="Главное меню" onClick={(e) => { if ((e.target as HTMLElement).tagName === 'A') setMenu(false); }}>
            {NAV.map(([id, label]) => <a key={id} href={`${home}#${id}`}>{label}</a>)}
          </nav>
          <div className="header-actions">
            <a className="header-phone" href={ph} onClick={() => goal('phone_click')}>{s.phone}</a>
            <Link className="btn btn-outline-dark btn-sm cab-link" to="/cabinet">{user ? 'Мой кабинет' : 'Войти'}</Link>
            <button type="button" className="btn btn-accent btn-sm" onClick={() => openModal()}>Записаться</button>
            <button type="button" className="burger" aria-label={menu ? 'Закрыть меню' : 'Открыть меню'} aria-expanded={menu} aria-controls="main-nav" onClick={() => setMenu(!menu)}><span /><span /><span /></button>
          </div>
        </div>
      </header>

      <Outlet />

      <footer className="site-footer">
        <div className="container footer-grid">
          <div>
            <div className="footer-logo">ОРЛОВ<b>FIT</b></div>
            <p>Персональный фитнес-тренер в Тольятти. Результат за 12 недель без изнурительных диет.</p>
          </div>
          <div>
            <h3>Контакты</h3>
            <p><a href={ph} onClick={() => goal('phone_click')}>{s.phone}</a></p>
            <p>{s.address}</p>
            <p>{s.workHours}</p>
          </div>
          <div>
            <h3>Мы в сети</h3>
            <ul className="social">
              {s.max && <li><a href={s.max} target="_blank" rel="noopener noreferrer">MAX</a></li>}
              {s.vk && <li><a href={s.vk} target="_blank" rel="noopener noreferrer">ВКонтакте</a></li>}
            </ul>
          </div>
          <div>
            <h3>Информация</h3>
            <p><Link to="/privacy" target="_blank" rel="noopener">Политика конфиденциальности</Link></p>
            {home !== '' && <p><Link to="/">На главную</Link></p>}
          </div>
        </div>
        <div className="container footer-bottom">© {new Date().getFullYear()} Максим Орлов. Все права защищены.</div>
      </footer>

      <button type="button" className="to-top" aria-label="Наверх" hidden={!showTop} onClick={() => window.scrollTo({ top: 0 })}>↑</button>

      <div className="cookie" hidden={cookieOk} role="dialog" aria-label="Уведомление о cookie">
        <p>Мы используем файлы cookie и сервис Яндекс Метрика для работы сайта и аналитики. Продолжая пользоваться сайтом, вы соглашаетесь с <Link to="/privacy" target="_blank" rel="noopener">политикой обработки персональных данных</Link>.</p>
        <button type="button" className="btn btn-accent btn-sm" onClick={() => { try { localStorage.setItem('cookie_ok', '1'); } catch { /* ignore */ } setCookieOk(true); }}>Принять</button>
      </div>

      <dialog className="modal" ref={dlg} aria-labelledby="modal-title" onClose={closeModal}
        onClick={(e) => { if (e.target === dlg.current) closeModal(); }}>
        <button type="button" className="modal-close" onClick={closeModal} aria-label="Закрыть">×</button>
        <h2 id="modal-title">Запись на пробное занятие</h2>
        <p className="muted">Оставьте контакты — я перезвоню в течение рабочего дня.</p>
        <LeadForm id="modal" presetService={preset} onSent={() => setTimeout(closeModal, 4000)} />
      </dialog>
    </>
  );
}
