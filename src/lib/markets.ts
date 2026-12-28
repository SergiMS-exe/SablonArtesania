import { and, asc, eq, isNull, ne } from 'drizzle-orm';
import { db, schema } from './db/client.ts';
import type { Market, MarketImage } from './db/schema.ts';
import {
  endOfMonthMonthsAhead,
  getUpcomingDatesForMarket,
  occurrenceRangesForMarket,
  todayIso,
} from './market-dates.ts';

export type { Market, MarketImage };
export { getUpcomingDatesForMarket };

export interface MarketOccurrence {
  key: string;
  market: Market;
  startDate: string;
  endDate: string;
  images: MarketImage[];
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
