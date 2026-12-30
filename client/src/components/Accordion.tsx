import { useState } from 'react';

export default function Accordion({ items }: { items: [string, string][] }) {
  const [open, setOpen] = useState<Record<number, boolean>>({});
  return (
    <div className="accordion">
      {items.map(([qq, aa], i) => (
        <div className="acc-item" key={i}>
          <h3>
            <button type="button" className="acc-btn" aria-expanded={!!open[i]} aria-controls={`faq-${i}`} id={`faq-btn-${i}`}
              onClick={() => setOpen((o) => ({ ...o, [i]: !o[i] }))}>
              {qq}<span className="acc-ico" aria-hidden="true" />
            </button>
          </h3>
          <div className="acc-panel" id={`faq-${i}`} role="region" aria-labelledby={`faq-btn-${i}`} hidden={!open[i]}><p>{aa}</p></div>
        </div>
      ))}
    </div>
  );
}
