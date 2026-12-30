import { Link } from 'react-router-dom';
import { useApp, useUi } from '../context';
import { content as C } from '../content';
import { usePage } from '../lib/page';
import { goal } from '../lib/analytics';
import { money, phoneHref, plural } from '../lib/format';
import LeadForm from '../components/LeadForm';
import Slider from '../components/Slider';
import Accordion from '../components/Accordion';
import YandexMap from '../components/YandexMap';

const ICONS: Record<string, string> = {
  'Персональные тренировки': 'M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11',
  'Групповые занятия': 'M9 5a3 3 0 1 0 0 6a3 3 0 0 0 0-6zM17 6.6a2.4 2.4 0 1 0 0 4.8a2.4 2.4 0 0 0 0-4.8zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15.5 14.3c3 .2 5.5 2.4 5.5 5.7',
  'Онлайн-сопровождение': 'M9.5 2.5h5A2.5 2.5 0 0 1 17 5v14a2.5 2.5 0 0 1-2.5 2.5h-5A2.5 2.5 0 0 1 7 19V5a2.5 2.5 0 0 1 2.5-2.5zM11 18.5h2M10 6.5l4 2.5-4 2.5z',
};
const DEFAULT_ICON = 'M13 3L5 14h6l-1 7 8-11h-6z';

export default function Landing() {
  usePage('Персональный тренер в Тольятти — Максим Орлов | Запись на пробное занятие',
    'Персональные тренировки, групповые занятия и онлайн-сопровождение в Тольятти. Индивидуальная программа, результат за 12 недель. Запишитесь на пробное занятие.');
  const { content } = useApp();
  const { openModal, setChosen } = useUi();
  if (!content) return null;
  const { site: s, services, tariffs, reviews } = content;

  return (
    <main id="main">
      <section className="hero" aria-labelledby="hero-title">
        <picture className="hero-bg"><img src="/assets/img/hero.webp" alt="" width={1920} height={1000} fetchPriority="high" /></picture>
        <div className="container hero-inner">
          <p className="eyebrow">Фитнес-тренер Максим Орлов · Тольятти</p>
          <h1 id="hero-title">{C.hero.title}</h1>
          <p className="hero-sub">{C.hero.subtitle}</p>
          <div className="hero-cta">
            <button type="button" className="btn btn-accent btn-lg" onClick={() => openModal()}>Записаться на пробное занятие</button>
            <a className="btn btn-outline btn-lg" href="#tariffs">Смотреть тарифы</a>
          </div>
          <ul className="hero-stats">{C.hero.stats.map(([n, l]) => <li key={n}><strong>{n}</strong><span>{l}</span></li>)}</ul>
        </div>
      </section>

      <section className="section" id="about" aria-labelledby="about-title">
        <div className="container">
          <h2 id="about-title">{C.about.title}</h2>
          <div className="about-grid">
            <figure className="about-photo"><img src="/assets/img/trainer.webp" alt="Фитнес-тренер Максим Орлов" width={640} height={800} loading="lazy" /></figure>
            <div className="about-body">
              <p className="lead">{C.about.lead}</p>
              {C.about.text.map((p) => <p key={p}>{p}</p>)}
              <dl className="facts">{C.about.facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
              <h3>Сертификаты и обучение</h3>
              <ul className="certs">{C.about.certs.map((c) => <li key={c}>{c}</li>)}</ul>
            </div>
          </div>
        </div>
      </section>

      <section className="section section-alt" id="services" aria-labelledby="services-title">
        <div className="container">
          <h2 id="services-title">Услуги</h2>
          <p className="section-sub">Выберите формат, который подходит вашему графику и цели.</p>
          <div className="cards cards-3">
            {services.map((sv) => (
              <article className="card service-card" key={sv.id}>
                <svg className="card-icon" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[sv.title] ?? DEFAULT_ICON} /></svg>
                <h3>{sv.title}</h3>
                <span className="badge">{sv.format}</span>
                <p>{sv.description}</p>
                <button type="button" className="link-btn" onClick={() => openModal(String(sv.id))}>Записаться →</button>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section" id="tariffs" aria-labelledby="tariffs-title">
        <div className="container">
          <h2 id="tariffs-title">Тарифы</h2>
          <p className="section-sub">Прозрачные пакеты занятий. Первое пробное занятие — бесплатно.</p>
          <div className="cards cards-3 tariffs">
            {tariffs.map((t) => {
              const per = t.sessions_count > 0 ? t.price / t.sessions_count : 0;
              const items = t.description.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
              return (
                <article className={`card tariff${t.is_featured ? ' tariff-featured' : ''}`} key={t.id}>
                  {t.is_featured && <span className="ribbon">Популярный</span>}
                  <h3>{t.title}</h3>
                  <p className="tariff-service">{t.service_title}</p>
                  <p className="price">{money(t.price)}</p>
                  <p className="price-note">{t.sessions_count} {plural(t.sessions_count, 'занятие', 'занятия', 'занятий')} · {money(per)} за занятие</p>
                  <ul className="tariff-list">{items.map((it) => <li key={it}>{it}</li>)}</ul>
                  <button type="button" className="btn btn-accent btn-block"
                    onClick={() => { setChosen({ id: String(t.id), service: String(t.service_id), title: `${t.title} — ${money(t.price)}` }); document.getElementById('booking')?.scrollIntoView({ behavior: 'smooth' }); }}>
                    Выбрать
                  </button>
                </article>
              );
            })}
          </div>
          <div className="cta-band">
            <div>
              <h3>Не уверены, какой тариф выбрать?</h3>
              <p>Оставьте телефон — подскажу и запишу на бесплатное пробное занятие.</p>
            </div>
            <LeadForm id="cta" compact />
          </div>
        </div>
      </section>

      <section className="section section-alt" id="results" aria-labelledby="results-title">
        <div className="container">
          <h2 id="results-title">Результаты клиентов</h2>
          <p className="section-sub">Изменения за 12 недель регулярных занятий.</p>
          <p className="results-note">{C.resultsNote}</p>
          <div className="cards cards-3">
            {C.results.map((r) => (
              <figure className="card result" key={r.name}>
                <div className="ba">
                  <div><img src={`/assets/img/${r.before}`} alt={`${r.name}: до`} width={328} height={840} loading="lazy" /><span>До</span></div>
                  <div><img src={`/assets/img/${r.after}`} alt={`${r.name}: после`} width={328} height={840} loading="lazy" /><span className="after">После</span></div>
                </div>
                <figcaption><strong>{r.name}</strong><br />{r.text}<small className="meta">{r.meta}</small></figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      <section className="section" id="reviews" aria-labelledby="reviews-title">
        <div className="container">
          <h2 id="reviews-title">Отзывы</h2>
          {reviews.length ? <Slider items={reviews} /> : <p className="muted">Скоро здесь появятся отзывы клиентов.</p>}
        </div>
      </section>

      <section className="section section-alt" id="faq" aria-labelledby="faq-title">
        <div className="container narrow">
          <h2 id="faq-title">Вопросы и ответы</h2>
          <Accordion items={C.faq} />
        </div>
      </section>

      <section className="section" id="booking" aria-labelledby="booking-title">
        <div className="container booking">
          <div className="booking-info">
            <h2 id="booking-title">Запишитесь на пробное занятие</h2>
            <p>Первая встреча бесплатна: познакомимся, определим цель и проведём тренировку в комфортном темпе.</p>
            <ul className="check-list">
              <li>Ответ в течение рабочего дня</li>
              <li>Подберём формат под ваш график</li>
              <li>Без обязательств и скрытых платежей</li>
            </ul>
            <p className="messengers">
              {s.max && <a className="btn btn-outline-dark btn-sm" href={s.max} target="_blank" rel="noopener noreferrer" onClick={() => goal('messenger_click')}>Написать в MAX</a>}
              <Link className="btn btn-outline-dark btn-sm" to="/cabinet">Личный кабинет клиента</Link>
            </p>
          </div>
          <div className="booking-form card"><LeadForm id="main" /></div>
        </div>
      </section>

      <section className="section section-alt" id="contacts" aria-labelledby="contacts-title">
        <div className="container">
          <h2 id="contacts-title">Контакты</h2>
          <div className="contacts-grid">
            <div className="contact-list">
              <p><span className="muted">Телефон</span><br /><a className="big-link" href={phoneHref(s.phone)} onClick={() => goal('phone_click')}>{s.phone}</a></p>
              <p><span className="muted">Адрес занятий</span><br />{s.address}</p>
              <p><span className="muted">Режим работы</span><br />{s.workHours}</p>
              {s.email && <p><span className="muted">E-mail</span><br /><a href={`mailto:${s.email}`}>{s.email}</a></p>}
              <a className="btn btn-accent" target="_blank" rel="noopener noreferrer" href={`https://yandex.ru/maps/?rtext=~${s.mapLat},${s.mapLon}&rtt=auto`}>Построить маршрут</a>
            </div>
            <YandexMap apiKey={content.integrations.ymapsKey} lat={s.mapLat} lon={s.mapLon} address={s.address} />
          </div>
        </div>
      </section>
    </main>
  );
}
