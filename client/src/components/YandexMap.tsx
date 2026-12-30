import { useEffect, useRef, useState } from 'react';

declare global { interface Window { ymaps?: any } }

interface Props { apiKey: string; lat: number; lon: number; address: string }

/** Яндекс.Карта подгружается лениво, когда блок попадает в область видимости. Без ключа — ссылка на Яндекс Карты. */
export default function YandexMap({ apiKey, lat, lon, address }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(!apiKey);

  useEffect(() => {
    const el = box.current;
    if (!el || !apiKey) return;
    let destroyed = false;
    let map: any;
    const init = () => window.ymaps.ready(() => {
      if (destroyed || !box.current) return;
      const c = [lat, lon];
      map = new window.ymaps.Map(box.current, { center: c, zoom: 15, controls: ['zoomControl', 'geolocationControl', 'routeButtonControl'] });
      map.geoObjects.add(new window.ymaps.Placemark(c, { balloonContent: address, hintContent: 'Место проведения занятий' }, { preset: 'islands#redDotIcon' }));
      map.behaviors.disable('scrollZoom');
      setReady(true);
    });
    const load = () => {
      if (window.ymaps) return init();
      const sc = document.createElement('script');
      sc.src = `https://api-maps.yandex.ru/2.1/?apikey=${encodeURIComponent(apiKey)}&lang=ru_RU`;
      sc.async = true;
      sc.onload = init;
      sc.onerror = () => setFailed(true);
      document.head.appendChild(sc);
    };
    const io = 'IntersectionObserver' in window
      ? new IntersectionObserver((en, ob) => { if (en[0].isIntersecting) { load(); ob.disconnect(); } }, { rootMargin: '300px' })
      : null;
    if (io) io.observe(el); else load();
    return () => { destroyed = true; io?.disconnect(); map?.destroy?.(); };
  }, [apiKey, lat, lon, address]);

  return (
    <div className="map" id="map" role="region" aria-label="Карта: место проведения занятий" ref={box} style={ready ? { display: 'block' } : undefined}>
      {!ready && (
        <p className="map-fallback">
          {failed ? 'Не удалось загрузить карту.' : 'Карта загружается…'}<br />
          <a href={`https://yandex.ru/maps/?pt=${lon},${lat}&z=16&l=map`} target="_blank" rel="noopener noreferrer">Открыть в Яндекс Картах</a>
        </p>
      )}
    </div>
  );
}
