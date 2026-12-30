const TZ = 'Europe/Samara';
const WD = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
export const WEEKDAYS = WD;

/** Дата «ГГГГ-ММ-ДД» момента времени в часовом поясе тренера. */
export const dayKey = (ts: string | Date): string => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ts));
export const todayKey = (): string => dayKey(new Date());
export const timeOf = (ts: string): string => new Intl.DateTimeFormat('ru-RU', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(ts));

const toUtc = (k: string): Date => { const [y, m, d] = k.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const fromUtc = (d: Date): string => d.toISOString().slice(0, 10);
export const addDays = (k: string, n: number): string => { const d = toUtc(k); d.setUTCDate(d.getUTCDate() + n); return fromUtc(d); };
export const addMonths = (k: string, n: number): string => { const d = toUtc(k); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); return fromUtc(d); };
/** Понедельник недели, в которую попадает дата. */
export const weekStart = (k: string): string => addDays(k, -((toUtc(k).getUTCDay() + 6) % 7));
export const monthStart = (k: string): string => k.slice(0, 8) + '01';
export const monthEnd = (k: string): string => addDays(addMonths(monthStart(k), 1), -1);

export const fmtDay = (k: string): string => { const d = toUtc(k); return `${WD[(d.getUTCDay() + 6) % 7]}, ${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };
export const fmtMonth = (k: string): string => { const d = toUtc(k); return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
export const dayNum = (k: string): number => toUtc(k).getUTCDate();
export const isoWeekday = (k: string): number => (toUtc(k).getUTCDay() + 6) % 7;
