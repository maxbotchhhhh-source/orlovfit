declare global { interface Window { ym?: any; ymaps?: any } }

let counter = 0;
/** Подключает Яндекс Метрику (если задан номер счётчика). */
export function initMetrika(id: number): void {
  if (!id || counter) return;
  counter = id;
  const ym: any = function (...a: unknown[]) { (ym.a = ym.a || []).push(a); };
  ym.l = Date.now();
  window.ym = ym;
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://mc.yandex.ru/metrika/tag.js';
  document.head.appendChild(s);
  ym(id, 'init', { clickmap: true, trackLinks: true, accurateTrackBounce: true, webvisor: false });
}

export function goal(name: string): void {
  if (window.ym && counter) window.ym(counter, 'reachGoal', name);
}
