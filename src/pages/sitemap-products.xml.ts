import type { APIRoute } from "astro";
import { and, asc, eq, isNull, ne } from "drizzle-orm";
import { db, schema } from "../lib/db/client.ts";

const escapeXml = (value: string) =>
	value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");

export const GET: APIRoute = async ({ site }) => {
	const base = site ?? new URL("https://elsablonartesania.com");

	const rows = await db
		.select({
			id: schema.products.id,
			slug: schema.products.slug,
			updatedAt: schema.products.updatedAt,
		})
		.from(schema.products)
		.innerJoin(schema.artisans, eq(schema.products.artisanId, schema.artisans.id))
		.innerJoin(schema.categories, eq(schema.products.categoryId, schema.categories.id))
		.where(
			and(
				eq(schema.products.active, true),
				isNull(schema.products.deletedAt),
				ne(schema.products.status, "oculto"),
				eq(schema.categories.active, true),
				isNull(schema.categories.deletedAt),
				eq(schema.artisans.active, true),
				isNull(schema.artisans.deletedAt),
			),
		)
		.orderBy(asc(schema.products.sortOrder), asc(schema.products.id));

	const images = await db
		.select({
			productId: schema.productImages.productId,
			url: schema.productImages.url,
		})
		.from(schema.productImages)
		.where(isNull(schema.productImages.deletedAt))
		.orderBy(asc(schema.productImages.productId), asc(schema.productImages.sortOrder));

	const coverByProduct = new Map<number, string>();
	for (const image of images) {
		if (!coverByProduct.has(image.productId)) coverByProduct.set(image.productId, image.url);
	}

	const urls = rows
		.map((product) => {
			const loc = new URL(`/productos/${product.slug}`, base).toString();
			const lastmod = product.updatedAt?.toISOString().slice(0, 10);
			const cover = coverByProduct.get(product.id);
			const imageTag = cover
				? `\n\t\t<image:image><image:loc>${escapeXml(new URL(cover, base).toString())}</image:loc></image:image>`
				: "";
			const lastmodTag = lastmod ? `<lastmod>${lastmod}</lastmod>` : "";
			return `\t<url><loc>${escapeXml(loc)}</loc>${lastmodTag}${imageTag}</url>`;
		})
		.join("\n");

	const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls}
</urlset>`;

	return new Response(body, {
		headers: {
			"Content-Type": "application/xml; charset=utf-8",
			"Cache-Control": "public, max-age=3600",
		},
	});
};
