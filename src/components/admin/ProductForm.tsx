import { useState, useRef } from 'react';

interface Artisan {
  id: number;
  name: string;
}
interface Category {
  id: number;
  name: string;
}
interface ProductImage {
  id?: number;
  url: string;
  sortOrder: number;
  deleted?: boolean;
}
interface InitialProduct {
  id?: number;
  name: string;
  shortDescription: string;
  longDescription: string;
  priceCents: number | null;
  currency: string;
  status: 'disponible' | 'vendido' | 'oculto';
  active: boolean;
  deleted: boolean;
  artisanId: number;
  categoryId: number;
  sortOrder: number;
  images: ProductImage[];
}

interface Props {
  artisans: Artisan[];
  categories: Category[];
  initial?: InitialProduct;
}

const statusLabels: Record<string, string> = {
  disponible: 'Disponible',
  vendido: 'Vendido',
  oculto: 'Oculto',
};

export default function ProductForm({ artisans, categories, initial }: Props) {
  const [name, setName] = useState(initial?.name ?? '');
  const [shortDescription, setShortDescription] = useState(initial?.shortDescription ?? '');
  const [longDescription, setLongDescription] = useState(initial?.longDescription ?? '');
  const [priceEuros, setPriceEuros] = useState(
    initial?.priceCents != null ? (initial.priceCents / 100).toFixed(2) : '',
  );
  const [currency, setCurrency] = useState(initial?.currency ?? 'EUR');
  const [status, setStatus] = useState(initial?.status ?? 'disponible');
  const [active, setActive] = useState(initial?.active ?? true);
  const [artisanId, setArtisanId] = useState(initial?.artisanId ?? artisans[0]?.id ?? 0);
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? categories[0]?.id ?? 0);
  const [sortOrder, setSortOrder] = useState(initial?.sortOrder ?? 0);

  const [images, setImages] = useState<ProductImage[]>(initial?.images ?? []);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pendingUploads, setPendingUploads] = useState(0);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const isEdit = !!initial?.id;

  async function save() {
    setMessage(null);
    if (!name.trim() || !shortDescription.trim() || !artisanId || !categoryId) {
      setMessage({ kind: 'err', text: 'Rellena nombre, descripción corta, artesano y categoría.' });
      return;
    }
    setSaving(true);
    const payload = {
      name: name.trim(),
      shortDescription,
      longDescription,
      priceCents:
        priceEuros.trim() === '' ? null : Math.round(parseFloat(priceEuros.replace(',', '.')) * 100),
      currency,
      status,
      active,
      artisanId,
      categoryId,
      sortOrder,
    };
    try {
      const url = isEdit ? `/api/admin/products/${initial!.id}` : '/api/admin/products';
      const method = isEdit ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? `HTTP ${res.status}`);
      }
      const data = await res.json();
      if (!isEdit && data?.id) {
        window.location.href = `/admin/productos/${data.id}`;
      } else {
        setMessage({ kind: 'ok', text: 'Guardado.' });
      }
    } catch (err: unknown) {
      setMessage({ kind: 'err', text: err instanceof Error ? err.message : 'Error al guardar.' });
    } finally {
      setSaving(false);
    }
  }

  async function uploadImages(files: FileList | null) {
    if (!files || files.length === 0 || !initial?.id) return;
    setUploading(true);
    setPendingUploads(files.length);
    setMessage(null);
    try {
      const fd = new FormData();
      for (const f of Array.from(files)) fd.append('images', f);
      const res = await fetch(`/api/admin/products/${initial.id}/images`, {
        method: 'POST',
        body: fd,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message ?? err.error ?? `HTTP ${res.status}`);
      }
      const data = await res.json();
      const created: ProductImage[] = data.images;
      setImages((prev) => [...prev, ...created]);
      setMessage({ kind: 'ok', text: `${created.length} imagen(es) subida(s).` });
      if (fileInput.current) fileInput.current.value = '';
    } catch (err: unknown) {
      setMessage({ kind: 'err', text: err instanceof Error ? err.message : 'Error al subir.' });
    } finally {
      setPendingUploads(0);
      setUploading(false);
    }
  }

  async function deleteImage(img: ProductImage) {
    if (!img.id) return;
    if (!confirm('¿Eliminar esta imagen?')) return;
    const res = await fetch(`/api/admin/product-images/${img.id}`, { method: 'DELETE' });
    if (res.ok) {
      setImages((prev) => prev.map((image) => image.id === img.id ? { ...image, deleted: true } : image));
    } else {
      alert('No se pudo eliminar');
    }
  }

  async function restoreImage(img: ProductImage) {
    if (!img.id) return;
    const res = await fetch(`/api/admin/product-images/${img.id}`, { method: 'PATCH' });
    if (res.ok) {
      setImages((prev) => prev.map((image) => image.id === img.id ? { ...image, deleted: false } : image));
    } else {
      alert('No se pudo restaurar la imagen');
    }
  }

  async function moveImage(idx: number, dir: -1 | 1) {
    const newImages = [...images];
    const target = idx + dir;
    if (target < 0 || target >= newImages.length) return;
    if (newImages[idx].deleted || newImages[target].deleted) return;
    [newImages[idx], newImages[target]] = [newImages[target], newImages[idx]];
    setImages(newImages);
    if (isEdit && newImages[idx].id && newImages[target].id) {
      await fetch(`/api/admin/product-images/${newImages[idx].id}/reorder`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sortOrder: target }),
      });
      await fetch(`/api/admin/product-images/${newImages[target].id}/reorder`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sortOrder: idx }),
      });
    }
  }

  async function markSold() {
    if (!initial?.id) return;
    if (!confirm('¿Marcar esta pieza como vendida? Dejará de verse en el escaparate.')) return;
    const res = await fetch(`/api/admin/products/${initial.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'vendido' }),
    });
    if (res.ok) setStatus('vendido');
  }

  async function deleteProduct() {
    if (!initial?.id) return;
    if (!confirm('¿Eliminar esta pieza del escaparate? Se podrá restaurar después.')) return;
    const res = await fetch(`/api/admin/products/${initial.id}`, { method: 'DELETE' });
    if (res.ok) window.location.href = '/admin/productos';
  }

  async function restoreProduct() {
    if (!initial?.id) return;
    const res = await fetch(`/api/admin/products/${initial.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deletedAt: null, active: true }),
    });
    if (res.ok) window.location.reload();
    else setMessage({ kind: 'err', text: 'No se pudo restaurar la pieza.' });
  }

  return (
    <div className="space-y-6">
      {message && (
        <div
          role={message.kind === 'ok' ? 'status' : 'alert'}
          aria-live="polite"
          className={`alert ${message.kind === 'ok' ? 'alert-success' : 'alert-danger'}`}
        >
          {message.text}
        </div>
      )}

      <section className="card space-y-5 p-6">
        <div>
          <label htmlFor="product-name" className="field-label">Nombre</label>
          <input
            id="product-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="field"
            required
          />
        </div>
        <div>
          <label htmlFor="product-short" className="field-label">Descripción corta</label>
          <input
            id="product-short"
            value={shortDescription}
            onChange={(e) => setShortDescription(e.target.value)}
            className="field"
          />
        </div>
        <div>
          <label htmlFor="product-long" className="field-label">Descripción larga</label>
          <textarea
            id="product-long"
            value={longDescription}
            onChange={(e) => setLongDescription(e.target.value)}
            rows={5}
            className="field resize-y"
          />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="product-artisan" className="field-label">Artesano</label>
            <select
              id="product-artisan"
              value={artisanId}
              onChange={(e) => setArtisanId(Number(e.target.value))}
              className="field"
            >
              {artisans.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="product-category" className="field-label">Categoría</label>
            <select
              id="product-category"
              value={categoryId}
              onChange={(e) => setCategoryId(Number(e.target.value))}
              className="field"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="product-price" className="field-label">Precio orientativo (€)</label>
            <input
              id="product-price"
              type="number"
              step="0.01"
              min="0"
              value={priceEuros}
              onChange={(e) => setPriceEuros(e.target.value)}
              placeholder="Sin precio"
              className="field"
            />
          </div>
          <div>
            <label htmlFor="product-currency" className="field-label">Moneda</label>
            <select
              id="product-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="field"
            >
              <option value="EUR">EUR</option>
              <option value="USD">USD</option>
              <option value="GBP">GBP</option>
            </select>
          </div>
          <div>
            <label htmlFor="product-order" className="field-label">Orden</label>
            <input
              id="product-order"
              type="number"
              value={sortOrder}
              onChange={(e) => setSortOrder(Number(e.target.value))}
              className="field"
            />
          </div>
        </div>

        <fieldset>
          <legend className="field-label">Estado</legend>
          <div className="flex flex-wrap gap-2">
            {(['disponible', 'vendido', 'oculto'] as const).map((s) => (
              <button
                type="button"
                key={s}
                onClick={() => setStatus(s)}
                aria-pressed={status === s}
                className={`btn btn-sm ${status === s ? 'btn-primary' : 'btn-neutral'}`}
              >
                {statusLabels[s]}
              </button>
            ))}
          </div>
        </fieldset>

        <label htmlFor="product-active" className="flex items-center gap-2 text-sm font-semibold text-walnut-deep">
          <input
            id="product-active"
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="h-4 w-4 accent-leather"
          />
          Activa en el escaparate
        </label>

        <div className="flex flex-wrap gap-3 border-t border-line/70 pt-4">
          <button
            type="button"
            onClick={save}
            disabled={saving}
            aria-busy={saving}
            className="btn btn-primary"
          >
            {saving && <span className="btn-spinner" aria-hidden="true" />}
            {saving ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Crear pieza'}
          </button>
          <a href="/admin/productos" className="btn btn-secondary">
            Volver
          </a>
          {isEdit && !initial?.deleted && (
            <button type="button" onClick={markSold} className="btn btn-danger-soft">
              Marcar vendido
            </button>
          )}
          {isEdit && !initial?.deleted && (
            <button type="button" onClick={deleteProduct} className="btn btn-danger">
              Eliminar pieza
            </button>
          )}
          {isEdit && initial?.deleted && (
            <button type="button" onClick={restoreProduct} className="btn btn-success">
              Restaurar pieza
            </button>
          )}
        </div>
      </section>

      {isEdit && (
        <section className="card p-6">
          <h2 className="mb-2 font-title text-xl font-medium text-walnut-deep">Imágenes</h2>
          <p className="mb-4 text-xs text-ink-subtle">
            Formatos: JPG, PNG, WEBP, GIF, AVIF. Máx 5 MB por imagen.
          </p>

          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => uploadImages(e.target.files)}
            disabled={uploading}
            aria-label="Subir imágenes"
            className="mb-4 block w-full rounded-xl border border-dashed border-line-strong bg-surface-low p-3 text-sm text-ink-muted file:mr-4 file:rounded-full file:border-0 file:bg-leather file:px-4 file:py-2 file:text-sm file:font-semibold file:text-cream hover:file:bg-walnut-deep"
          />
          {uploading && (
            <p className="mb-3 text-xs text-ink-muted" role="status" aria-live="polite">
              Subiendo {pendingUploads} imagen{pendingUploads === 1 ? '' : 'es'}…
            </p>
          )}

          {images.length === 0 && pendingUploads === 0 ? (
            <p className="text-sm text-ink-muted">Aún no hay imágenes.</p>
          ) : (
            <div
              className="grid grid-cols-2 gap-3 md:grid-cols-4"
              aria-busy={uploading}
            >
              {images.map((img, idx) => (
                <div key={img.id ?? img.url} className={`group relative ${img.deleted ? 'opacity-60' : ''}`}>
                  <span className="skeleton-media block aspect-square w-full rounded-xl border border-line">
                    <span className="skeleton skeleton-media__placeholder" aria-hidden="true" />
                    <img
                      src={img.url}
                      alt=""
                      className="skeleton-media__img rounded-xl"
                      onLoad={(e) => e.currentTarget.parentElement?.classList.add('is-loaded')}
                      onError={(e) => e.currentTarget.parentElement?.classList.add('is-loaded')}
                    />
                  </span>
                  <div className="absolute inset-0 flex items-center justify-center gap-2 rounded-xl bg-walnut-deep/65 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                    {!img.deleted && (
                      <button
                        type="button"
                        onClick={() => moveImage(idx, -1)}
                        disabled={idx === 0}
                        aria-label="Mover imagen a la izquierda"
                        className="rounded-full bg-cream px-2.5 py-1 text-xs font-semibold text-walnut-deep disabled:opacity-40"
                      >
                        ←
                      </button>
                    )}
                    {img.deleted ? (
                      <button
                        type="button"
                        onClick={() => restoreImage(img)}
                        className="rounded-full bg-success-text px-2.5 py-1 text-xs font-semibold text-cream"
                      >
                        Restaurar
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => deleteImage(img)}
                        className="rounded-full bg-danger-solid px-2.5 py-1 text-xs font-semibold text-cream"
                      >
                        Eliminar
                      </button>
                    )}
                    {!img.deleted && (
                      <button
                        type="button"
                        onClick={() => moveImage(idx, 1)}
                        disabled={idx === images.length - 1}
                        aria-label="Mover imagen a la derecha"
                        className="rounded-full bg-cream px-2.5 py-1 text-xs font-semibold text-walnut-deep disabled:opacity-40"
                      >
                        →
                      </button>
                    )}
                  </div>
                  {img.deleted && (
                    <span className="absolute left-2 top-2 rounded-full bg-danger-solid px-2 py-0.5 text-[10px] font-semibold text-cream">
                      Eliminada
                    </span>
                  )}
                  {idx === 0 && !img.deleted && (
                    <span className="absolute left-2 top-2 rounded-full bg-leather px-2 py-0.5 text-[10px] font-semibold text-cream">
                      Principal
                    </span>
                  )}
                </div>
              ))}
              {Array.from({ length: pendingUploads }, (_, i) => (
                <div key={`pending-upload-${i}`} className="relative" aria-hidden="true">
                  <div className="skeleton aspect-square w-full rounded-xl" />
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
