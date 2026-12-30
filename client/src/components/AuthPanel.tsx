import { FormEvent, useState } from 'react';
import { useApp } from '../context';
import { api, setCsrf } from '../lib/api';
import { maskPhone } from '../lib/format';

/** Вход и регистрация клиента (для тренера и администратора — тот же вход по логину). */
export default function AuthPanel({ onDone }: { onDone?: () => void }) {
  const { refreshSession } = useApp();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const body = mode === 'login' ? { login, password } : { name, phone, password, consent };
      const r = await api<{ csrf: string }>(mode === 'login' ? '/api/auth/login' : '/api/auth/register', { method: 'POST', body });
      if (r.csrf) setCsrf(r.csrf);
      await refreshSession();
      onDone?.();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <div className="panel login-box">
      <div className="filters">
        <a href="#" className={mode === 'login' ? 'on' : ''} onClick={(e) => { e.preventDefault(); setMode('login'); setError(''); }}>Вход</a>
        <a href="#" className={mode === 'register' ? 'on' : ''} onClick={(e) => { e.preventDefault(); setMode('register'); setError(''); }}>Регистрация</a>
      </div>
      {error && <div className="alert alert-err" role="alert">{error}</div>}
      <form className="lead-form" onSubmit={submit}>
        {mode === 'register' && (
          <>
            <div className="field"><label htmlFor="reg-name">Имя и фамилия</label><input id="reg-name" required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div className="field"><label htmlFor="reg-phone">Телефон</label><input id="reg-phone" required inputMode="tel" autoComplete="tel" placeholder="+7 (___) ___-__-__" value={phone} onChange={(e) => setPhone(maskPhone(e.target.value))} /></div>
          </>
        )}
        {mode === 'login' && (
          <div className="field"><label htmlFor="auth-login">Телефон или логин</label><input id="auth-login" required autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} /></div>
        )}
        <div className="field">
          <label htmlFor="auth-pass">Пароль</label>
          <input id="auth-pass" type="password" required minLength={mode === 'register' ? 8 : undefined} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
          {mode === 'register' && <div className="hint">Не менее 8 символов. Входить в кабинет вы будете по номеру телефона.</div>}
        </div>
        {mode === 'register' && (
          <label className="check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required /> Согласен на обработку персональных данных</label>
        )}
        <button className="btn btn-accent btn-block" type="submit" disabled={busy}>{mode === 'login' ? 'Войти' : 'Создать кабинет'}</button>
      </form>
    </div>
  );
}
