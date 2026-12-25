import 'dotenv/config';
import { migrate } from 'drizzle-orm/libsql/migrator';
import bcrypt from 'bcryptjs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { db, sqlite } from '../src/lib/db/client.ts';
import {
  categories,
  products,
  productImages,
  users,
} from '../src/lib/db/schema.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');

async function runMigrations(db) {
  await migrate(db, { migrationsFolder: resolve(root, 'drizzle') });
  console.log('[entrypoint] Migrations applied.');
}

async function bootstrapAdmin(db) {
  const email = process.env.ADMIN_BOOTSTRAP_EMAIL;
  const password = process.env.ADMIN_BOOTSTRAP_PASSWORD;
  if (!email || !password) {
    console.log('[entrypoint] No ADMIN_BOOTSTRAP_* set, skipping admin bootstrap.');
    return;
  }
  const existing = await db.select().from(users).limit(1);
  if (existing.length > 0) {
    console.log('[entrypoint] Users already exist, skipping bootstrap.');
    return;
  }
  const hash = await bcrypt.hash(password, 12);
  await db.insert(users).values({ email: email.toLowerCase(), passwordHash: hash, role: 'admin' });
  console.log(`[entrypoint] Bootstrap admin created: ${email}`);
}

async function seedIfEmpty(db) {
  const existing = await db.select({ id: products.id }).from(products).limit(1);
  if (existing.length > 0) {
    console.log('[entrypoint] Products already exist, skipping seed.');
    return;
  }
  const productsJson = JSON.parse(
    await readFile(resolve(root, 'src/data/products.json'), 'utf8'),
  );

  const categorySlugs = new Set(productsJson.map((p) => p.category));
  const categoryLabels: Record<string, string> = {};
  for (const p of productsJson) {
    if (!categoryLabels[p.category]) categoryLabels[p.category] = p.categoryLabel;
  }
  for (const slug of categorySlugs) {
    await db
      .insert(categories)
      .values({ slug, name: categoryLabels[slug] ?? slug, sortOrder: 0 })
      .onConflictDoNothing({ target: categories.slug });
  }
  const allCategories = await db.select().from(categories);

  for (const p of productsJson) {
    const category = allCategories.find((c) => c.slug === p.category);
    if (!category) continue;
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
  console.log('[entrypoint] Seed completed.');
}

async function main() {
  await runMigrations(db);
  await bootstrapAdmin(db);
  await seedIfEmpty(db);

  sqlite.close();
  console.log('[entrypoint] Setup OK. Starting server…');
}

main().catch((err) => {
  console.error('[entrypoint] Failed:', err);
  process.exit(1);
});
