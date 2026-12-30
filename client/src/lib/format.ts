export const money = (v: number | string) => `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(Number(v)).replace(/ /g, ' ')} ₽`;

export function plural(n: number, one: string, few: string, many: string): string {
  const m = n % 100;
  if (m >= 11 && m <= 14) return many;
  switch (n % 10) { case 1: return one; case 2: case 3: case 4: return few; default: return many; }
}

const TZ = 'Europe/Samara';
export function fmtDt(ts: string | null | undefined, seconds = false): string {
  if (!ts) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    ...(seconds ? { second: '2-digit' } : {}),
  }).format(new Date(ts)).replace(',', '');
}

export const phoneHref = (phone: string) => `tel:+${phone.replace(/\D+/g, '')}`;

/** Маска телефона +7 (XXX) XXX-XX-XX */
export function maskPhone(value: string): string {
  let d = value.replace(/\D/g, '');
  if (d[0] === '7' || d[0] === '8') d = d.slice(1);
  d = d.slice(0, 10);
  let out = '';
  if (d.length) out = '+7 (' + d.slice(0, 3);
  if (d.length >= 3) out += ') ' + d.slice(3, 6);
  if (d.length >= 6) out += '-' + d.slice(6, 8);
  if (d.length >= 8) out += '-' + d.slice(8, 10);
  return out;
}
