import type { APIRoute } from 'astro';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { db, schema } from '../../../../../lib/db/client.ts';
import { jsonResponse } from '../../../../../lib/server-utils.ts';
import { saveUpload, UploadValidationError } from '../../../../../lib/storage.ts';
import { MARKET_IMAGE_KINDS, type MarketImageKind } from '../../../../../lib/market-recurrence.ts';

export const POST: APIRoute = async ({ params, request }) => {
  if (!db) return jsonResponse({ error: 'db_unavailable' }, { status: 503 });
  const id = parseInt(params.id ?? '', 10);
  if (!Number.isFinite(id)) return jsonResponse({ error: 'bad_id' }, { status: 400 });

  const market = await db
    .select({ id: schema.markets.id })
    .from(schema.markets)
    .where(eq(schema.markets.id, id))
    .limit(1);
  if (!market[0]) return jsonResponse({ error: 'not_found' }, { status: 404 });

  const form = await request.formData();
  const files = form.getAll('images').filter((f): f is File => f instanceof File);
  if (files.length === 0) return jsonResponse({ error: 'no_files' }, { status: 400 });

  const kindValue = form.get('kind');
  const kind: MarketImageKind =
    typeof kindValue === 'string' && (MARKET_IMAGE_KINDS as readonly string[]).includes(kindValue)
      ? (kindValue as MarketImageKind)
      : 'photo';

  const altValue = form.get('altText');
  const altText = typeof altValue === 'string' && altValue.trim() ? altValue.trim() : null;

  const existing = await db
    .select({ sortOrder: schema.marketImages.sortOrder })
    .from(schema.marketImages)
    .where(and(eq(schema.marketImages.marketId, id), isNull(schema.marketImages.deletedAt)))
    .orderBy(asc(schema.marketImages.sortOrder));
  let nextOrder =
    existing.length > 0 ? (existing[existing.length - 1].sortOrder ?? 0) + 1 : 0;

  if (kind === 'poster') {
    await db
      .update(schema.marketImages)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(schema.marketImages.marketId, id),
          eq(schema.marketImages.kind, 'poster'),
          isNull(schema.marketImages.deletedAt),
        ),
      );
  }

  const filesToSave = kind === 'poster' ? files.slice(0, 1) : files;
  const created: (typeof schema.marketImages.$inferSelect)[] = [];
  try {
    for (const file of filesToSave) {
      const saved = await saveUpload(file, 'markets');
      const [row] = await db
        .insert(schema.marketImages)
        .values({
          marketId: id,
          url: saved.url,
          kind,
          sortOrder: nextOrder,
          altText,
        })
        .returning();
      created.push(row);
      nextOrder += 1;
    }
  } catch (err) {
    if (err instanceof UploadValidationError) {
      return jsonResponse({ error: 'upload_failed', message: err.message }, { status: err.status });
    }
    throw err;
  }

  return jsonResponse({ images: created }, { status: 201 });
};
