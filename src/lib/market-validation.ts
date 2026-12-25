import { isMarketRecurrence, type MarketRecurrence } from './market-recurrence.ts';

export interface MarketInput {
  location: string;
  startDate: string;
  endDate: string;
  schedule: string;
  instagramUrl: string | null;
  recurrence: MarketRecurrence;
  recurrenceUntil: string | null;
  active: boolean;
  sortOrder: number;
}

export const DEFAULT_MARKET_SCHEDULE = '11:00 a 15:00';

export function parseMarketInput(
  body: Record<string, unknown>,
  current?: MarketInput,
): { value: MarketInput } | { error: string } {
  const location = typeof body.location === 'string'
    ? body.location.trim()
    : current?.location ?? '';
  if (!location) return { error: 'location_required' };
  if (location.length > 255) return { error: 'location_too_long' };

  const startDate = typeof body.startDate === 'string'
    ? body.startDate.trim()
    : current?.startDate ?? '';
  if (!isIsoDate(startDate)) return { error: 'invalid_date' };

  const recurrenceValue = body.recurrence !== undefined
    ? body.recurrence
    : current?.recurrence ?? 'none';
  if (!isMarketRecurrence(recurrenceValue)) return { error: 'invalid_recurrence' };
  const recurrence = recurrenceValue;

  let endDate: string;
  let recurrenceUntil: string | null = null;

  if (recurrence === 'none') {
    endDate = typeof body.endDate === 'string'
      ? body.endDate.trim()
      : body.endDate === null
        ? startDate
        : current && current.recurrence === 'none'
          ? current.endDate
          : startDate;
    if (!isIsoDate(endDate)) return { error: 'invalid_date' };
    if (endDate < startDate) return { error: 'end_before_start' };
  } else {
    endDate = startDate;
    const untilValue = body.recurrenceUntil !== undefined
      ? body.recurrenceUntil
      : current?.recurrence === recurrence
        ? current.recurrenceUntil
        : null;
    if (untilValue !== null && untilValue !== undefined && untilValue !== '') {
      if (typeof untilValue !== 'string' || !isIsoDate(untilValue.trim())) {
        return { error: 'invalid_recurrence_until' };
      }
      recurrenceUntil = untilValue.trim();
      if (recurrenceUntil < startDate) return { error: 'recurrence_until_before_start' };
    }
  }

  const schedule = typeof body.schedule === 'string'
    ? body.schedule.trim()
    : current?.schedule ?? DEFAULT_MARKET_SCHEDULE;
  if (!schedule) return { error: 'schedule_required' };
  if (schedule.length > 255) return { error: 'schedule_too_long' };

  const instagramValue = body.instagramUrl !== undefined ? body.instagramUrl : current?.instagramUrl ?? null;
  const instagramUrl = typeof instagramValue === 'string'
    ? instagramValue.trim() || null
    : instagramValue === null
      ? null
      : current?.instagramUrl ?? null;
  if (instagramUrl && !isHttpUrl(instagramUrl)) return { error: 'invalid_instagram_url' };

  const active = typeof body.active === 'boolean' ? body.active : current?.active ?? true;
  const sortOrder = typeof body.sortOrder === 'number'
    ? Math.trunc(body.sortOrder)
    : current?.sortOrder ?? 0;

  return {
    value: {
      location,
      startDate,
      endDate,
      schedule,
      instagramUrl,
      recurrence,
      recurrenceUntil,
      active,
      sortOrder,
    },
  };
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}
