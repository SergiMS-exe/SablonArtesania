# Sablón Artesanía

Web escaparate y panel de administración de El Sablón. Una única aplicación Astro sirve las páginas, el admin y los endpoints del servidor; la base de datos es SQLite y no hay un backend FastAPI separado.

## Stack y arquitectura

- Astro 7 (`output: 'server'`, adapter Node standalone), Node.js 26 LTS, React 19 y Tailwind CSS 4.
- SQLite local persistente, accedido únicamente desde el servidor mediante Drizzle ORM y `@libsql/client`.
- Rutas Astro en `src/pages/api/` para las operaciones públicas y del admin.
- Imágenes en disco bajo `MEDIA_DIR`; se sirven desde `/media/*`.
- Sesión admin en cookie httpOnly firmada con HMAC-SHA256.

```text
Navegador → Astro (páginas / endpoints / autenticación) → Drizzle → SQLite
                                                   └────→ volumen de imágenes
```

El navegador nunca abre el archivo SQLite. La configuración está pensada para **una instancia** de la aplicación.

## Desarrollo

```sh
npm install
cp .env.example .env
# Define SESSION_PASSWORD y ADMIN_BOOTSTRAP_PASSWORD.
npm run db:migrate
npm run db:bootstrap
npm run db:seed
npm run dev
```

Astro corre en `http://localhost:4321`. El acceso al panel está en `/admin/login`. En producción, el entrypoint aplica las migraciones y hace el bootstrap automáticamente.

Variables importantes:

```ini
SQLITE_DB_PATH=./data/sablon.sqlite
SESSION_PASSWORD=... # secreto aleatorio de al menos 32 caracteres
ADMIN_BOOTSTRAP_EMAIL=admin@sablon.local
ADMIN_BOOTSTRAP_PASSWORD=...
TELEGRAM_BOT_TOKEN=  # opcional
TELEGRAM_CHAT_IDS=   # opcional, uno o varios chat_id separados por comas
```

## Docker

```sh
docker compose up -d --build
docker compose logs -f web
```

Compose inicia un único servicio `web` y monta los volúmenes `data` (SQLite) y `media` (imágenes). La app aplica migraciones, crea el primer admin si no existe y siembra categorías, productos e imágenes si el catálogo está vacío.

## Admin

- Productos: alta, edición, estados disponible/vendido/oculto, flag `active`, pertenencia a categoría e imágenes restaurables. Todos los productos son de El Sablón; no existe el concepto de artesanos colaboradores.
- Categorías: CRUD con flag `active`.
- Mercados: listado en `/admin/mercados`, alta en `/admin/mercados/nuevo` y edición en `/admin/mercados/[id]` mediante `src/components/admin/MarketForm.tsx`. Gestionan fechas (en formato español dd/mm/aaaa en el admin), ubicación, horario, enlace de Instagram, publicación, orden, recurrencia (`none`, `weekly`, `biweekly`, `monthly-day`, `monthly-nth-weekday`; en la base el valor por defecto es `none`, pero el formulario propone `monthly-nth-weekday`, «el tercer domingo de cada mes»), fecha límite opcional `recurrence_until`, cartel y fotos (`market_image`). La recurrencia habitual es mensual (`monthly-day` o `monthly-nth-weekday`); en mercados recurrentes `end_date` coincide con `start_date`. Los mercados de la web no están hardcodeados: el calendario de `/encuentranos`, la home, el footer y contacto hablan de «nuestros mercados» y leen de SQLite. Las ocurrencias se expanden en `src/lib/markets.ts` (`getUpcomingMarketOccurrences`, `getActiveRecurringMarkets`) con la lógica pura de `src/lib/market-dates.ts`, que también usa el formulario del panel para enseñar las próximas fechas de cada opción.
- Borrado lógico (`deleted_at`) para usuarios, categorías, productos, imágenes de producto, imágenes de mercado (`market_image`), consultas y métricas; se pueden restaurar desde el admin cuando hay interfaz. Los mercados se borran físicamente.
- Consultas: bandeja con estados. Se guardan sin relación/FK con productos ni columna `origin`; las consultas desde una pieza incluyen su nombre dentro del mensaje. Los avisos se envían por Telegram a todos los `TELEGRAM_CHAT_IDS` configurados (se mantiene `TELEGRAM_CHAT_ID` singular por compatibilidad).
- Métricas: páginas vistas agregadas por página y día, visibles en el dashboard. No se guardan IP, cookies ni identificadores personales; se excluyen admin, API, media y crawlers conocidos.

## Migraciones y scripts

| Comando | Acción |
|---|---|
| `npm run db:generate` | Genera una migración Drizzle desde el esquema SQLite |
| `npm run db:migrate` | Aplica las migraciones |
| `npm run db:seed` | Siembra categorías, productos e imágenes desde `src/data/products.json` (nunca mercados) |
| `npm run db:bootstrap` | Crea el primer admin desde `ADMIN_BOOTSTRAP_*` |
| `npm run build` | Construye la aplicación y el entrypoint de arranque |

Las tablas SQLite se llaman `user`, `category`, `product`, `product_image`, `inquiry`, `market`, `market_image` y `page_view`. Los identificadores de tablas, columnas e índices están centralizados en `src/lib/db/names.ts`; el esquema se define en `src/lib/db/schema.ts`. No existen tablas ni columnas de artesanos colaboradores.

## Endpoints principales

Públicos: `GET /api/public/products`, `GET /api/public/products/{slug}`, `GET /api/public/categories`, `GET /api/public/markets` (devuelve ocurrencias expandidas con sus imágenes), `POST /api/public/inquiries`.

Admin (requieren sesión): CRUD de `/api/admin/products`, `/categories`, `/markets`, `/inquiries`; estados y gestión de imágenes en `/api/admin/products/{id}/status`, `/api/admin/products/{id}/images` y `/api/admin/product-images/*`; imágenes de mercados en `POST /api/admin/markets/{id}/images` (FormData `images` y `kind`), `DELETE`/`PATCH /api/admin/market-images/{id}` y `PATCH /api/admin/market-images/{id}/reorder`; y subida de media en `/api/admin/media`.

## Copias de seguridad

La base de datos y las imágenes son datos independientes. Para una copia consistente de SQLite mientras la web sigue activa:

```sh
docker compose exec -T web node --input-type=module -e "import { createClient } from '@libsql/client'; const db = createClient({url:'file:/app/data/sablon.sqlite'}); const path='/app/data/backup-'+new Date().toISOString().replace(/[:.]/g,'-')+'.sqlite'; await db.execute(\"VACUUM INTO '\"+path.replaceAll(\"'\",\"''\")+\"'\"); db.close();"
```

Respalda además el volumen `media`. Mantén ambos fuera del servidor. No uses `docker compose down -v` para parar el servicio normal: ese comando borra los volúmenes.

## Nota de migración

La cadena de migraciones SQLite está en `drizzle/`: `0000` crea el esquema base y `0001_markets_recurrence_remove_artisans.sql` añade la recurrencia de mercados, crea `market_image` y elimina las artesanías colaboradoras (`artisan` y `products.artisan_id`). Los flags/timestamps de borrado lógico e `inquiry` sin relación con productos ni columna `origin` se mantienen. Las migraciones PostgreSQL archivadas de este repo se eliminaron. Si existe contenido real en una base PostgreSQL desplegada, debe exportarse/importarse manualmente; la aplicación no migra esa base.
