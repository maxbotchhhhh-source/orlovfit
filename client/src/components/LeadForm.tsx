import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp, useUi } from '../context';
import { api, ApiError } from '../lib/api';
import { goal } from '../lib/analytics';
import { maskPhone } from '../lib/format';

interface Props { id: string; compact?: boolean; presetService?: { service: string; n: number }; inDialog?: boolean; onSent?: () => void }
type Status = { cls: '' | 'ok' | 'err'; msg: string; sent?: boolean };

/** Лид-форма: имя, телефон, услуга, комментарий, согласие (ФЗ-152). */
export default function LeadForm({ id, compact = false, presetService, onSent }: Props) {
  const { content } = useApp();
  const { chosen, setChosen } = useUi();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [service, setService] = useState('');
  const [comment, setComment] = useState('');
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState(''); // honeypot
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<Status>({ cls: '', msg: '' });
  const [busy, setBusy] = useState(false);
  const openedAt = useRef(Date.now());
  const refs = { name: useRef<HTMLInputElement>(null), phone: useRef<HTMLInputElement>(null), consent: useRef<HTMLInputElement>(null), comment: useRef<HTMLTextAreaElement>(null) };

  useEffect(() => { if (presetService && presetService.service) setService(presetService.service); if (presetService) openedAt.current = Date.now(); }, [presetService]);
  useEffect(() => { if (chosen?.service) setService(chosen.service); }, [chosen]);

  const fail = (field: string, msg: string) => {
    setErrors((e) => ({ ...e, [field]: msg }));
    (refs as Record<string, React.RefObject<HTMLElement>>)[field]?.current?.focus();
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErrors({}); setStatus({ cls: '', msg: '' });
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = 'Введите имя';
    if (phone.replace(/\D/g, '').length !== 11) errs.phone = 'Введите телефон полностью';
    if (!consent) errs.consent = '';
    if (Object.keys(errs).length) {
      setErrors(errs);
      if (!consent) setStatus({ cls: 'err', msg: 'Необходимо согласие на обработку персональных данных.' });
      (refs as Record<string, React.RefObject<HTMLElement>>)[Object.keys(errs)[0]]?.current?.focus();
      return;
    }
    setBusy(true);
    try {
      await api('/api/lead', {
        method: 'POST',
        body: {
          name, phone, comment, consent, website, service_id: service, tariff_id: chosen?.id ?? '',
          elapsed: Date.now() - openedAt.current, utm: window.location.search.slice(0, 200),
        },
      });
      goal('form_submit');
      setStatus({ cls: 'ok', msg: '', sent: true });
      setName(''); setPhone(''); setService(''); setComment(''); setConsent(false); setChosen(null);
      openedAt.current = Date.now();
      onSent?.();
    } catch (err) {
      const ae = err as ApiError;
      setStatus({ cls: 'err', msg: ae.message || 'Не удалось отправить заявку. Попробуйте ещё раз.' });
      if (ae.field && ['name', 'phone', 'consent', 'comment'].includes(ae.field)) fail(ae.field, ae.message);
    } finally {
      setBusy(false);
    }
  }

  const err = (f: string) => (errors[f] ? { 'aria-invalid': true as const } : {});
  return (
    <form className={`lead-form${compact ? ' lead-form-compact' : ''}${status.sent ? ' sent' : ''}`} onSubmit={submit} noValidate>
      <div className="hp" aria-hidden="true">
        <label>Не заполняйте это поле<input type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} /></label>
      </div>
      {chosen && (
        <div className="chosen-tariff">
          <span>Тариф: {chosen.title}</span>
          <button type="button" onClick={() => setChosen(null)} aria-label="Убрать выбранный тариф">×</button>
        </div>
      )}
      <div className="form-row">
        <div className={`field${errors.name ? ' invalid' : ''}`}>
          <label htmlFor={`${id}-name`}>Ваше имя</label>
          <input id={`${id}-name`} ref={refs.name} name="name" type="text" maxLength={100} autoComplete="name" required placeholder="Как к вам обращаться"
            value={name} onChange={(e) => setName(e.target.value)} {...err('name')} />
          {errors.name && <div className="field-err">{errors.name}</div>}
        </div>
        <div className={`field${errors.phone ? ' invalid' : ''}`}>
          <label htmlFor={`${id}-phone`}>Телефон</label>
          <input id={`${id}-phone`} ref={refs.phone} name="phone" type="tel" inputMode="tel" autoComplete="tel" required placeholder="+7 (___) ___-__-__"
            value={phone}
            onChange={(e) => {
              const it = (e.nativeEvent as InputEvent).inputType ?? '';
              const v = e.target.value;
              setPhone(it.startsWith('delete') && !/\d$/.test(v) ? v : maskPhone(v));
            }}
            onFocus={() => { if (!phone) setPhone('+7 ('); }}
            onBlur={() => { if (phone.replace(/\D/g, '').length <= 1) setPhone(''); }}
            {...err('phone')} />
          {errors.phone && <div className="field-err">{errors.phone}</div>}
        </div>
      </div>
      <div className="field">
        <label htmlFor={`${id}-service`}>Услуга</label>
        <select id={`${id}-service`} name="service_id" value={service} onChange={(e) => setService(e.target.value)}>
          <option value="">Пока не определился</option>
          {content?.services.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
        </select>
      </div>
      {!compact && (
        <div className={`field${errors.comment ? ' invalid' : ''}`}>
          <label htmlFor={`${id}-comment`}>Комментарий <span className="muted">(необязательно)</span></label>
          <textarea id={`${id}-comment`} ref={refs.comment} name="comment" rows={3} maxLength={1000} placeholder="Цель, ограничения по здоровью, удобное время"
            value={comment} onChange={(e) => setComment(e.target.value)} />
          {errors.comment && <div className="field-err">{errors.comment}</div>}
        </div>
      )}
      <label className={`check${errors.consent !== undefined ? ' invalid' : ''}`}>
        <input type="checkbox" name="consent" ref={refs.consent} required checked={consent} onChange={(e) => setConsent(e.target.checked)} {...err('consent')} />
        <span>Я даю согласие на обработку персональных данных в соответствии с <Link to="/privacy" target="_blank" rel="noopener">Политикой конфиденциальности</Link></span>
      </label>
      <button className="btn btn-accent btn-block" type="submit" disabled={busy}>{busy ? 'Отправляем…' : 'Отправить заявку'}</button>
      <p className={`form-status${status.cls ? ' ' + status.cls : ''}`} role="status" aria-live="polite">
        {status.sent ? <>✓ Спасибо! Заявка принята — я свяжусь с вами в течение рабочего дня. <Link to="/thanks">Подробнее</Link></> : status.msg}
      </p>
    </form>
  );
}
