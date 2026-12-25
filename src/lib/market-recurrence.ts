export const MARKET_RECURRENCES = [
  'none',
  'weekly',
  'biweekly',
  'monthly-day',
  'monthly-nth-weekday',
] as const;

export type MarketRecurrence = (typeof MARKET_RECURRENCES)[number];

export const MARKET_RECURRENCE_LABELS: Record<MarketRecurrence, string> = {
  none: 'No se repite',
  weekly: 'Cada semana',
  biweekly: 'Cada 2 semanas',
  'monthly-day': 'Cada mes (mismo día del mes)',
  'monthly-nth-weekday': 'Cada mes (mismo día de la semana)',
};

export const MARKET_IMAGE_KINDS = ['poster', 'photo'] as const;
export type MarketImageKind = (typeof MARKET_IMAGE_KINDS)[number];

export function isMarketRecurrence(value: unknown): value is MarketRecurrence {
  return typeof value === 'string' && (MARKET_RECURRENCES as readonly string[]).includes(value);
}

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const WEEKDAYS_PLURAL = ['domingos', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados'];
const ORDINALS = ['primer', 'segundo', 'tercer', 'cuarto', 'quinto'];

/**
 * Human description of a market's recurrence derived from its anchor date.
 * Examples: "Cada semana, los sábados", "Cada mes, tercer domingo", "Cada mes, último domingo".
 */
export function describeRecurrence(input: { recurrence: string; startDate: string }): string {
  if (!isMarketRecurrence(input.recurrence) || input.recurrence === 'none') {
    return MARKET_RECURRENCE_LABELS.none;
  }
  const date = new Date(`${input.startDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return MARKET_RECURRENCE_LABELS[input.recurrence];

  const weekday = date.getUTCDay();
  const day = date.getUTCDate();

  if (input.recurrence === 'weekly') return `Cada semana, los ${WEEKDAYS_PLURAL[weekday]}`;
  if (input.recurrence === 'biweekly') return `Cada 2 semanas, los ${WEEKDAYS_PLURAL[weekday]}`;
  if (input.recurrence === 'monthly-day') return `Cada mes, día ${day}`;

  const daysInMonth = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  if (day + 7 > daysInMonth) return `Cada mes, último ${WEEKDAYS[weekday]}`;
  const ordinal = ORDINALS[Math.min(3, Math.floor((day - 1) / 7))];
  return `Cada mes, ${ordinal} ${WEEKDAYS[weekday]}`;
}
