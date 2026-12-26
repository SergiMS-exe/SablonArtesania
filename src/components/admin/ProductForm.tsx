import { useEffect, useRef, useState } from 'react';

interface Category {
  id: number;
  name: string;
}
interface ProductImage {
  id: number;
  url: string;
  sortOrder: number;
  deleted?: boolean;
}
interface PendingFile {
  file: File;
  previewUrl: string;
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
  categoryId: number;
  sortOrder: number;
  images: ProductImage[];
}

interface Props {
  categories: Category[];
  initial?: InitialProduct;
}

const statusLabels: Record<string, string> = {
  disponible: 'Disponible',
  vendido: 'Vendido',
  oculto: 'Oculto',
};

export default function ProductForm({ categories, initial }: Props) {
  const [name, setName] = useState(initial?.name ?? '');
  const [shortDescription, setShortDescription] = useState(initial?.shortDescription ?? '');
  const [longDescription, setLongDescription] = useState(initial?.longDescription ?? '');
  const [priceEuros, setPriceEuros] = useState(
    initial?.priceCents != null ? (initial.priceCents / 100).toFixed(2) : '',
  );
  const [currency, setCurrency] = useState(initial?.currency ?? 'EUR');
  const [status, setStatus] = useState(initial?.status ?? 'disponible');
  const [active, setActive] = useState(initial?.active ?? true);
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? categories[0]?.id ?? 0);
  const [sortOrder, setSortOrder] = useState(initial?.sortOrder ?? 0);

  const [images, setImages] = useState<ProductImage[]>(initial?.images ?? []);
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pendingUploads, setPendingUploads] = useState(0);
  const [imageActionKey, setImageActionKey] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const pendingFileInput = useRef<HTMLInputElement>(null);
  const pendingFilesRef = useRef<PendingFile[]>([]);

  const isEdit = !!initial?.id;
  const productLabel = name.trim() || 'la pieza';

  useEffect(() => {
    pendingFilesRef.current = pendingFiles;
  }, [pendingFiles]);

  useEffect(() => {
    return () => {
      for (const pending of pendingFilesRef.current) {
        URL.revokeObjectURL(pending.previewUrl);
      }
    };
  }, []);

  async function uploadFiles(productId: number, files: File[]): Promise<ProductImage[]> {
    const fd = new FormData();
    for (const file of files) fd.append('images', file);
    const res = await fetch(`/api/admin/products/${productId}/images`, {
      method: 'POST',
      body: fd,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message ?? err.error ?? `HTTP ${res.status}`);
    }
    const data = await res.json();
    return Array.isArray(data.images) ? (data.images as ProductImage[]) : [];
  }

  async function save() {
    setMessage(null);
    if (!name.trim() || !shortDescription.trim() || !categoryId) {
      setMessage({ kind: 'err', text: 'Rellena nombre, descripción corta y categoría.' });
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
      categoryId,
      sortOrder,
    };
    let navigating = false;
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

      if (!isEdit) {
        const newId = data?.id;
        if (typeof newId !== 'number') {
          throw new Error('La pieza se creó pero no se recibió su identificador.');
        }
        if (pendingFiles.length > 0) {
          setSaving(false);
          setUploading(true);
          try {
            await uploadFiles(newId, pendingFiles.map((pending) => pending.file));
          } catch {
            navigating = true;
            window.location.href = `/admin/productos/${newId}?upload_error=1`;
            return;
          }
          navigating = true;
          window.location.href = `/admin/productos/${newId}`;
          return;
        }
        navigating = true;
        window.location.href = `/admin/productos/${newId}`;
        return;
      }

      setMessage({ kind: 'ok', text: 'Guardado.' });
    } catch (err: unknown) {
      setMessage({ kind: 'err', text: err instanceof Error ? err.message : 'Error al guardar.' });
    } finally {
      if (!navigating) {
        setSaving(false);
        setUploading(false);
      }
    }
  }

  async function uploadImages(files: FileList | null) {
    if (!files || files.length === 0 || !initial?.id) return;
    const selected = Array.from(files);
    setUploading(true);
    setPendingUploads(selected.length);
    setMessage(null);
    try {
      const created = await uploadFiles(initial.id, selected);
      setImages((prev) => [...prev, ...created]);
      setMessage({
        kind: 'ok',
        text: created.length === 1 ? 'Imagen subida.' : `${created.length} imágenes subidas.`,
      });
    } catch (err: unknown) {
      setMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'No se pudieron subir las imágenes.',
      });
    } finally {
      if (fileInput.current) fileInput.current.value = '';
      setPendingUploads(0);
      setUploading(false);
    }
  }

  function addPendingFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const next = Array.from(files).map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setPendingFiles((prev) => [...prev, ...next]);
    if (pendingFileInput.current) pendingFileInput.current.value = '';
  }

  function removePendingFile(index: number) {
    const target = pendingFiles[index];
    if (target) URL.revokeObjectURL(target.previewUrl);
    setPendingFiles((prev) => prev.filter((_, i) => i !== index));
  }

  async function deleteImage(img: ProductImage) {
    if (!img.id) return;
    if (!confirm('¿Eliminar esta imagen?')) return;
    setMessage(null);
    setImageActionKey(`delete-${img.id}`);
    try {
      const res = await fetch(`/api/admin/product-images/${img.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      setImages((prev) =>
        prev.map((image) => (image.id === img.id ? { ...image, deleted: true } : image)),
      );
      setMessage({ kind: 'ok', text: 'Imagen eliminada. Puedes restaurarla si lo necesitas.' });
    } catch {
      setMessage({ kind: 'err', text: 'No se pudo eliminar la imagen. Inténtalo de nuevo.' });
    } finally {
      setImageActionKey(null);
    }
  }

  async function restoreImage(img: ProductImage) {
    if (!img.id) return;
    setMessage(null);
    setImageActionKey(`restore-${img.id}`);
    try {
      const res = await fetch(`/api/admin/product-images/${img.id}`, { method: 'PATCH' });
      if (!res.ok) throw new Error();
      setImages((prev) =>
        prev.map((image) => (image.id === img.id ? { ...image, deleted: false } : image)),
      );
      setMessage({ kind: 'ok', text: 'Imagen restaurada.' });
    } catch {
      setMessage({ kind: 'err', text: 'No se pudo restaurar la imagen. Inténtalo de nuevo.' });
    } finally {
      setImageActionKey(null);
    }
  }

  async function moveImage(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= images.length) return;
    if (images[idx].deleted || images[target].deleted) return;
    if (imageActionKey) return;
    const moved = images[idx];
    const swapped = images[target];
    if (!moved.id || !swapped.id) return;

    const newImages = [...images];
    [newImages[idx], newImages[target]] = [newImages[target], newImages[idx]];
    setImages(newImages);
    setMessage(null);
    setImageActionKey(`move-${moved.id}`);
    try {
      const results = await Promise.all([
        fetch(`/api/admin/product-images/${moved.id}/reorder`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sortOrder: target }),
        }),
        fetch(`/api/admin/product-images/${swapped.id}/reorder`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sortOrder: idx }),
        }),
      ]);
      if (results.some((res) => !res.ok)) throw new Error();
    } catch {
      setImages(images);
      setMessage({ kind: 'err', text: 'No se pudo cambiar el orden de las imágenes. Inténtalo de nuevo.' });
    } finally {
      setImageActionKey(null);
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

  const creatingUploading = !isEdit && uploading;
  const submitBusy = saving || creatingUploading;
  const submitLabel = isEdit
    ? saving
      ? 'Guardando…'
      : 'Guardar cambios'
    : creatingUploading
      ? 'Subiendo imágenes…'
      : saving
        ? 'Creando pieza…'
        : 'Crear pieza';
  const imageActionsBusy = uploading || imageActionKey !== null;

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
      {!isEdit && (saving || uploading) && (
        <p role="status" aria-live="polite" className="text-sm font-medium text-ink-muted">
          {uploading ? 'Subiendo imágenes…' : 'Creando pieza…'}
        </p>
      )}

      <form
        className="card space-y-5 p-6"
        aria-busy={submitBusy}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        noValidate
      >
        <div className="grid gap-4 md:grid-cols-3">
          <div className="md:col-span-2">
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
            <label htmlFor="product-category" className="field-label">Categoría</label>
            <select
              id="product-category"
              value={categoryId}
              onChange={(e) => setCategoryId(Number(e.target.value))}
              className="field"
              required
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="product-short" className="field-label">Descripción corta</label>
          <input
            id="product-short"
            value={shortDescription}
            onChange={(e) => setShortDescription(e.target.value)}
            className="field"
            aria-describedby="product-short-hint"
            required
          />
          <p id="product-short-hint" className="mt-1.5 text-xs text-ink-subtle">
            Aparece en las tarjetas del escaparate.
          </p>
        </div>

        <div>
          <label htmlFor="product-long" className="field-label">Descripción larga</label>
          <textarea
            id="product-long"
            value={longDescription}
            onChange={(e) => setLongDescription(e.target.value)}
            rows={5}
            className="field resize-y"
            aria-describedby="product-long-hint"
          />
          <p id="product-long-hint" className="mt-1.5 text-xs text-ink-subtle">
            Opcional. Se muestra en la ficha de la pieza.
          </p>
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
              placeholder="Precio a consultar"
              className="field"
              aria-describedby="product-price-hint"
            />
            <p id="product-price-hint" className="mt-1.5 text-xs text-ink-subtle">
              Opcional. Si lo dejas vacío se mostrará «Precio a consultar».
            </p>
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
            type="submit"
            disabled={submitBusy}
            aria-busy={submitBusy}
            className="btn btn-primary"
          >
            {submitBusy && <span className="btn-spinner" aria-hidden="true" />}
            {submitLabel}
          </button>
          <a href="/admin/productos" className="btn btn-secondary">
            Volver
          </a>
          {isEdit && !initial?.deleted && (
            <button
              type="button"
              onClick={() => void markSold()}
              disabled={saving || uploading}
              className="btn btn-danger-soft"
            >
              Marcar vendido
            </button>
          )}
          {isEdit && !initial?.deleted && (
            <button
              type="button"
              onClick={() => void deleteProduct()}
              disabled={saving || uploading}
              className="btn btn-danger"
            >
              Eliminar pieza
            </button>
          )}
          {isEdit && initial?.deleted && (
            <button
              type="button"
              onClick={() => void restoreProduct()}
              disabled={saving || uploading}
              className="btn btn-success"
            >
              Restaurar pieza
            </button>
          )}
        </div>
      </form>

      <section className="card p-6" aria-labelledby="product-images-heading">
        <h2 id="product-images-heading" className="mb-2 font-title text-xl font-medium text-walnut-deep">
          Imágenes
        </h2>
        <p className="mb-4 text-xs text-ink-subtle">
          Formatos: JPG, PNG, WEBP, GIF, AVIF. Máx 5 MB por imagen.
        </p>

        {isEdit ? (
          <>
            <label htmlFor="product-images-input" className="field-label">
              Añadir imágenes
            </label>
            <input
              id="product-images-input"
              ref={fileInput}
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => void uploadImages(e.target.files)}
              disabled={uploading}
              aria-label="Añadir imágenes"
              className="mb-4 block w-full rounded-xl border border-dashed border-line-strong bg-surface-low p-3 text-sm text-ink-muted file:mr-4 file:rounded-full file:border-0 file:bg-leather file:px-4 file:py-2 file:text-sm file:font-semibold file:text-cream hover:file:bg-walnut-deep disabled:cursor-not-allowed disabled:opacity-60"
            />
            {uploading && (
              <p className="mb-3 text-xs text-ink-muted" role="status" aria-live="polite">
                Subiendo {pendingUploads} imagen{pendingUploads === 1 ? '' : 'es'}…
              </p>
            )}
          </>
        ) : (
          <>
            <label htmlFor="product-images-input" className="field-label">
              Fotos de la nueva pieza
            </label>
            <input
              id="product-images-input"
              ref={pendingFileInput}
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => addPendingFiles(e.target.files)}
              disabled={saving || uploading}
              aria-label="Elegir fotos para la nueva pieza"
              aria-describedby="product-images-pending-hint"
              className="mb-2 block w-full rounded-xl border border-dashed border-line-strong bg-surface-low p-3 text-sm text-ink-muted file:mr-4 file:rounded-full file:border-0 file:bg-leather file:px-4 file:py-2 file:text-sm file:font-semibold file:text-cream hover:file:bg-walnut-deep disabled:cursor-not-allowed disabled:opacity-60"
            />
            <p id="product-images-pending-hint" className="mb-4 text-xs text-ink-subtle">
              Se subirán automáticamente al crear la pieza. También puedes añadirlas después.
            </p>
            {uploading ? (
              <p className="mb-3 text-xs text-ink-muted" role="status" aria-live="polite">
                Subiendo imágenes…
              </p>
            ) : pendingFiles.length > 0 ? (
              <p className="mb-3 text-xs text-ink-muted" role="status" aria-live="polite">
                {pendingFiles.length === 1
                  ? '1 imagen lista para subir al crear la pieza.'
                  : `${pendingFiles.length} imágenes listas para subir al crear la pieza.`}
              </p>
            ) : null}
          </>
        )}

        {images.length === 0 && pendingFiles.length === 0 && pendingUploads === 0 ? (
          <p className="text-sm text-ink-muted">
            {isEdit
              ? 'Aún no hay imágenes.'
              : 'Aún no has elegido fotos. Puedes añadirlas ahora o más tarde desde la edición.'}
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4" aria-busy={uploading || imageActionKey !== null}>
            {images.map((img, idx) => {
              const isPrincipal = idx === 0 && !img.deleted;
              const prevDeleted = idx > 0 && images[idx - 1].deleted;
              const nextDeleted = idx < images.length - 1 && images[idx + 1].deleted;
              const altText = img.deleted
                ? `Imagen ${idx + 1} eliminada de ${productLabel}`
                : `${isPrincipal ? 'Imagen principal' : `Imagen ${idx + 1}`} de ${productLabel}`;
              return (
                <div
                  key={img.id}
                  className={`group relative overflow-hidden rounded-xl border border-line bg-surface-low ${img.deleted ? 'opacity-60' : ''}`}
                >
                  <div className="aspect-square w-full bg-surface-container">
                    <img
                      src={img.url}
                      alt={altText}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <div className="absolute inset-0 flex items-center justify-center gap-2 rounded-xl bg-walnut-deep/65 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                    {!img.deleted && (
                      <button
                        type="button"
                        onClick={() => void moveImage(idx, -1)}
                        disabled={idx === 0 || prevDeleted || imageActionsBusy}
                        aria-label={`Mover imagen ${idx + 1} a la izquierda`}
                        className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-full bg-cream px-3 py-1.5 text-xs font-semibold text-walnut-deep disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        ←
                      </button>
                    )}
                    {img.deleted ? (
                      <button
                        type="button"
                        onClick={() => void restoreImage(img)}
                        disabled={imageActionsBusy}
                        aria-label={`Restaurar imagen ${idx + 1}`}
                        className="rounded-full bg-success-text px-3 py-1.5 text-xs font-semibold text-cream disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Restaurar
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void deleteImage(img)}
                        disabled={imageActionsBusy}
                        aria-label={`Eliminar imagen ${idx + 1}`}
                        className="rounded-full bg-danger-solid px-3 py-1.5 text-xs font-semibold text-cream disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Eliminar
                      </button>
                    )}
                    {!img.deleted && (
                      <button
                        type="button"
                        onClick={() => void moveImage(idx, 1)}
                        disabled={idx === images.length - 1 || nextDeleted || imageActionsBusy}
                        aria-label={`Mover imagen ${idx + 1} a la derecha`}
                        className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-full bg-cream px-3 py-1.5 text-xs font-semibold text-walnut-deep disabled:cursor-not-allowed disabled:opacity-40"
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
                  {isPrincipal && (
                    <span className="absolute left-2 top-2 rounded-full bg-leather px-2 py-0.5 text-[10px] font-semibold text-cream">
                      Principal
                    </span>
                  )}
                </div>
              );
            })}
            {pendingFiles.map((pending, idx) => (
              <div
                key={pending.previewUrl}
                className="relative overflow-hidden rounded-xl border border-dashed border-line-strong bg-surface-low"
              >
                <div className="aspect-square w-full bg-surface-container">
                  <img
                    src={pending.previewUrl}
                    alt={`Vista previa de ${pending.file.name}`}
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-walnut-deep/75 px-2 py-2">
                  <span
                    className="min-w-0 truncate text-[10px] font-medium text-cream"
                    title={pending.file.name}
                  >
                    {pending.file.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => removePendingFile(idx)}
                    disabled={saving || uploading}
                    aria-label={`Quitar ${pending.file.name} de las fotos pendientes`}
                    className="shrink-0 rounded-full bg-cream px-3 py-1.5 text-xs font-semibold text-walnut-deep disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Quitar
                  </button>
                </div>
                {idx === 0 && (
                  <span className="absolute left-2 top-2 rounded-full bg-leather px-2 py-0.5 text-[10px] font-semibold text-cream">
                    Principal
                  </span>
                )}
              </div>
            ))}
            {isEdit && Array.from({ length: pendingUploads }, (_, i) => (
              <div key={`pending-upload-${i}`} className="relative" aria-hidden="true">
                <div className="skeleton aspect-square w-full rounded-xl" />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
