import type { APIRoute } from "astro";

const publicPages = [
	{ path: "/", priority: "1.0" },
	{ path: "/productos", priority: "0.9" },
	{ path: "/talleres", priority: "0.8" },
	{ path: "/artesanos", priority: "0.7" },
	{ path: "/encuentranos", priority: "0.7" },
	{ path: "/contacto", priority: "0.6" },
];

export const GET: APIRoute = ({ site }) => {
	const base = site ?? new URL("https://elsablonartesania.com");
	const urls = publicPages
		.map(({ path, priority }) => {
			const loc = new URL(path, base).toString();
			return `\t<url><loc>${loc}</loc><priority>${priority}</priority></url>`;
		})
		.join("\n");

	const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`;

	return new Response(body, {
		headers: {
			"Content-Type": "application/xml; charset=utf-8",
			"Cache-Control": "public, max-age=3600",
		},
	});
};
