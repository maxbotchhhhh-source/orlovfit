import { useApp } from '../context';
import { goal } from '../lib/analytics';
import { phoneHref } from '../lib/format';

export default function TrainerContacts({ title }: { title: string }) {
  const { content } = useApp();
  if (!content) return null;
  const s = content.site;
  return (
    <div className="trainer-contacts card">
      <strong>{title}</strong>
      <a href={phoneHref(s.phone)} onClick={() => goal('phone_click')}>{s.phone}</a>
      {s.max && <a href={s.max} target="_blank" rel="noopener noreferrer" onClick={() => goal('messenger_click')}>Написать в MAX</a>}
    </div>
  );
}
