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

const statusOptions: { value: 'disponible' | 'vendido' | 'oculto'; label: string }[] = [
  { value: 'disponible', label: 'A la venta' },
  { value: 'vendido', label: 'Vendida' },
  { value: 'oculto', label: 'Oculta' },
];

const formatPrice = (raw: string, currency: string) => {
  const normalized = raw.trim().replace(',', '.');
  if (!normalized) return 'Precio a consultar';
  const value = Number(normalized);
  if (!Number.isFinite(value)) return 'Precio a consultar';
  return new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: currency || 'EUR',
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
  }).format(value);
};

export default function ProductForm({ categories, initial }: Props) {
  const [name, setName] = useState(initial?.name ?? '');
  const [shortDescription, setShortDescription] = useState(initial?.shortDescription ?? '');
  const [longDescription, setLongDescription] = useState(initial?.longDescription ?? '');
  const [priceEuros, setPriceEuros] = useState(
    initial?.priceCents != null ? (initial.priceCents / 100).toFixed(2).replace('.', ',') : '',
  );
  const [currency, setCurrency] = useState(initial?.currency ?? 'EUR');
  const [status, setStatus] = useState<'disponible' | 'vendido' | 'oculto'>(
    initial?.status ?? 'disponible',
  );
  const [active, setActive] = useState(initial?.active ?? true);
  const [categoryList, setCategoryList] = useState<Category[]>(categories);
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? categories[0]?.id ?? 0);
  const [sortOrder, setSortOrder] = useState(initial?.sortOrder ?? 0);
  const [newCategory, setNewCategory] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);

  const initialActiveImages = (initial?.images ?? []).filter((img) => !img.deleted);
  const initialRemovedImages = (initial?.images ?? []).filter((img) => img.deleted);
  const [images, setImages] = useState<ProductImage[]>(initialActiveImages);
  const [removedImages, setRemovedImages] = useState<ProductImage[]>(initialRemovedImages);
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pendingUploads, setPendingUploads] = useState(0);
  const [imageAction, setImageAction] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const fileInput = useRef<HTMLInputElement>(null);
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

  const touch = () => setSaved(false);

  const coverUrl = images[0]?.url ?? pendingFiles[0]?.previewUrl ?? null;
  const priceText = formatPrice(priceEuros, currency);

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
    const priceRaw = priceEuros.trim().replace(',', '.');
    if (priceRaw && (!Number.isFinite(Number(priceRaw)) || Number(priceRaw) < 0)) {
      setMessage({ kind: 'err', text: 'El precio no es válido.' });
      return;
    }

    setSaving(true);
    const payload = {
      name: name.trim(),
      shortDescription,
      // longDescription es obligatoria en la base: si se deja vacía, se usa la frase corta.
      longDescription: longDescription.trim() || shortDescription.trim(),
      priceCents: priceRaw === '' ? null : Math.round(Number(priceRaw) * 100),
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

      setSaved(true);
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

  async function onFilesSelected(files: FileList | null) {
    if (!files || files.length === 0) return;
    const selected = Array.from(files);
    if (!isEdit) {
      const next = selected.map((file) => ({
        file,
        previewUrl: URL.createObjectURL(file),
      }));
      setPendingFiles((prev) => [...prev, ...next]);
      touch();
      return;
    }

    setUploading(true);
    setPendingUploads(selected.length);
    setMessage(null);
    try {
      const created = await uploadFiles(initial!.id!, selected);
      setImages((prev) => [...prev, ...created]);
      setSaved(false);
      setMessage({
        kind: 'ok',
        text: created.length === 1 ? 'Foto subida.' : `${created.length} fotos subidas.`,
      });
    } catch (err: unknown) {
      setMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'No se pudieron subir las fotos.',
      });
    } finally {
      if (fileInput.current) fileInput.current.value = '';
      setPendingUploads(0);
      setUploading(false);
    }
  }

  function removePendingFile(index: number) {
    const target = pendingFiles[index];
    if (target) URL.revokeObjectURL(target.previewUrl);
    setPendingFiles((prev) => prev.filter((_, i) => i !== index));
    touch();
  }

  function makePendingCover(index: number) {
    setPendingFiles((prev) => {
      const chosen = prev[index];
      if (!chosen) return prev;
      return [chosen, ...prev.filter((_, i) => i !== index)];
    });
    touch();
  }

  async function removeImage(img: ProductImage) {
    if (!img.id) return;
    if (!confirm('¿Quitar esta foto de la pieza?')) return;
    setMessage(null);
    setImageAction(`delete-${img.id}`);
    try {
      const res = await fetch(`/api/admin/product-images/${img.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      setImages((prev) => prev.filter((image) => image.id !== img.id));
      setRemovedImages((prev) => [...prev, img]);
      setSaved(false);
      setMessage({ kind: 'ok', text: 'Foto quitada. Puedes recuperarla más abajo si lo necesitas.' });
    } catch {
      setMessage({ kind: 'err', text: 'No se pudo quitar la foto. Inténtalo de nuevo.' });
    } finally {
      setImageAction(null);
    }
  }

  async function restoreImage(img: ProductImage) {
    if (!img.id) return;
    setMessage(null);
    setImageAction(`restore-${img.id}`);
    try {
      const res = await fetch(`/api/admin/product-images/${img.id}`, { method: 'PATCH' });
      if (!res.ok) throw new Error();
      setRemovedImages((prev) => prev.filter((image) => image.id !== img.id));
      setImages((prev) => [...prev, { ...img, deleted: false }]);
      setSaved(false);
      setMessage({ kind: 'ok', text: 'Foto recuperada.' });
    } catch {
      setMessage({ kind: 'err', text: 'No se pudo recuperar la foto.' });
    } finally {
      setImageAction(null);
    }
  }

  async function makeCover(index: number) {
    if (!isEdit) return;
    const chosen = images[index];
    if (!chosen || imageAction) return;
    const reordered = [chosen, ...images.filter((_, i) => i !== index)];
    const snapshot = images;
    setImages(reordered);
    setSaved(false);
    setImageAction(`cover-${chosen.id}`);
    setMessage(null);
    try {
      const results = await Promise.all(
        reordered.map((image, position) =>
          fetch(`/api/admin/product-images/${image.id}/reorder`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sortOrder: position }),
          }),
        ),
      );
      if (results.some((res) => !res.ok)) throw new Error();
      setMessage({ kind: 'ok', text: 'Portada actualizada.' });
    } catch {
      setImages(snapshot);
      setMessage({ kind: 'err', text: 'No se pudo cambiar la portada. Inténtalo de nuevo.' });
    } finally {
      setImageAction(null);
    }
  }

  async function createCategory() {
    const nextName = newCategory.trim();
    if (!nextName || creatingCategory) return;
    setCreatingCategory(true);
    setMessage(null);
    try {
      const res = await fetch('/api/admin/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: nextName,
          // Sin sortOrder: la API la coloca al final.
          active: true,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? `HTTP ${res.status}`);
      }
      const created = (await res.json()) as { id: number; name: string };
      setCategoryList((prev) => [...prev, { id: created.id, name: created.name }]);
      setCategoryId(created.id);
      setNewCategory('');
      setSaved(false);
    } catch (err: unknown) {
      setMessage({
        kind: 'err',
        text: err instanceof Error ? `No se pudo crear la categoría: ${err.message}` : 'No se pudo crear la categoría.',
      });
    } finally {
      setCreatingCategory(false);
    }
  }

  async function deleteProduct() {
    if (!initial?.id) return;
    if (!confirm('¿Eliminar esta pieza del escaparate? Se podrá recuperar después.')) return;
    const res = await fetch(`/api/admin/products/${initial.id}`, { method: 'DELETE' });
    if (res.ok) window.location.href = '/admin/productos';
    else setMessage({ kind: 'err', text: 'No se pudo eliminar la pieza.' });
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

  const busy = saving || uploading || imageAction !== null || creatingCategory;
  const submitLabel = saved
    ? 'Guardado'
    : saving
      ? isEdit
        ? 'Guardando…'
        : 'Creando…'
      : uploading
        ? 'Subiendo fotos…'
        : 'Guardar';

  return (
    <>
      <h1 className="panel-title">{name.trim() || 'Nueva pieza'}</h1>

      {message && (
        <div
          role={message.kind === 'err' ? 'alert' : 'status'}
          aria-live="polite"
          className={`alert ${message.kind === 'ok' ? 'alert-success' : 'alert-danger'}`}
          style={{ marginTop: 20 }}
        >
          {message.text}
        </div>
      )}

      <div className="form-layout">
        <form
          className="editor-form"
          aria-busy={saving || uploading}
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          noValidate
        >
          <fieldset className="editor-fieldset">
            <legend>Fotos</legend>
            <div className="photo-grid" aria-busy={uploading || imageAction !== null}>
              {images.map((img, index) => (
                <div key={img.id}>
                  <img
                    src={img.url}
                    alt={`${index === 0 ? 'Portada' : `Foto ${index + 1}`} de ${productLabel}`}
                    loading="lazy"
                    decoding="async"
                  />
                  {index === 0 ? (
                    <p>Es la portada</p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void makeCover(index)}
                      disabled={busy}
                    >
                      Poner de portada
                    </button>
                  )}
                  <button
                    type="button"
                    className="photo-remove"
                    onClick={() => void removeImage(img)}
                    disabled={busy}
                  >
                    Quitar foto
                  </button>
                </div>
              ))}

              {pendingFiles.map((pending, index) => (
                <div key={pending.previewUrl}>
                  <img
                    src={pending.previewUrl}
                    alt={`${index === 0 ? 'Portada' : `Foto ${index + 1}`} de ${productLabel}`}
                  />
                  {index === 0 ? (
                    <p>Es la portada</p>
                  ) : (
                    <button type="button" onClick={() => makePendingCover(index)} disabled={busy}>
                      Poner de portada
                    </button>
                  )}
                  <button
                    type="button"
                    className="photo-remove"
                    onClick={() => removePendingFile(index)}
                    disabled={busy}
                  >
                    Quitar foto
                  </button>
                </div>
              ))}

              {Array.from({ length: pendingUploads }, (_, i) => (
                <div key={`pending-upload-${i}`} aria-hidden="true">
                  <div className="skeleton" style={{ aspectRatio: '4 / 3' }} />
                  <p>Subiendo…</p>
                </div>
              ))}

              <label className="photo-add">
                {uploading ? 'Subiendo…' : 'Añadir fotos'}
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => void onFilesSelected(e.target.files)}
                  disabled={busy}
                  aria-label="Añadir fotos"
                />
              </label>
            </div>
            <p className="p-hint" style={{ marginTop: 14 }}>
              JPG, PNG, WEBP, GIF o AVIF. Máximo 5 MB por foto.
            </p>
            {removedImages.length > 0 && (
              <details style={{ marginTop: 14 }}>
                <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
                  Fotos quitadas ({removedImages.length})
                </summary>
                <div className="photo-grid">
                  {removedImages.map((img) => (
                    <div key={img.id}>
                      <img src={img.url} alt={`Foto quitada de ${productLabel}`} />
                      <button
                        type="button"
                        onClick={() => void restoreImage(img)}
                        disabled={busy}
                      >
                        Recuperar
                      </button>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </fieldset>

          <div>
            <label htmlFor="product-name" className="p-label">
              Nombre
            </label>
            <input
              id="product-name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                touch();
              }}
              className="p-input"
              required
            />
          </div>

          <fieldset className="editor-fieldset editor-fieldset--plain">
            <legend>Categoría</legend>
            <div className="chips-row" style={{ marginTop: 0 }}>
              {categoryList.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  className="chip-btn"
                  aria-pressed={category.id === categoryId}
                  onClick={() => {
                    setCategoryId(category.id);
                    touch();
                  }}
                >
                  {category.name}
                </button>
              ))}
            </div>
            <div className="inline-add-row">
              <div>
                <label htmlFor="product-new-category" className="p-label">
                  ¿No está? Escribe una nueva
                </label>
                <input
                  id="product-new-category"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="p-input"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void createCategory();
                    }
                  }}
                />
              </div>
              <button
                type="button"
                className="btn btn-white"
                style={{ minHeight: 58 }}
                onClick={() => void createCategory()}
                disabled={creatingCategory || !newCategory.trim()}
              >
                {creatingCategory ? 'Creando…' : 'Crear'}
              </button>
            </div>
          </fieldset>

          <div>
            <label htmlFor="product-short" className="p-label">
              Descríbela en una frase
            </label>
            <input
              id="product-short"
              value={shortDescription}
              onChange={(e) => {
                setShortDescription(e.target.value);
                touch();
              }}
              className="p-input"
              required
            />
          </div>

          <div>
            <label htmlFor="product-price" className="p-label">
              Precio en euros
            </label>
            <input
              id="product-price"
              inputMode="decimal"
              value={priceEuros}
              onChange={(e) => {
                setPriceEuros(e.target.value);
                touch();
              }}
              className="p-input price-input-wrap"
            />
            <p className="p-hint">Si lo dejas vacío pondrá “Precio a consultar”.</p>
          </div>

          <details className="p-details">
            <summary>Añadir más detalles</summary>

            <div style={{ marginTop: 12 }}>
              <label htmlFor="product-long" className="p-label">
                Descripción completa
              </label>
              <textarea
                id="product-long"
                rows={5}
                value={longDescription}
                onChange={(e) => {
                  setLongDescription(e.target.value);
                  touch();
                }}
                className="p-input"
              />
            </div>

            <div style={{ marginTop: 22 }}>
              <span className="p-label">Estado</span>
              <div className="chips-row" style={{ marginTop: 0 }}>
                {statusOptions.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className="chip-btn"
                    aria-pressed={status === option.value}
                    onClick={() => {
                      setStatus(option.value);
                      touch();
                    }}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="toggle-check" style={{ marginTop: 18 }}>
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => {
                  setActive(e.target.checked);
                  touch();
                }}
              />
              Activa en el escaparate
            </label>

            <div className="form-two-col" style={{ marginTop: 18 }}>
              <div>
                <label htmlFor="product-currency" className="p-label">
                  Moneda
                </label>
                <select
                  id="product-currency"
                  value={currency}
                  onChange={(e) => {
                    setCurrency(e.target.value);
                    touch();
                  }}
                  className="p-input"
                >
                  <option value="EUR">EUR</option>
                  <option value="USD">USD</option>
                  <option value="GBP">GBP</option>
                </select>
              </div>
              <div>
                <label htmlFor="product-order" className="p-label">
                  Orden
                </label>
                <input
                  id="product-order"
                  type="number"
                  value={sortOrder}
                  onChange={(e) => {
                    setSortOrder(Number(e.target.value));
                    touch();
                  }}
                  className="p-input"
                />
              </div>
            </div>
          </details>

          <div className="editor-actions barra">
            <button
              type="submit"
              className="btn btn-berry"
              disabled={saving || uploading}
              aria-busy={saving || uploading}
            >
              {(saving || uploading) && <span className="btn-spinner" aria-hidden="true" />}
              {submitLabel}
            </button>
            <a href="/admin/productos" className="btn btn-white" style={{ minHeight: 58 }}>
              Volver sin guardar
            </a>
          </div>

          {isEdit && (
            <div className="editor-danger">
              {initial?.deleted ? (
                <>
                  <button
                    type="button"
                    className="btn btn-white"
                    onClick={() => void restoreProduct()}
                    disabled={busy}
                  >
                    Restaurar pieza
                  </button>
                  <p>Esta pieza está eliminada del escaparate. Puedes recuperarla cuando quieras.</p>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn-danger-text"
                    onClick={() => void deleteProduct()}
                    disabled={busy}
                  >
                    Borrar esta pieza
                  </button>
                  <p>Si te equivocas, podrás recuperarla.</p>
                </>
              )}
            </div>
          )}
        </form>

        <aside className="editor-aside">
          <h2>Así se verá</h2>
          <div className="editor-aside__preview">
            {coverUrl ? (
              <img
                src={coverUrl}
                alt=""
                style={{ aspectRatio: '4 / 3', objectFit: 'cover', background: '#e5e1d8' }}
              />
            ) : (
              <div
                style={{
                  aspectRatio: '4 / 3',
                  borderRadius: 3,
                  background: '#cfcdc8',
                  display: 'grid',
                  placeItems: 'center',
                  color: '#5c4a52',
                }}
              >
                Sin foto
              </div>
            )}
            <strong>{name.trim() || 'Nombre de la pieza'}</strong>
            {shortDescription.trim() && <p>{shortDescription}</p>}
            <p className="preview-price">{priceText}</p>
          </div>
        </aside>
      </div>
    </>
  );
}
