# Architecture — Sablón Artesanía

## Runtime

```text
Navegador
  │ peticiones HTML y HTTP del mismo origen
  ▼
Astro SSR / Node.js 26 (aplicación única)
  ├── páginas públicas y páginas de admin
  ├── manejadores de rutas /api/public/* y /api/admin/*
  ├── middleware: migraciones, comprobación de sesión, métricas agregadas
  ├── Drizzle ORM + @libsql/client
  │       └── archivo SQLite: SQLITE_DB_PATH
  ├── /media/* servido desde MEDIA_DIR
  └── Telegram Bot API (notificaciones opcionales de consultas)
```

La conexión a la base de datos y los secretos son solo del servidor. Las rutas de la API de admin están protegidas por el middleware de Astro y una cookie de sesión httpOnly firmada. Las páginas públicas y los manejadores públicos solo leen registros publicados.

## Deployment and persistence

- La configuración de despliegue está en este repo: `Dockerfile` y `docker-compose.yml`.
- Un único contenedor `web`; no hay contenedor de API ni de base de datos aparte.
- Docker monta `data` en `/app/data` para SQLite y `media` en `/app/media` para subidas.
- Ejecuta una sola instancia de la aplicación. SQLite no está configurado para réplicas horizontales.
- Respalda el archivo SQLite y el volumen `media` por separado. Usa `VACUUM INTO` para una copia consistente de SQLite en caliente.
- El antiguo trabajo de `sablon-api` / PostgreSQL no forma parte del despliegue activo. No hay importación automática de PostgreSQL a SQLite.

## Database model

```text
product N ── 1 category
   │
   └── 1 ── N product_image

market 1 ── N market_image

user       cuentas de admin
inquiry    consulta independiente (sin FK a producto)
page_view  contadores diarios agregados por página/ruta
```

Las tablas y columnas físicas se definen en `src/lib/db/names.ts` y `src/lib/db/schema.ts`. No existe la tabla `artisan` ni `product.artisan_id`: todos los productos son de El Sablón y no hay artesanos colaboradores.

| Tabla | Propósito y campos clave |
|---|---|
| `user` | Credenciales y rol de admin; borrado lógico con `deleted_at`. |
| `category` | Slug, nombre, `active`, orden; borrado lógico. |
| `product` | `category_id`, descripciones, precio, estado, `active`, orden; borrado lógico. |
| `product_image` | URL de imagen de producto, orden y texto alternativo; borrado lógico. Los archivos se conservan para restaurar. |
| `inquiry` | Nombre, email, teléfono, mensaje, tipo, estado, fecha de creación; borrado lógico. Sin ID de producto ni `origin`. |
| `market` | Ubicación, fechas `start_date`/`end_date`, horario, URL opcional de Instagram, `recurrence` (`none`, `weekly`, `biweekly`, `monthly-day`, `monthly-nth-weekday`; por defecto `none`), `recurrence_until` opcional, `active`, orden, `created_at` y `updated_at`. Índice único por `start_date`/`end_date`/`location`. Borrado físico; sin `deleted_at`. |
| `market_image` | `market_id`, URL, `kind` (`poster` o `photo`), orden, texto alternativo y `deleted_at` para borrado lógico. |
| `page_view` | Día + ruta únicos y contador agregado; borrado lógico. No guarda IP, cookies, user-agent ni referrer. |

Estados de producto: `disponible`, `vendido`, `oculto`. Tipo de consulta: `contact`, `product`; estado de consulta: `new`, `read`, `archived`.

Los productos públicos deben estar activos, sin borrado lógico, en estado `disponible` y asociados a una categoría activa y no borrada. Desactivar o borrar lógicamente una categoría oculta sus productos sin eliminarlos.

## Market recurrence

- La recurrencia habitual es mensual (`monthly-day` o `monthly-nth-weekday`); el valor por defecto es `none`.
- En mercados recurrentes, `end_date` coincide con `start_date`; `recurrence_until` limita opcionalmente las repeticiones.
- `src/lib/markets.ts` expande las ocurrencias (`getUpcomingMarketOccurrences`) y devuelve los mercados recurrentes activos (`getActiveRecurringMarkets`). La expansión de fechas es pura y vive en `src/lib/market-dates.ts`, que también importa `MarketForm.tsx` en el navegador: no dupliques esa lógica. `src/lib/market-recurrence.ts` define los valores, las etiquetas y la frase de cada regla (`describeRecurrenceRule`).
- Los mercados no se hardcodean en la web: calendario, home, footer y contacto leen de SQLite y hablan de «nuestros mercados».

## Migration strategy

Hay una cadena incremental en `drizzle/`: `0000` crea el esquema base singular y `0001_markets_recurrence_remove_artisans.sql` añade la recurrencia de mercados, crea `market_image` y elimina `artisan` y `products.artisan_id`. La base local ya está migrada. **No recrees la base ni cambies a la ligera la línea base o su timestamp**: el archivo SQLite existente contiene historial de migraciones y puede contener datos de usuario. Pregunta antes de cambiar la estrategia de migraciones.

Para cambios de esquema, actualiza `src/lib/db/schema.ts` y `src/lib/db/names.ts`, ejecuta `npm run db:generate` y revisa el SQL generado. Verifica que `inquiry` siga sin campos de producto/`origin`, que el borrado de mercados siga siendo físico y que ninguna migración elimine datos de usuario inesperadamente.

## Seed and media

- `src/data/products.json` solo contiene categorías, productos e imágenes (sin claves `artisan`/`artisanName`).
- `scripts/seed.ts` y `scripts/entrypoint.ts` siembran categorías, productos e imágenes cuando el catálogo está vacío; nunca siembran mercados.
- `collaborators.json` fue eliminado.
- Las imágenes subidas se guardan bajo `MEDIA_DIR` y se sirven en `/media/*`.

## HTTP surfaces

### Public

- `GET /api/public/products` y `GET /api/public/products/{slug}`
- `GET /api/public/categories`
- `GET /api/public/markets`: devuelve las ocurrencias próximas expandidas con sus imágenes públicas (`url`, `kind`, `altText`)
- `POST /api/public/inquiries`

### Admin (signed session required)

- Auth: `/api/auth/login`, `/api/auth/logout`, `/api/auth/me`
- CRUD: `/api/admin/products`, `/categories`, `/markets`, `/inquiries`
- Estado de producto: `/api/admin/products/{id}/status`
- Imágenes de producto: `/api/admin/products/{id}/images`, `/api/admin/product-images/{id}` y `/reorder`
- Imágenes de mercado: `POST /api/admin/markets/{id}/images` (FormData `images` y `kind`), `DELETE`/`PATCH /api/admin/market-images/{id}` y `PATCH /api/admin/market-images/{id}/reorder`
- Media general: `/api/admin/media`
- Los mercados son el único recurso cuyo DELETE de admin elimina físicamente la fila (las imágenes asociadas se eliminan en cascada). El resto de borrados fijan `deleted_at` y exponen acciones de restauración; las imágenes de mercado también usan `deleted_at`.

## Admin de mercados y consultas

- `/admin/mercados` lista los mercados; `/admin/mercados/nuevo` y `/admin/mercados/[id]` usan `src/components/admin/MarketForm.tsx` para editar datos, recurrencia, cartel y fotos. Las fechas del admin se manejan en formato español dd/mm/aaaa.
- `/encuentranos` consulta los mercados en SQLite en tiempo de ejecución; nunca cargar mercados desde JSON.
- `ProductInquiryForm` envía tipo `product` e incluye el nombre de la pieza en el texto del mensaje. No se crea relación en base de datos con el producto.
- `/contacto` envía tipo `contact`.
- Ambos formularios guardan en `inquiry`; las notificaciones de Telegram usan `TELEGRAM_BOT_TOKEN` y uno o varios `TELEGRAM_CHAT_IDS` (se mantiene `TELEGRAM_CHAT_ID` por compatibilidad).
