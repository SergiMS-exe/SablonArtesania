import type { APIRoute } from "astro";

export const GET: APIRoute = ({ site }) => {
	const base = site ?? new URL("https://elsablonartesania.com");
	const body = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
	<sitemap><loc>${new URL("/sitemap-pages.xml", base)}</loc></sitemap>
	<sitemap><loc>${new URL("/sitemap-products.xml", base)}</loc></sitemap>
</sitemapindex>`;

	return new Response(body, {
		headers: {
			"Content-Type": "application/xml; charset=utf-8",
			"Cache-Control": "public, max-age=3600",
		},
	});
};
