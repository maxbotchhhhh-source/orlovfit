import { useEffect } from 'react';

/** Заголовок, описание и noindex страницы (SPA: меняем <head> на клиенте). */
export function usePage(title: string, description?: string, noindex = false): void {
  useEffect(() => {
    document.title = title;
    const set = (sel: string, create: () => HTMLMetaElement, val: string) => {
      let el = document.head.querySelector<HTMLMetaElement>(sel);
      if (!el) { el = create(); document.head.appendChild(el); }
      el.content = val;
    };
    if (description) {
      set('meta[name=description]', () => Object.assign(document.createElement('meta'), { name: 'description' }), description);
    }
    const robots = document.head.querySelector<HTMLMetaElement>('meta[name=robots]');
    if (noindex) {
      set('meta[name=robots]', () => Object.assign(document.createElement('meta'), { name: 'robots' }), 'noindex, follow');
    } else if (robots) {
      robots.remove();
    }
  }, [title, description, noindex]);
}
