import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  MARKET_RECURRENCE_LABELS,
  describeRecurrence,
  isMarketRecurrence,
  type MarketImageKind,
  type MarketRecurrence,
} from '../../lib/market-recurrence.ts';

interface MarketImage {
  id: number;
  url: string;
  kind: MarketImageKind;
  sortOrder: number;
  altText?: string | null;
}

export interface InitialMarketImage extends MarketImage {
  deleted?: boolean;
}

export interface InitialMarket {
  id: number;
  location: string;
  startDate: string;
  endDate: string;
  schedule: string;
  instagramUrl: string;
  recurrence: MarketRecurrence;
  recurrenceUntil: string;
  active: boolean;
  sortOrder: number;
  images?: InitialMarketImage[];
}

interface Props {
  initial?: InitialMarket;
}

interface Feedback {
  kind: 'ok' | 'err';
  text: string;
}

// Lo habitual es un mercado mensual: las opciones mensuales van primero.
const RECURRENCE_OPTIONS: MarketRecurrence[] = [
  'monthly-day',
  'monthly-nth-weekday',
  'biweekly',
  'weekly',
  'none',
];

const DEFAULT_RECURRENCE: MarketRecurrence = 'monthly-day';

const RECURRENCE_PATTERN_HELP: Record<MarketRecurrence, string> = {
  'monthly-day': 'Se repite el mismo número de día de cada mes.',
  'monthly-nth-weekday':
    'Se repite el mismo día de la semana y en la misma posición del mes (por ejemplo, el tercer domingo). Si la fecha es el último de ese día de la semana en el mes, se repite el último.',
  biweekly: 'Se repite el mismo día de la semana, una semana sí y otra no.',
  weekly: 'Se repite el mismo día de la semana.',
  none: 'Se celebra solo en las fechas indicadas.',
};

const ERROR_MESSAGES: Record<string, string> = {
  missing_fields: 'Faltan datos obligatorios. Revisa el formulario e inténtalo de nuevo.',
  location_required: 'Indica el lugar del mercado.',
  location_too_long: 'El lugar no puede superar los 255 caracteres.',
  invalid_date: 'Alguna de las fechas no es válida. Revísalas e inténtalo de nuevo.',
  end_before_start: 'La fecha de fin no puede ser anterior a la fecha de inicio.',
  schedule_required: 'Indica el horario del mercado.',
  schedule_too_long: 'El horario no puede superar los 255 caracteres.',
  invalid_instagram_url:
    'El enlace de Instagram no es válido. Debe empezar por http:// o https://.',
  invalid_recurrence: 'La frecuencia de repetición no es válida. Elige otra opción.',
  recurrence_until_before_start:
    'La fecha de «Repetir hasta» no puede ser anterior a la primera fecha.',
  market_already_exists: 'Ya existe un mercado en ese lugar con esas fechas.',
  bad_json: 'No se pudieron leer los datos del formulario. Inténtalo de nuevo.',
  missing_images: 'Selecciona al menos una imagen.',
  invalid_image_kind: 'El tipo de imagen no es válido.',
  invalid_file_type: 'Formato no admitido. Usa JPG, PNG, WEBP, GIF o AVIF.',
  invalid_file_size: 'Alguna imagen supera el máximo de 5 MB.',
  file_too_large: 'Alguna imagen supera el máximo de 5 MB.',
  invalid_kind: 'El tipo de imagen no es válido.',
  missing_kind: 'No se indicó si la imagen es un cartel o una foto.',
};

const NETWORK_ERROR =
  'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
const MAX_IMAGE_MB = 5;
const MAX_IMAGE_BYTES = MAX_IMAGE_MB * 1024 * 1024;

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isoToSpanish(value: string): string {
  if (!isValidIsoDate(value)) return '';
  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
}

/** Convierte dd/mm/aaaa a ISO YYYY-MM-DD; devuelve null si la fecha no existe. */
function spanishToIso(value: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return null;
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  return isValidIsoDate(iso) ? iso : null;
}

/** Deja solo dígitos y va insertando las barras de dd/mm/aaaa. */
function formatSpanishDateInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function apiErrorMessage(code: unknown, fallback: string): string {
  if (typeof code === 'string' && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
  return fallback;
}

function sortByOrder(images: MarketImage[]): MarketImage[] {
  return [...images].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
}

function validateImageFiles(files: File[]): string | null {
  for (const file of files) {
    if (!ALLOWED_IMAGE_TYPES.includes(file.type.toLowerCase())) {
      return `«${file.name}» no tiene un formato admitido. Usa JPG, PNG, WEBP, GIF o AVIF.`;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return `«${file.name}» ocupa más de ${MAX_IMAGE_MB} MB. Elige una imagen más ligera.`;
    }
  }
  return null;
}

function parseCreatedImages(raw: unknown, fallbackKind: MarketImageKind): MarketImage[] {
  if (!Array.isArray(raw)) return [];
  const created: MarketImage[] = [];
  raw.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const record = item as Record<string, unknown>;
    if (typeof record.id !== 'number' || typeof record.url !== 'string') return;
    const kind =
      record.kind === 'poster' || record.kind === 'photo' ? record.kind : fallbackKind;
    created.push({
      id: record.id,
      url: record.url,
      kind,
      sortOrder: typeof record.sortOrder === 'number' ? record.sortOrder : index,
      altText: typeof record.altText === 'string' ? record.altText : null,
    });
  });
  return created;
}

export default function MarketForm({ initial }: Props) {
  const isEdit = !!initial?.id;

  const [location, setLocation] = useState(initial?.location ?? '');
  const [recurrence, setRecurrence] = useState<MarketRecurrence>(() =>
    initial && isMarketRecurrence(initial.recurrence) ? initial.recurrence : DEFAULT_RECURRENCE,
  );
  const [startDate, setStartDate] = useState(() => isoToSpanish(initial?.startDate ?? ''));
  const [endDate, setEndDate] = useState(() => isoToSpanish(initial?.endDate ?? ''));
  const [recurrenceUntil, setRecurrenceUntil] = useState(() =>
    isoToSpanish(initial?.recurrenceUntil ?? ''),
  );
  const [schedule, setSchedule] = useState(initial?.schedule ?? '11:00 a 15:00');
  const [instagramUrl, setInstagramUrl] = useState(initial?.instagramUrl ?? '');
  const [sortOrder, setSortOrder] = useState(initial?.sortOrder ?? 0);
  const [active, setActive] = useState(initial?.active ?? true);

  const [images, setImages] = useState<MarketImage[]>(() =>
    (initial?.images ?? [])
      .filter((image) => !image.deleted)
      .map(({ id, url, kind, sortOrder: order, altText }) => ({
        id,
        url,
        kind,
        sortOrder: order,
        altText,
      })),
  );

  const [saving, setSaving] = useState(false);
  const [deletingMarket, setDeletingMarket] = useState(false);
  const [message, setMessage] = useState<Feedback | null>(null);

  const [posterUploading, setPosterUploading] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [pendingPhotos, setPendingPhotos] = useState(0);
  const [busyImageId, setBusyImageId] = useState<number | null>(null);
  const [reordering, setReordering] = useState(false);
  const [mediaMessage, setMediaMessage] = useState<Feedback | null>(null);

  const messageRef = useRef<HTMLDivElement>(null);
  const mediaMessageRef = useRef<HTMLDivElement>(null);
  const posterInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (message) messageRef.current?.scrollIntoView({ block: 'nearest' });
  }, [message]);

  useEffect(() => {
    if (mediaMessage) mediaMessageRef.current?.scrollIntoView({ block: 'nearest' });
  }, [mediaMessage]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('creado') === '1') {
      setMessage({ kind: 'ok', text: 'Mercado creado. Ya puedes añadir el cartel y las fotos.' });
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const isRecurring = recurrence !== 'none';
  const posters = sortByOrder(images.filter((image) => image.kind === 'poster'));
  const photos = sortByOrder(images.filter((image) => image.kind === 'photo'));
  const mediaBusy = posterUploading || photoUploading || busyImageId !== null || reordering;
  const placeLabel = location.trim() || 'este lugar';

  const startDateIso = spanishToIso(startDate);

  const recurrencePreview = !isRecurring
    ? 'Mercado puntual: se celebrará solo en las fechas indicadas.'
    : startDateIso
      ? `Se repetirá: ${describeRecurrence({ recurrence, startDate: startDateIso })}.`
      : `Se repetirá: ${MARKET_RECURRENCE_LABELS[recurrence]}. Escribe la primera fecha (dd/mm/aaaa) para ver el patrón exacto.`;

  function buildPayload() {
    const start = spanishToIso(startDate) ?? '';
    const until = recurrenceUntil.trim() ? spanishToIso(recurrenceUntil) : null;
    return {
      location: location.trim(),
      startDate: start,
      endDate: isRecurring ? start : (spanishToIso(endDate) ?? ''),
      schedule: schedule.trim(),
      instagramUrl: instagramUrl.trim() || null,
      recurrence,
      recurrenceUntil: isRecurring ? until : null,
      active,
      sortOrder: Number.isFinite(sortOrder) ? Math.trunc(sortOrder) : 0,
    };
  }

  function validate(): string | null {
    if (!location.trim()) return 'Indica el lugar del mercado.';
    if (location.trim().length > 255) return 'El lugar no puede superar los 255 caracteres.';

    if (!startDate.trim()) {
      return isRecurring ? 'Indica la primera fecha del mercado.' : 'Indica la fecha de inicio.';
    }
    const startIso = spanishToIso(startDate);
    if (!startIso) return 'Fecha no válida. Usa dd/mm/aaaa.';

    if (isRecurring) {
      if (recurrenceUntil.trim()) {
        const untilIso = spanishToIso(recurrenceUntil);
        if (!untilIso) return 'Fecha no válida. Usa dd/mm/aaaa.';
        if (untilIso < startIso) {
          return 'La fecha de «Repetir hasta» no puede ser anterior a la primera fecha.';
        }
      }
    } else {
      if (!endDate.trim()) return 'Indica la fecha de fin.';
      const endIso = spanishToIso(endDate);
      if (!endIso) return 'Fecha no válida. Usa dd/mm/aaaa.';
      if (endIso < startIso) return 'La fecha de fin no puede ser anterior a la fecha de inicio.';
    }

    if (!schedule.trim()) return 'Indica el horario del mercado.';
    if (schedule.trim().length > 255) return 'El horario no puede superar los 255 caracteres.';

    const instagram = instagramUrl.trim();
    if (instagram) {
      try {
        const parsed = new URL(instagram);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          return 'El enlace de Instagram debe empezar por http:// o https://.';
        }
      } catch {
        return 'El enlace de Instagram no es válido. Debe empezar por http:// o https://.';
      }
    }

    if (!Number.isFinite(sortOrder)) return 'El orden debe ser un número.';
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || deletingMarket) return;
    setMessage(null);

    const validationError = validate();
    if (validationError) {
      setMessage({ kind: 'err', text: validationError });
      return;
    }

    setSaving(true);
    try {
      let res: Response;
      try {
        res = await fetch(isEdit ? `/api/admin/markets/${initial!.id}` : '/api/admin/markets', {
          method: isEdit ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(buildPayload()),
        });
      } catch {
        setMessage({ kind: 'err', text: NETWORK_ERROR });
        return;
      }

      const data = (await res.json().catch(() => null)) as
        | { id?: unknown; error?: unknown }
        | null;

      if (!res.ok) {
        setMessage({
          kind: 'err',
          text: apiErrorMessage(
            data?.error,
            isEdit
              ? 'No se pudo guardar el mercado. Inténtalo de nuevo.'
              : 'No se pudo crear el mercado. Inténtalo de nuevo.',
          ),
        });
        return;
      }

      if (!isEdit) {
        if (typeof data?.id === 'number') {
          window.location.href = `/admin/mercados/${data.id}?creado=1`;
          return;
        }
        setMessage({
          kind: 'err',
          text: 'El mercado se creó, pero no se pudo abrir su ficha. Vuelve a la lista para encontrarlo.',
        });
        return;
      }

      setMessage({ kind: 'ok', text: 'Cambios guardados.' });
    } finally {
      setSaving(false);
    }
  }

  async function deleteMarket() {
    if (!initial?.id || deletingMarket) return;
    if (!confirm('¿Eliminar este mercado? Esta acción no se puede deshacer.')) return;

    setMessage(null);
    setDeletingMarket(true);
    try {
      let res: Response;
      try {
        res = await fetch(`/api/admin/markets/${initial.id}`, { method: 'DELETE' });
      } catch {
        setMessage({ kind: 'err', text: NETWORK_ERROR });
        return;
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: unknown } | null;
        setMessage({
          kind: 'err',
          text: apiErrorMessage(
            data?.error,
            'No se pudo eliminar el mercado. Inténtalo de nuevo.',
          ),
        });
        return;
      }
      window.location.href = '/admin/mercados';
    } finally {
      setDeletingMarket(false);
    }
  }

  function resetInput(ref: { current: HTMLInputElement | null }) {
    if (ref.current) ref.current.value = '';
  }

  async function uploadImages(kind: MarketImageKind, selected: File[]) {
    if (!initial?.id || selected.length === 0) return;

    const files = kind === 'poster' ? selected.slice(0, 1) : selected;
    const inputRef = kind === 'poster' ? posterInputRef : photoInputRef;
    setMediaMessage(null);

    const validationError = validateImageFiles(files);
    if (validationError) {
      setMediaMessage({ kind: 'err', text: validationError });
      resetInput(inputRef);
      return;
    }

    if (kind === 'poster') {
      setPosterUploading(true);
    } else {
      setPhotoUploading(true);
      setPendingPhotos(files.length);
    }

    try {
      const formData = new FormData();
      for (const file of files) formData.append('images', file);
      formData.append('kind', kind);

      let res: Response;
      try {
        res = await fetch(`/api/admin/markets/${initial.id}/images`, {
          method: 'POST',
          body: formData,
        });
      } catch {
        setMediaMessage({ kind: 'err', text: NETWORK_ERROR });
        return;
      }

      const data = (await res.json().catch(() => null)) as
        | { images?: unknown; error?: unknown }
        | null;

      if (!res.ok) {
        setMediaMessage({
          kind: 'err',
          text: apiErrorMessage(
            data?.error,
            kind === 'poster'
              ? 'No se pudo subir el cartel. Inténtalo de nuevo.'
              : 'No se pudieron subir las fotos. Inténtalo de nuevo.',
          ),
        });
        return;
      }

      const created = parseCreatedImages(data?.images, kind);
      if (created.length === 0) {
        setMediaMessage({
          kind: 'err',
          text:
            kind === 'poster'
              ? 'No se pudo subir el cartel. Inténtalo de nuevo.'
              : 'No se pudieron subir las fotos. Inténtalo de nuevo.',
        });
        return;
      }

      setImages((previous) => {
        const kept = kind === 'poster' ? previous.filter((image) => image.kind !== 'poster') : previous;
        return [...kept, ...created];
      });
      setMediaMessage({
        kind: 'ok',
        text:
          kind === 'poster'
            ? 'Cartel subido.'
            : created.length === 1
              ? 'Foto subida.'
              : `${created.length} fotos subidas.`,
      });
    } finally {
      if (kind === 'poster') {
        setPosterUploading(false);
      } else {
        setPhotoUploading(false);
        setPendingPhotos(0);
      }
      resetInput(inputRef);
    }
  }

  function onPosterSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) void uploadImages('poster', [file]);
  }

  function onPhotosSelected(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    if (files.length > 0) void uploadImages('photo', files);
  }

  async function deleteImage(image: MarketImage) {
    const isPoster = image.kind === 'poster';
    const question = isPoster ? '¿Eliminar el cartel?' : '¿Eliminar esta foto?';
    if (!confirm(question)) return;

    setMediaMessage(null);
    setBusyImageId(image.id);
    try {
      let res: Response;
      try {
        res = await fetch(`/api/admin/market-images/${image.id}`, { method: 'DELETE' });
      } catch {
        setMediaMessage({ kind: 'err', text: NETWORK_ERROR });
        return;
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: unknown } | null;
        setMediaMessage({
          kind: 'err',
          text: apiErrorMessage(
            data?.error,
            isPoster
              ? 'No se pudo eliminar el cartel. Inténtalo de nuevo.'
              : 'No se pudo eliminar la foto. Inténtalo de nuevo.',
          ),
        });
        return;
      }
      setImages((previous) => previous.filter((item) => item.id !== image.id));
      setMediaMessage({
        kind: 'ok',
        text: isPoster ? 'Cartel eliminado.' : 'Foto eliminada.',
      });
    } finally {
      setBusyImageId(null);
    }
  }

  async function movePhoto(photoId: number, direction: -1 | 1) {
    if (!isEdit || reordering) return;

    const current = sortByOrder(images.filter((image) => image.kind === 'photo'));
    const index = current.findIndex((image) => image.id === photoId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= current.length) return;

    const reordered = [...current];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];

    // Renumeramos las fotos activas de 0 a n-1 para que el orden persistido
    // coincida siempre con el orden visible, aunque hubiera huecos.
    const positions = new Map(reordered.map((image, position) => [image.id, position]));
    const snapshot = images;

    setMediaMessage(null);
    setReordering(true);
    setImages((previous) =>
      previous.map((image) =>
        image.kind === 'photo' && positions.has(image.id)
          ? { ...image, sortOrder: positions.get(image.id) ?? image.sortOrder }
          : image,
      ),
    );

    try {
      for (let position = 0; position < reordered.length; position++) {
        const image = reordered[position];
        let res: Response;
        try {
          res = await fetch(`/api/admin/market-images/${image.id}/reorder`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sortOrder: position }),
          });
        } catch {
          setImages(snapshot);
          setMediaMessage({
            kind: 'err',
            text: 'No se pudo conectar con el servidor. El orden de las fotos no ha cambiado.',
          });
          return;
        }
        if (!res.ok) {
          const data = (await res.json().catch(() => null)) as { error?: unknown } | null;
          setImages(snapshot);
          setMediaMessage({
            kind: 'err',
            text: apiErrorMessage(
              data?.error,
              'No se pudo cambiar el orden de las fotos. Inténtalo de nuevo.',
            ),
          });
          return;
        }
      }
    } finally {
      setReordering(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-label={isEdit ? `Editar mercado: ${location || 'mercado'}` : 'Crear mercado'}
      className="space-y-6"
    >
      {message && (
        <div
          ref={messageRef}
          role={message.kind === 'err' ? 'alert' : 'status'}
          aria-live="polite"
          className={`alert ${message.kind === 'ok' ? 'alert-success' : 'alert-danger'}`}
        >
          {message.text}
        </div>
      )}

      <section className="card space-y-5 p-6" aria-labelledby="market-details-heading">
        <div>
          <h2
            id="market-details-heading"
            className="font-title text-2xl font-medium text-walnut-deep"
          >
            Datos del mercado
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            {isEdit
              ? 'Cambia las fechas, el horario o la frecuencia con la que aparece en el calendario.'
              : 'Completa los datos básicos. Lo habitual es un mercado mensual; también puedes crear uno puntual.'}
          </p>
        </div>

        <div>
          <label htmlFor="market-location" className="field-label">
            Lugar
          </label>
          <input
            id="market-location"
            type="text"
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            maxLength={255}
            required
            autoComplete="off"
            placeholder="Nombre del lugar"
            className="field"
          />
        </div>

        <div>
          <label htmlFor="market-recurrence" className="field-label">
            Se repite
          </label>
          <select
            id="market-recurrence"
            value={recurrence}
            onChange={(event) => setRecurrence(event.target.value as MarketRecurrence)}
            aria-describedby="market-recurrence-help market-recurrence-preview"
            className="field"
          >
            {RECURRENCE_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {MARKET_RECURRENCE_LABELS[option]}
              </option>
            ))}
          </select>
          <p id="market-recurrence-help" className="mt-2 text-sm text-ink-muted">
            Lo habitual es que el mercado sea mensual. Si es puntual o tiene otra frecuencia,
            cámbialo aquí.
          </p>
          <div
            id="market-recurrence-preview"
            aria-live="polite"
            className="mt-3 rounded-xl border border-line bg-surface-low px-4 py-3 text-sm leading-relaxed text-walnut-deep"
          >
            <p className="font-semibold">{recurrencePreview}</p>
            <p className="mt-1 text-ink-muted">
              {isRecurring
                ? `La fecha indica el primer día del mercado. ${RECURRENCE_PATTERN_HELP[recurrence]}`
                : 'Si dura un solo día, repite la misma fecha en «Desde» y en «Hasta».'}
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="market-start-date" className="field-label">
              {isRecurring ? 'Primera fecha' : 'Desde'}
            </label>
            <input
              id="market-start-date"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="dd/mm/aaaa"
              maxLength={10}
              value={startDate}
              onChange={(event) => setStartDate(formatSpanishDateInput(event.target.value))}
              required
              aria-describedby="market-start-help"
              className="field"
            />
            <p id="market-start-help" className="mt-2 text-xs text-ink-muted">
              {isRecurring
                ? 'Formato: dd/mm/aaaa. Marca el primer día; a partir de ahí se calcula la repetición.'
                : 'Formato: dd/mm/aaaa. Primer día del mercado.'}
            </p>
          </div>

          {isRecurring ? (
            <div>
              <label htmlFor="market-recurrence-until" className="field-label">
                Repetir hasta (opcional)
              </label>
              <input
                id="market-recurrence-until"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="dd/mm/aaaa"
                maxLength={10}
                value={recurrenceUntil}
                onChange={(event) => setRecurrenceUntil(formatSpanishDateInput(event.target.value))}
                aria-describedby="market-until-help"
                className="field"
              />
              <p id="market-until-help" className="mt-2 text-xs text-ink-muted">
                Formato: dd/mm/aaaa. Déjalo vacío para que se repita sin fecha de fin.
              </p>
            </div>
          ) : (
            <div>
              <label htmlFor="market-end-date" className="field-label">
                Hasta
              </label>
              <input
                id="market-end-date"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="dd/mm/aaaa"
                maxLength={10}
                value={endDate}
                onChange={(event) => setEndDate(formatSpanishDateInput(event.target.value))}
                required
                aria-describedby="market-end-help"
                className="field"
              />
              <p id="market-end-help" className="mt-2 text-xs text-ink-muted">
                Formato: dd/mm/aaaa. Último día del mercado.
              </p>
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="market-schedule" className="field-label">
              Horario
            </label>
            <input
              id="market-schedule"
              type="text"
              value={schedule}
              onChange={(event) => setSchedule(event.target.value)}
              maxLength={255}
              required
              placeholder="11:00 a 15:00"
              className="field"
            />
          </div>
          <div>
            <label htmlFor="market-instagram" className="field-label">
              Enlace de Instagram (opcional)
            </label>
            <input
              id="market-instagram"
              type="url"
              value={instagramUrl}
              onChange={(event) => setInstagramUrl(event.target.value)}
              placeholder="https://instagram.com/..."
              aria-describedby="market-instagram-help"
              className="field"
            />
            <p id="market-instagram-help" className="mt-2 text-xs text-ink-muted">
              Déjalo vacío si el mercado no tiene Instagram.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)] sm:items-start">
          <div>
            <label htmlFor="market-sort-order" className="field-label">
              Orden
            </label>
            <input
              id="market-sort-order"
              type="number"
              value={sortOrder}
              onChange={(event) =>
                setSortOrder(event.target.value === '' ? 0 : Number(event.target.value))
              }
              step={1}
              aria-describedby="market-sort-order-help"
              className="field"
            />
            <p id="market-sort-order-help" className="mt-2 text-xs text-ink-muted">
              Menor número, antes aparece entre los mercados de la misma fecha.
            </p>
          </div>
          <label
            htmlFor="market-active"
            className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface-low px-4 py-3 sm:mt-7"
          >
            <input
              id="market-active"
              type="checkbox"
              checked={active}
              onChange={(event) => setActive(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-leather"
            />
            <span>
              <span className="block text-sm font-semibold text-walnut-deep">
                Publicar en la web
              </span>
              <span className="block text-xs text-ink-muted">
                Si lo desmarcas, seguirá guardado pero no se verá en el calendario.
              </span>
            </span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-line/70 pt-5">
          <button
            type="submit"
            disabled={saving || deletingMarket}
            aria-busy={saving}
            className="btn btn-primary"
          >
            {saving && <span className="btn-spinner" aria-hidden="true" />}
            {saving
              ? isEdit
                ? 'Guardando…'
                : 'Creando…'
              : isEdit
                ? 'Guardar cambios'
                : 'Crear mercado'}
          </button>
          <a href="/admin/mercados" className="btn btn-secondary">
            Volver a mercados
          </a>
          {isEdit && (
            <button
              type="button"
              onClick={() => {
                void deleteMarket();
              }}
              disabled={saving || deletingMarket}
              aria-busy={deletingMarket}
              className="btn btn-danger sm:ml-auto"
            >
              {deletingMarket && <span className="btn-spinner" aria-hidden="true" />}
              {deletingMarket ? 'Eliminando…' : 'Eliminar mercado'}
            </button>
          )}
        </div>
        {!isEdit && (
          <p className="text-xs text-ink-subtle">
            Al crearlo podrás añadir el cartel y las fotos.
          </p>
        )}
      </section>

      {isEdit && initial && (
        <section className="card space-y-6 p-6" aria-labelledby="market-media-heading">
          <div>
            <h2
              id="market-media-heading"
              className="font-title text-2xl font-medium text-walnut-deep"
            >
              Cartel y fotos
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              El cartel es la imagen principal del mercado. Las fotos se muestran como galería.
            </p>
            <p className="mt-1 text-xs text-ink-subtle">
              Formatos admitidos: JPG, PNG, WEBP, GIF o AVIF. Máximo 5 MB por imagen.
            </p>
          </div>

          {mediaMessage && (
            <div
              ref={mediaMessageRef}
              role={mediaMessage.kind === 'err' ? 'alert' : 'status'}
              aria-live="polite"
              className={`alert ${mediaMessage.kind === 'ok' ? 'alert-success' : 'alert-danger'}`}
            >
              {mediaMessage.text}
            </div>
          )}

          <div className="space-y-4" aria-busy={posterUploading}>
            <div>
              <h3 className="font-title text-xl font-medium text-walnut-deep">Cartel</h3>
              <p className="mt-1 text-sm text-ink-muted">
                Solo hay un cartel activo a la vez. Si subes uno nuevo, sustituirá al anterior.
              </p>
            </div>

            {posters.length > 0 && (
              <ul className="flex flex-wrap gap-4">
                {posters.map((poster) => (
                  <li key={poster.id} className="w-full max-w-[220px]">
                    <span className="skeleton-media block aspect-[3/4] w-full overflow-hidden rounded-xl border border-line bg-surface-low">
                      <span className="skeleton skeleton-media__placeholder" aria-hidden="true" />
                      <img
                        src={poster.url}
                        alt={poster.altText || `Cartel del mercado en ${placeLabel}`}
                        className="skeleton-media__img"
                        onLoad={(event) =>
                          event.currentTarget.parentElement?.classList.add('is-loaded')
                        }
                        onError={(event) =>
                          event.currentTarget.parentElement?.classList.add('is-loaded')
                        }
                      />
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void deleteImage(poster);
                      }}
                      disabled={mediaBusy}
                      className="btn btn-danger-soft btn-sm mt-2 min-h-11 w-full"
                    >
                      {busyImageId === poster.id ? 'Eliminando…' : 'Eliminar cartel'}
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div>
              <label htmlFor="market-poster-upload" className="field-label">
                {posters.length > 0 ? 'Cambiar cartel' : 'Subir cartel'}
              </label>
              <input
                ref={posterInputRef}
                id="market-poster-upload"
                type="file"
                accept="image/*"
                onChange={onPosterSelected}
                disabled={mediaBusy}
                aria-describedby="market-poster-help"
                className="block w-full cursor-pointer rounded-xl border border-dashed border-line-strong bg-surface-low p-3 text-sm text-ink-muted file:mr-4 file:cursor-pointer file:rounded-full file:border-0 file:bg-leather file:px-4 file:py-2 file:text-sm file:font-semibold file:text-cream hover:border-leather hover:file:bg-walnut-deep disabled:cursor-not-allowed disabled:opacity-60"
              />
              <p id="market-poster-help" className="mt-2 text-xs text-ink-muted">
                Una sola imagen. Se recomienda un cartel vertical.
              </p>
              {posterUploading && (
                <p
                  role="status"
                  aria-live="polite"
                  className="mt-2 flex items-center gap-2 text-xs font-medium text-ink-muted"
                >
                  <span className="btn-spinner" aria-hidden="true" />
                  Subiendo cartel…
                </p>
              )}
              {!posterUploading && posters.length === 0 && (
                <p className="mt-2 text-sm text-ink-muted">
                  Todavía no hay cartel para este mercado.
                </p>
              )}
            </div>
          </div>

          <div
            className="space-y-4 border-t border-line/70 pt-6"
            aria-busy={photoUploading || reordering}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h3 className="font-title text-xl font-medium text-walnut-deep">Fotos</h3>
                <p className="mt-1 text-sm text-ink-muted">
                  Añade fotos del puesto, los productos o el ambiente del mercado.
                </p>
              </div>
              {photos.length > 0 && (
                <p className="text-xs text-ink-subtle">
                  {photos.length} foto{photos.length === 1 ? '' : 's'}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="market-photo-upload" className="field-label">
                Subir fotos
              </label>
              <input
                ref={photoInputRef}
                id="market-photo-upload"
                type="file"
                accept="image/*"
                multiple
                onChange={onPhotosSelected}
                disabled={mediaBusy}
                aria-describedby="market-photos-help"
                className="block w-full cursor-pointer rounded-xl border border-dashed border-line-strong bg-surface-low p-3 text-sm text-ink-muted file:mr-4 file:cursor-pointer file:rounded-full file:border-0 file:bg-leather file:px-4 file:py-2 file:text-sm file:font-semibold file:text-cream hover:border-leather hover:file:bg-walnut-deep disabled:cursor-not-allowed disabled:opacity-60"
              />
              <p id="market-photos-help" className="mt-2 text-xs text-ink-muted">
                Puedes seleccionar varias a la vez. Se subirán en el orden en que las elijas.
              </p>
              {photoUploading && (
                <p
                  role="status"
                  aria-live="polite"
                  className="mt-2 flex items-center gap-2 text-xs font-medium text-ink-muted"
                >
                  <span className="btn-spinner" aria-hidden="true" />
                  Subiendo {pendingPhotos} foto{pendingPhotos === 1 ? '' : 's'}…
                </p>
              )}
            </div>

            {photos.length === 0 && !photoUploading ? (
              <div className="rounded-xl border border-dashed border-line-strong bg-surface-low px-4 py-8 text-center">
                <p className="font-medium text-walnut-deep">Aún no hay fotos.</p>
                <p className="mt-1 text-sm text-ink-muted">
                  Sube la primera para empezar la galería.
                </p>
              </div>
            ) : (
              <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {photos.map((photo, index) => (
                  <li key={photo.id} className="min-w-0">
                    <div className="relative">
                      <span className="skeleton-media block aspect-square w-full overflow-hidden rounded-xl border border-line">
                        <span className="skeleton skeleton-media__placeholder" aria-hidden="true" />
                        <img
                          src={photo.url}
                          alt={photo.altText || `Foto ${index + 1} del mercado en ${placeLabel}`}
                          loading="lazy"
                          className="skeleton-media__img"
                          onLoad={(event) =>
                            event.currentTarget.parentElement?.classList.add('is-loaded')
                          }
                          onError={(event) =>
                            event.currentTarget.parentElement?.classList.add('is-loaded')
                          }
                        />
                      </span>
                      <span
                        className="absolute left-2 top-2 rounded-full bg-walnut-deep/85 px-2 py-0.5 text-[10px] font-semibold text-cream"
                        aria-hidden="true"
                      >
                        {index + 1}
                      </span>
                    </div>
                    <div className="mt-2 flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          void movePhoto(photo.id, -1);
                        }}
                        disabled={mediaBusy || index === 0}
                        aria-label={`Mover la foto ${index + 1} a la izquierda`}
                        className="btn btn-neutral btn-sm min-h-11 flex-1 px-2"
                      >
                        <span aria-hidden="true">←</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void movePhoto(photo.id, 1);
                        }}
                        disabled={mediaBusy || index === photos.length - 1}
                        aria-label={`Mover la foto ${index + 1} a la derecha`}
                        className="btn btn-neutral btn-sm min-h-11 flex-1 px-2"
                      >
                        <span aria-hidden="true">→</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void deleteImage(photo);
                      }}
                      disabled={mediaBusy}
                      className="btn btn-danger-soft btn-sm mt-1.5 min-h-11 w-full"
                    >
                      {busyImageId === photo.id ? 'Eliminando…' : 'Eliminar'}
                      <span className="sr-only"> la foto {index + 1}</span>
                    </button>
                  </li>
                ))}
                {Array.from({ length: pendingPhotos }, (_, index) => (
                  <li key={`pending-photo-${index}`} aria-hidden="true">
                    <div className="skeleton aspect-square w-full rounded-xl" />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}
    </form>
  );
}
