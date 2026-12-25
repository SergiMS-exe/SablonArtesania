import type { APIRoute } from 'astro';
import { jsonResponse } from '../../../lib/server-utils.ts';
import { getUpcomingMarketOccurrences } from '../../../lib/markets.ts';

export const GET: APIRoute = async () => {
  const occurrences = await getUpcomingMarketOccurrences();
  return jsonResponse(
    occurrences.map(({ key, market, startDate, endDate, images }) => ({
      key,
      id: market.id,
      location: market.location,
      startDate,
      endDate,
      schedule: market.schedule,
      instagramUrl: market.instagramUrl,
      recurrence: market.recurrence,
      recurrenceUntil: market.recurrenceUntil,
      images: images.map((image) => ({
        url: image.url,
        kind: image.kind,
        altText: image.altText,
      })),
    })),
  );
};
