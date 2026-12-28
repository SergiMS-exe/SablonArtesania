# Contexto de proyecto — Sablón Artesanía

## Propósito

Web escaparate de artesanía asturiana con panel de administración. Los admins mantienen productos, categorías, mercados del calendario y consultas. Los visitantes pueden explorar piezas únicas y enviar una consulta; no hay carrito ni pago online. Todos los productos son de El Sablón: no existen artesanos colaboradores.

## Stack

- Astro 7 SSR sobre Node.js 26 LTS, React 19 y Tailwind CSS 4.
- SQLite mediante Drizzle ORM y `@libsql/client`.
- Telegram Bot API para notificaciones opcionales de consultas.
- Almacenamiento local/de contenedor de media en un volumen persistente.

La app es un monolito full-stack. **No añadas un servicio FastAPI aparte, PostgreSQL ni dependencia de `sablon-deploy`** sin plantear antes el cambio de arquitectura.

## Reglas importantes

- El código del navegador nunca debe conectarse a SQLite. El acceso a la base de datos va en código de servidor de Astro (`src/pages/*.astro`, `src/pages/api/*`, middleware y librerías de servidor).
- Los identificadores de tablas, columnas e índices están centralizados en `src/lib/db/names.ts`; las definiciones del esquema están en `src/lib/db/schema.ts`.
- Los nombres físicos de las tablas SQLite son singulares: `user`, `category`, `product`, `product_image`, `inquiry`, `market`, `market_image`, `page_view`. No existe `artisan` ni `products.artisan_id`.
- `category` y `product` tienen flag `active`. Los productos también tienen el estado independiente `disponible | vendido | oculto` y pertenecen a una categoría.
- El borrado lógico usa `deleted_at` nullable en todo excepto `market` (y `market_image` sí lo usa). El `DELETE` de mercado es intencionadamente físico. Mantén el comportamiento de restauración en el admin para los registros con borrado lógico.
- `inquiry` **no tiene clave foránea a producto ni columna `origin`**. `type` es `contact | product`; en las consultas por una pieza, su nombre va como texto en el mensaje.
- El calendario de mercados lee de SQLite. `src/data/markets.json` no es fuente en tiempo de ejecución y no debe usarse para sembrar mercados.
- `market` tiene `recurrence` (`none`, `weekly`, `biweekly`, `monthly-day`, `monthly-nth-weekday`; por defecto `none`) y `recurrence_until` opcional. En recurrentes, `end_date` = `start_date`; las ocurrencias se expanden en `src/lib/markets.ts` con la lógica sin base de datos de `src/lib/market-dates.ts` (compartida con el formulario del panel). La recurrencia habitual es mensual. Los mercados no se hardcodean en la web: la web lee de la base de datos.
- El admin de mercados está en `/admin/mercados` (listado), `/admin/mercados/nuevo` y `/admin/mercados/[id]` con `src/components/admin/MarketForm.tsx`; las fechas se muestran en dd/mm/aaaa. Las imágenes de mercado (`market_image`, `kind` `poster`/`photo`) se gestionan con `/api/admin/markets/{id}/images`, `/api/admin/market-images/{id}` y `/api/admin/market-images/{id}/reorder`.
- La semilla sale de `src/data/products.json` (sin claves de artesano) y solo crea categorías, productos e imágenes; `collaborators.json` ya no existe.
- La cadena de migraciones SQLite está en `drizzle/`: `0000` es la línea base y `0001_markets_recurrence_remove_artisans.sql` añade la recurrencia, `market_image` y elimina los artesanos. Pregunta antes de cambiar la línea base o la estrategia de migraciones.
- No subas `.env`, archivos SQLite, subidas ni secretos. Las copias de seguridad de base de datos y media son independientes.

## Comandos útiles

```sh
npm install
npm run db:migrate
npm run db:bootstrap
npm run db:seed
npm run dev
npm run build
```

`npm run db:bootstrap` necesita `ADMIN_BOOTSTRAP_EMAIL` y `ADMIN_BOOTSTRAP_PASSWORD`. El middleware de desarrollo también aplica migraciones en la primera petición. El arranque de producción aplica migraciones, crea el admin inicial y siembra el catálogo inicial.

## Entorno

Variables clave: `SQLITE_DB_PATH`, `SESSION_PASSWORD`, `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_IDS` (separados por comas; `TELEGRAM_CHAT_ID` se admite por compatibilidad) y `MEDIA_DIR`.

Consulta `README.md` para la configuración actual, endpoints, copias de seguridad e instrucciones operativas. Consulta `PLAN_ADMIN_ESCAPARATE.md` para el modelo de productos/datos y los flujos del admin.
