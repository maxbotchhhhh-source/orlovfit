import { Link, useNavigate } from 'react-router-dom';
import { usePage } from '../lib/page';
import TrainerContacts from '../components/TrainerContacts';

export default function Thanks() {
  usePage('Спасибо за заявку — Максим Орлов', 'Заявка на пробное занятие принята.', true);
  const nav = useNavigate();
  return (
    <main id="main" className="inner-page">
      <div className="container narrow thanks">
        <div className="thanks-ico" aria-hidden="true">✓</div>
        <h1 className="page-title">Спасибо за заявку!</h1>
        <p className="lead">Я получил ваши данные и свяжусь с вами в течение рабочего дня (обычно в течение 2–3 часов с 09:00 до 21:00), чтобы согласовать время пробного занятия.</p>
        <div className="page-actions">
          <Link className="btn btn-accent" to="/">На главную</Link>
          <button type="button" className="btn btn-outline-dark" onClick={() => nav(-1)}>Назад</button>
        </div>
        <TrainerContacts title="Не хотите ждать?" />
      </div>
    </main>
  );
}
