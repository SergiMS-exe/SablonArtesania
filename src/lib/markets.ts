import { and, asc, eq, isNull, ne } from 'drizzle-orm';
import { db, schema } from './db/client.ts';
import type { Market, MarketImage } from './db/schema.ts';
import { isMarketRecurrence } from './market-recurrence.ts';

export type { Market, MarketImage };

export interface MarketOccurrence {
  key: string;
  market: Market;
  startDate: string;
  endDate: string;
  images: MarketImage[];
}

interface DateRange {
  startDate: string;
  endDate: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const parseIso = (value: string) => new Date(`${value}T00:00:00.000Z`);
const formatIso = (date: Date) => date.toISOString().slice(0, 10);

const todayIso = () => formatIso(new Date());

const endOfMonthMonthsAhead = (monthsAhead: number) => {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + monthsAhead;
  return formatIso(new Date(Date.UTC(year, month + 1, 0)));
};

const monthStartAfter = (year: number, month: number, anchor: Date) => {
  const anchorYear = anchor.getUTCFullYear();
  const anchorMonth = anchor.getUTCMonth();
  if (year < anchorYear || (year === anchorYear && month < anchorMonth)) {
    return { year: anchorYear, month: anchorMonth };
  }
  return { year, month };
};

function occurrenceRangesForMarket(market: Market, from: string, to: string): DateRange[] {
  const recurrence = isMarketRecurrence(market.recurrence) ? market.recurrence : 'none';

  if (recurrence === 'none') {
    if (market.endDate < from || market.startDate > to) return [];
    return [{ startDate: market.startDate, endDate: market.endDate }];
  }

  const anchorIso = market.startDate;
  const limitTo = market.recurrenceUntil && market.recurrenceUntil < to
    ? market.recurrenceUntil
    : to;
  if (anchorIso > limitTo) return [];

  const ranges: DateRange[] = [];

  if (recurrence === 'weekly' || recurrence === 'biweekly') {
    const stepDays = recurrence === 'weekly' ? 7 : 14;
    const anchor = parseIso(anchorIso);
    const limit = parseIso(limitTo);
    const fromDate = parseIso(from);
    let step = 0;
    if (fromDate > anchor) {
      step = Math.max(
        0,
        Math.ceil((fromDate.getTime() - anchor.getTime()) / (DAY_MS * stepDays)),
      );
    }
    for (;; step += 1) {
      const date = new Date(anchor.getTime() + step * stepDays * DAY_MS);
      if (date > limit) break;
      const iso = formatIso(date);
      ranges.push({ startDate: iso, endDate: iso });
    }
    return ranges;
  }

  const anchor = parseIso(anchorIso);
  const anchorYear = anchor.getUTCFullYear();
  const anchorMonth = anchor.getUTCMonth();
  const fromDate = parseIso(from);
  const limit = parseIso(limitTo);

  let cursor = monthStartAfter(
    fromDate.getUTCFullYear(),
    fromDate.getUTCMonth(),
    anchor,
  );

  for (;;) {
    const year = cursor.year;
    const month = cursor.month;
    const dim = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

    let day: number | null = null;
    if (recurrence === 'monthly-day') {
      const anchorDay = anchor.getUTCDate();
      day = Math.min(anchorDay, dim);
    } else {
      const weekday = anchor.getUTCDay();
      const anchorDay = anchor.getUTCDate();
      const anchorDim = new Date(
        Date.UTC(anchorYear, anchorMonth + 1, 0),
      ).getUTCDate();
      const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
      const firstOccurrence = 1 + ((weekday - firstWeekday + 7) % 7);
      const isLast = anchorDay + 7 > anchorDim;
      if (isLast) {
        day = firstOccurrence + 7 * Math.floor((dim - firstOccurrence) / 7);
      } else {
        const ordinal = Math.floor((anchorDay - 1) / 7);
        const candidate = firstOccurrence + ordinal * 7;
        if (candidate <= dim) day = candidate;
      }
    }

    if (day !== null) {
      const date = new Date(Date.UTC(year, month, day));
      if (date > limit) break;
      const iso = formatIso(date);
      if (iso >= anchorIso && iso >= from) {
        ranges.push({ startDate: iso, endDate: iso });
      }
    }

    cursor = month === 11
      ? { year: year + 1, month: 0 }
      : { year, month: month + 1 };
  }

  return ranges;
}

async function loadActiveMarketImages() {
  const rows = await db
    .select()
    .from(schema.marketImages)
    .where(isNull(schema.marketImages.deletedAt))
    .orderBy(
      asc(schema.marketImages.marketId),
      asc(schema.marketImages.sortOrder),
      asc(schema.marketImages.id),
    );
  const byMarket = new Map<number, MarketImage[]>();
  for (const row of rows) {
    const list = byMarket.get(row.marketId) ?? [];
    list.push(row);
    byMarket.set(row.marketId, list);
  }
  return byMarket;
}

/**
 * Ocurrencias próximas de mercados activos, expandiendo los recurrentes.
 * Por defecto cubre desde hoy hasta el final del mes dentro de 12 meses
 * (ampliado si hay mercados puntuales o recurrentes con fecha límite posterior).
 */
export async function getUpcomingMarketOccurrences(options: {
  from?: string;
  to?: string;
  limit?: number;
} = {}): Promise<MarketOccurrence[]> {
  if (!db) return [];

  const from = options.from ?? todayIso();
  const markets = await db
    .select()
    .from(schema.markets)
    .where(eq(schema.markets.active, true))
    .orderBy(
      asc(schema.markets.startDate),
      asc(schema.markets.sortOrder),
      asc(schema.markets.id),
    );

  let to = options.to;
  if (!to) {
    let candidate = endOfMonthMonthsAhead(12);
    for (const market of markets) {
      if (market.recurrence === 'none') {
        if (market.endDate > candidate) candidate = market.endDate;
      } else if (market.recurrenceUntil && market.recurrenceUntil > candidate) {
        candidate = market.recurrenceUntil;
      }
    }
    to = candidate;
  }

  const imagesByMarket = await loadActiveMarketImages();
  const occurrences: MarketOccurrence[] = [];

  for (const market of markets) {
    const images = imagesByMarket.get(market.id) ?? [];
    for (const range of occurrenceRangesForMarket(market, from, to)) {
      occurrences.push({
        key: `${market.id}:${range.startDate}:${range.endDate}`,
        market,
        startDate: range.startDate,
        endDate: range.endDate,
        images,
      });
    }
  }

  occurrences.sort((a, b) => {
    if (a.startDate !== b.startDate) return a.startDate.localeCompare(b.startDate);
    if (a.market.sortOrder !== b.market.sortOrder) return a.market.sortOrder - b.market.sortOrder;
    if (a.market.id !== b.market.id) return a.market.id - b.market.id;
    return a.key.localeCompare(b.key);
  });

  if (options.limit != null) return occurrences.slice(0, options.limit);
  return occurrences;
}

/**
 * Próximas fechas (ISO) de un mercado concreto, expandiendo su recurrencia.
 * Útil para el listado del panel: devuelve hasta `count` fechas futuras.
 */
export function getUpcomingDatesForMarket(
  market: Market,
  count = 3,
  fromIso = todayIso(),
): string[] {
  const recurrence = isMarketRecurrence(market.recurrence) ? market.recurrence : 'none';
  if (recurrence === 'none') {
    return market.endDate >= fromIso || market.startDate >= fromIso ? [market.startDate] : [];
  }

  const from = fromIso > market.startDate ? fromIso : market.startDate;
  let to = market.recurrenceUntil ?? endOfMonthMonthsAhead(24);
  if (market.startDate > to) to = market.startDate;

  let ranges = occurrenceRangesForMarket(market, from, to);
  if (ranges.length < count && !market.recurrenceUntil) {
    // Por si la primera fecha está muy lejos o la frecuencia es muy baja.
    const year = Number(to.slice(0, 4));
    const extendedTo = `${year + 5}${to.slice(4)}`;
    ranges = occurrenceRangesForMarket(market, from, extendedTo);
  }
  return ranges.slice(0, count).map((range) => range.startDate);
}

export async function getActiveRecurringMarkets(): Promise<
  { market: Market; images: MarketImage[] }[]
> {
  if (!db) return [];
  const markets = await db
    .select()
    .from(schema.markets)
    .where(and(eq(schema.markets.active, true), ne(schema.markets.recurrence, 'none')))
    .orderBy(asc(schema.markets.sortOrder), asc(schema.markets.id));

  if (markets.length === 0) return [];
  const imagesByMarket = await loadActiveMarketImages();
  return markets.map((market) => ({
    market,
    images: imagesByMarket.get(market.id) ?? [],
  }));
}
