import 'dotenv/config';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { db, sqlite } from '../src/lib/db/client.ts';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  categories,
  products,
  productImages,
} from '../src/lib/db/schema.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');

interface JsonProduct {
  id: number;
  category: string;
  categoryLabel: string;
  title: string;
  description: string;
  longDescription: string;
  images: string[];
}

async function main() {
  console.log('→ Running migrations…');
  await migrate(db, { migrationsFolder: resolve(root, 'drizzle') });

  console.log('→ Reading seed sources…');
  const productsJson = JSON.parse(
    await readFile(resolve(root, 'src/data/products.json'), 'utf8'),
  ) as JsonProduct[];

  // Idempotent: solo sembramos si no hay productos.
  const existing = await db.select().from(products).limit(1);
  if (existing.length > 0) {
    console.log('✓ Products already exist, skipping seed.');
    sqlite.close();
    return;
  }

  console.log('→ Inserting categories…');
  const categorySlugs = new Set(productsJson.map((p) => p.category));
  const categoryLabels: Record<string, string> = {};
  for (const p of productsJson) {
    if (!categoryLabels[p.category]) categoryLabels[p.category] = p.categoryLabel;
  }
  for (const slug of categorySlugs) {
    await db
      .insert(categories)
      .values({
        slug,
        name: categoryLabels[slug] ?? slug,
        sortOrder: 0,
      })
      .onConflictDoNothing({ target: categories.slug });
  }
  const allCategories = await db.select().from(categories);

  console.log('→ Inserting products + images…');
  for (const p of productsJson) {
    const category = allCategories.find((c) => c.slug === p.category);
    if (!category) {
      console.warn(`  ! skipping product ${p.id} (${p.title}): no category`);
      continue;
    }
    const slug = p.title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const [inserted] = await db
      .insert(products)
      .values({
        slug,
        categoryId: category.id,
        name: p.title,
        shortDescription: p.description,
        longDescription: p.longDescription,
        priceCents: null,
        currency: 'EUR',
        status: 'disponible',
        sortOrder: p.id,
      })
      .onConflictDoNothing({ target: products.slug })
      .returning();
    if (!inserted) continue;

    if (p.images?.length) {
      await db.insert(productImages).values(
        p.images.map((url, i) => ({
          productId: inserted.id,
          url,
          sortOrder: i,
        })),
      );
    }
  }

  console.log('✓ Seed done.');
  sqlite.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
