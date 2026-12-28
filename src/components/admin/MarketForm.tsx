import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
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

interface PendingPoster {
  file: File;
  previewUrl: string;
}

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const ORD = ['primer', 'segundo', 'tercer', 'cuarto', 'último'];

const DEFAULT_RECURRENCE: MarketRecurrence = 'monthly-day';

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
    'La fecha de «Dejar de repetir» no puede ser anterior a la primera fecha.',
  invalid_recurrence_until: 'La fecha de «Dejar de repetir» no es válida.',
  market_already_exists: 'Ya existe un mercado en ese lugar con esas fechas.',
  bad_json: 'No se pudieron leer los datos del formulario. Inténtalo de nuevo.',
  invalid_file_type: 'Formato no admitido. Usa JPG, PNG, WEBP, GIF o AVIF.',
  invalid_file_size: 'Alguna imagen supera el máximo de 5 MB.',
  file_too_large: 'Alguna imagen supera el máximo de 5 MB.',
  invalid_kind: 'El tipo de imagen no es válido.',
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

function apiErrorMessage(code: unknown, fallback: string): string {
  if (typeof code === 'string' && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
  return fallback;
}

function sortByOrder(images: MarketImage[]): MarketImage[] {
  return [...images].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
}

function validateImageFile(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type.toLowerCase())) {
    return `«${file.name}» no tiene un formato admitido. Usa JPG, PNG, WEBP, GIF o AVIF.`;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return `«${file.name}» ocupa más de ${MAX_IMAGE_MB} MB. Elige una imagen más ligera.`;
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

const parseIsoLocal = (value: string) => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
};

const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

const addDays = (date: Date, days: number) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days));

const shortDate = (date: Date) =>
  `${DIAS[date.getUTCDay()]} ${date.getUTCDate()} de ${MESES[date.getUTCMonth()]}`;

function datesForRule(rule: MarketRecurrence, date: Date, count = 3): Date[] {
  if (rule === 'none') return [date];
  if (rule === 'weekly') {
    return Array.from({ length: count }, (_, i) => addDays(date, 7 * i));
  }
  if (rule === 'biweekly') {
    return Array.from({ length: count }, (_, i) => addDays(date, 14 * i));
  }

  const anchorDay = date.getUTCDate();
  const anchorMonthDim = daysInMonth(date.getUTCFullYear(), date.getUTCMonth());
  const isLast = anchorDay + 7 > anchorMonthDim;
  const ordinal = Math.floor((anchorDay - 1) / 7);
  const weekday = date.getUTCDay();

  return Array.from({ length: count }, (_, i) => {
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + i;
    const base = new Date(Date.UTC(year, month, 1));
    const y = base.getUTCFullYear();
    const m = base.getUTCMonth();
    const dim = daysInMonth(y, m);

    if (rule === 'monthly-day') {
      return new Date(Date.UTC(y, m, Math.min(anchorDay, dim)));
    }

    const firstWeekday = new Date(Date.UTC(y, m, 1)).getUTCDay();
    const firstOccurrence = 1 + ((weekday - firstWeekday + 7) % 7);
    const day = isLast
      ? firstOccurrence + 7 * Math.floor((dim - firstOccurrence) / 7)
      : firstOccurrence + ordinal * 7;
    return new Date(Date.UTC(y, m, Math.min(day, dim)));
  });
}

function ruleText(rule: MarketRecurrence, date: Date): string {
  const weekday = DIAS[date.getUTCDay()];
  const plural = /s$/.test(weekday) ? weekday : `${weekday}s`;
  if (rule === 'weekly') return `Todos los ${plural}`;
  if (rule === 'biweekly') return `Un ${weekday} sí y otro no`;
  if (rule === 'monthly-day') return `El día ${date.getUTCDate()} de cada mes`;
  if (rule === 'monthly-nth-weekday') {
    const dim = daysInMonth(date.getUTCFullYear(), date.getUTCMonth());
    const isLast = date.getUTCDate() + 7 > dim;
    const ordinal = Math.floor((date.getUTCDate() - 1) / 7);
    return `El ${ORD[isLast ? 4 : ordinal]} ${weekday} de cada mes`;
  }
  return 'No, solo ese día';
}

export default function MarketForm({ initial }: Props) {
  const isEdit = !!initial?.id;

  const [location, setLocation] = useState(initial?.location ?? '');
  const [recurrence, setRecurrence] = useState<MarketRecurrence>(() =>
    initial && isMarketRecurrence(initial.recurrence) ? initial.recurrence : DEFAULT_RECURRENCE,
  );
  const [startDate, setStartDate] = useState(
    initial && isValidIsoDate(initial.startDate) ? initial.startDate.slice(0, 10) : '',
  );
  const [endDate, setEndDate] = useState(
    initial && isValidIsoDate(initial.endDate) ? initial.endDate.slice(0, 10) : '',
  );
  const [recurrenceUntil, setRecurrenceUntil] = useState(
    initial && isValidIsoDate(initial.recurrenceUntil) ? initial.recurrenceUntil.slice(0, 10) : '',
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
  const [pendingPoster, setPendingPoster] = useState<PendingPoster | null>(null);

  const [saving, setSaving] = useState(false);
  const [deletingMarket, setDeletingMarket] = useState(false);
  const [saved, setSaved] = useState(false);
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
  const pendingPosterRef = useRef<PendingPoster | null>(null);

  useEffect(() => {
    pendingPosterRef.current = pendingPoster;
  }, [pendingPoster]);

  useEffect(() => {
    return () => {
      if (pendingPosterRef.current) URL.revokeObjectURL(pendingPosterRef.current.previewUrl);
    };
  }, []);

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

  const validDate = isValidIsoDate(startDate) ? parseIsoLocal(startDate) : null;
  const tagDay = validDate ? DIAS[validDate.getUTCDay()] : '';
  const tagNum = validDate ? validDate.getUTCDate() : '';
  const tagMonth = validDate ? MESES[validDate.getUTCMonth()] : '';

  const ruleOptions: MarketRecurrence[] = [
    'monthly-nth-weekday',
    'monthly-day',
    'weekly',
    'biweekly',
    'none',
  ].filter((r) => r !== 'none' || validDate !== null) as MarketRecurrence[];

  const recurrencePreview = !isRecurring
    ? 'Se celebra solo ese día.'
    : 'La fecha indica el primer día del mercado; a partir de ahí se calcula la repetición.';

  function touch() {
    setSaved(false);
  }

  function buildPayload() {
    const start = startDate.slice(0, 10);
    const until = recurrenceUntil.trim() ? recurrenceUntil.slice(0, 10) : null;
    const end = isRecurring ? start : (endDate.trim() ? endDate.slice(0, 10) : start);
    return {
      location: location.trim(),
      startDate: start,
      endDate: end,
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

    if (!startDate.trim()) return 'Indica la primera fecha del mercado.';
    if (!isValidIsoDate(startDate)) return 'Fecha no válida.';

    if (isRecurring) {
      if (recurrenceUntil.trim()) {
        if (!isValidIsoDate(recurrenceUntil)) return 'La fecha de «Dejar de repetir» no es válida.';
        if (recurrenceUntil < startDate) {
          return 'La fecha de «Dejar de repetir» no puede ser anterior a la primera fecha.';
        }
      }
    } else if (endDate.trim()) {
      if (!isValidIsoDate(endDate)) return 'La fecha de fin no es válida.';
      if (endDate < startDate) return 'La fecha de fin no puede ser anterior a la fecha de inicio.';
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
          const newId = data.id;
          if (pendingPoster) {
            const fd = new FormData();
            fd.append('images', pendingPoster.file);
            fd.append('kind', 'poster');
            await fetch(`/api/admin/markets/${newId}/images`, {
              method: 'POST',
              body: fd,
            }).catch(() => {});
          }
          window.location.href = `/admin/mercados/${newId}?creado=1`;
          return;
        }
        setMessage({
          kind: 'err',
          text: 'El mercado se creó, pero no se pudo abrir su ficha. Vuelve a la lista para encontrarlo.',
        });
        return;
      }

      setSaved(true);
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
          text: apiErrorMessage(data?.error, 'No se pudo eliminar el mercado. Inténtalo de nuevo.'),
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
    if (!initial?.id || selected.length === 0) {
      if (kind === 'poster' && selected.length > 0) {
        const file = selected[0];
        const validationError = validateImageFile(file);
        if (validationError) {
          setMessage({ kind: 'err', text: validationError });
          return;
        }
        if (pendingPoster) URL.revokeObjectURL(pendingPoster.previewUrl);
        setPendingPoster({ file, previewUrl: URL.createObjectURL(file) });
      }
      return;
    }

    const files = kind === 'poster' ? selected.slice(0, 1) : selected;
    if (kind === 'poster') {
      const validationError = validateImageFile(files[0]);
      if (validationError) {
        setMediaMessage({ kind: 'err', text: validationError });
        resetInput(posterInputRef);
        return;
      }
    } else {
      for (const file of files) {
        const validationError = validateImageFile(file);
        if (validationError) {
          setMediaMessage({ kind: 'err', text: validationError });
          resetInput(photoInputRef);
          return;
        }
      }
    }

    const inputRef = kind === 'poster' ? posterInputRef : photoInputRef;
    setMediaMessage(null);
    if (kind === 'poster') setPosterUploading(true);
    else {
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
      if (kind === 'poster') setPosterUploading(false);
      else {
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

  function removePendingPoster() {
    if (pendingPoster) URL.revokeObjectURL(pendingPoster.previewUrl);
    setPendingPoster(null);
  }

  async function deleteImage(image: MarketImage) {
    const isPoster = image.kind === 'poster';
    if (!confirm(isPoster ? '¿Quitar el cartel?' : '¿Quitar esta foto?')) return;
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
              ? 'No se pudo quitar el cartel. Inténtalo de nuevo.'
              : 'No se pudo quitar la foto. Inténtalo de nuevo.',
          ),
        });
        return;
      }
      setImages((previous) => previous.filter((item) => item.id !== image.id));
      setMediaMessage({
        kind: 'ok',
        text: isPoster ? 'Cartel quitado.' : 'Foto quitada.',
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
          setImages(snapshot);
          setMediaMessage({
            kind: 'err',
            text: 'No se pudo cambiar el orden de las fotos. Inténtalo de nuevo.',
          });
          return;
        }
      }
    } finally {
      setReordering(false);
    }
  }

  const posterUrl = posters[0]?.url ?? pendingPoster?.previewUrl ?? null;
  const submitLabel = saved
    ? 'Guardado'
    : saving
      ? isEdit
        ? 'Guardando…'
        : 'Creando…'
      : 'Guardar';

  return (
    <>
      <h1 className="panel-title">{location.trim() || 'Nuevo mercado'}</h1>

      {message && (
        <div
          ref={messageRef}
          role={message.kind === 'err' ? 'alert' : 'status'}
          aria-live="polite"
          className={`alert ${message.kind === 'ok' ? 'alert-success' : 'alert-danger'}`}
          style={{ marginTop: 20 }}
        >
          {message.text}
        </div>
      )}

      <div className="form-layout">
        <form className="editor-form" onSubmit={handleSubmit} noValidate>
          <div>
            <label htmlFor="market-location" className="p-label">
              ¿Dónde es?
            </label>
            <input
              id="market-location"
              type="text"
              value={location}
              onChange={(event) => {
                setLocation(event.target.value);
                touch();
              }}
              maxLength={255}
              required
              autoComplete="off"
              className="p-input"
            />
          </div>

          <div className="date-input-wrap">
            <label htmlFor="market-start-date" className="p-label">
              ¿Qué día vais por primera vez?
            </label>
            <input
              id="market-start-date"
              type="date"
              value={startDate}
              onChange={(event) => {
                setStartDate(event.target.value);
                if (!endDate) setEndDate(event.target.value);
                touch();
              }}
              required
              className="p-input"
            />
          </div>

          <fieldset className="editor-fieldset editor-fieldset--plain">
            <legend>¿Se repite?</legend>
            {!validDate ? (
              <p className="p-hint" style={{ marginTop: 0 }}>
                Elige la fecha para ver las opciones de repetición.
              </p>
            ) : (
              <>
                <div className="market-rule-list">
                  {ruleOptions.map((rule) => {
                    const dates = datesForRule(rule, validDate);
                    const activeRule = recurrence === rule;
                    return (
                      <label
                        key={rule}
                        className={`market-rule${activeRule ? ' is-active' : ''}`}
                      >
                        <input
                          type="radio"
                          name="repite"
                          value={rule}
                          checked={activeRule}
                          onChange={() => {
                            setRecurrence(rule);
                            touch();
                          }}
                        />
                        <span>
                          <strong>{ruleText(rule, validDate)}</strong>
                          <small>{dates.map(shortDate).join(', ')}</small>
                        </span>
                      </label>
                    );
                  })}
                </div>
                <p className="p-hint">{recurrencePreview}</p>
              </>
            )}
          </fieldset>

          <div style={{ maxWidth: 340 }}>
            <label htmlFor="market-schedule" className="p-label">
              Horario
            </label>
            <input
              id="market-schedule"
              type="text"
              value={schedule}
              onChange={(event) => {
                setSchedule(event.target.value);
                touch();
              }}
              maxLength={255}
              required
              placeholder="11:00 a 15:00"
              className="p-input"
            />
          </div>

          <div>
            <span className="p-label">Cartel</span>
            <label className="upload-label">
              {posterUrl ? 'Cambiar cartel' : 'Elegir una foto del cartel'}
              <input
                ref={posterInputRef}
                type="file"
                accept="image/*"
                onChange={onPosterSelected}
                disabled={mediaBusy || saving}
                aria-label="Elegir una foto del cartel"
              />
            </label>
            <p className="p-hint">JPG, PNG, WEBP, GIF o AVIF. Máximo 5 MB.</p>
            {posterUploading && (
              <p className="p-hint" role="status" aria-live="polite">
                Subiendo cartel…
              </p>
            )}
            {posterUrl && (
              <div className="poster-preview">
                <img
                  src={posterUrl}
                  alt={`Cartel del mercado en ${placeLabel}`}
                />
                {isEdit ? (
                  <button
                    type="button"
                    className="btn btn-danger-text"
                    style={{ minHeight: 44, marginTop: 8 }}
                    onClick={() => {
                      const poster = posters[0];
                      if (poster) void deleteImage(poster);
                    }}
                    disabled={mediaBusy}
                  >
                    {busyImageId === posters[0]?.id ? 'Quitando…' : 'Quitar cartel'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-danger-text"
                    style={{ minHeight: 44, marginTop: 8 }}
                    onClick={removePendingPoster}
                    disabled={saving}
                  >
                    Quitar cartel
                  </button>
                )}
              </div>
            )}
          </div>

          <label className="toggle-check">
            <input
              type="checkbox"
              checked={active}
              onChange={(event) => {
                setActive(event.target.checked);
                touch();
              }}
            />
            Se ve en la web
          </label>

          <details className="p-details">
            <summary>Añadir más detalles</summary>
            <div style={{ marginTop: 12 }}>
              <label htmlFor="market-instagram" className="p-label">
                Enlace de Instagram del mercado
              </label>
              <input
                id="market-instagram"
                type="url"
                value={instagramUrl}
                onChange={(event) => {
                  setInstagramUrl(event.target.value);
                  touch();
                }}
                placeholder="https://instagram.com/..."
                className="p-input"
              />
            </div>

            {isRecurring ? (
              <div style={{ marginTop: 24, maxWidth: 340 }}>
                <label htmlFor="market-recurrence-until" className="p-label">
                  Dejar de repetir después del día
                </label>
                <input
                  id="market-recurrence-until"
                  type="date"
                  value={recurrenceUntil}
                  onChange={(event) => {
                    setRecurrenceUntil(event.target.value);
                    touch();
                  }}
                  className="p-input"
                />
              </div>
            ) : (
              <div style={{ marginTop: 24, maxWidth: 340 }}>
                <label htmlFor="market-end-date" className="p-label">
                  Último día (opcional)
                </label>
                <input
                  id="market-end-date"
                  type="date"
                  value={endDate}
                  onChange={(event) => {
                    setEndDate(event.target.value);
                    touch();
                  }}
                  className="p-input"
                />
              </div>
            )}

            <div className="form-two-col" style={{ marginTop: 24 }}>
              <div>
                <label htmlFor="market-sort-order" className="p-label">
                  Orden
                </label>
                <input
                  id="market-sort-order"
                  type="number"
                  value={sortOrder}
                  onChange={(event) => {
                    setSortOrder(event.target.value === '' ? 0 : Number(event.target.value));
                    touch();
                  }}
                  step={1}
                  className="p-input"
                />
              </div>
            </div>
          </details>

          <div className="editor-actions">
            <button
              type="submit"
              className="btn btn-berry"
              disabled={saving || deletingMarket}
              aria-busy={saving}
            >
              {saving && <span className="btn-spinner" aria-hidden="true" />}
              {submitLabel}
            </button>
            <a href="/admin/mercados" className="btn btn-white" style={{ minHeight: 58 }}>
              Volver sin guardar
            </a>
          </div>

          {isEdit && (
            <div className="editor-danger">
              <button
                type="button"
                className="btn btn-danger-text"
                style={{ minHeight: 58 }}
                onClick={() => {
                  void deleteMarket();
                }}
                disabled={saving || deletingMarket}
                aria-busy={deletingMarket}
              >
                {deletingMarket && <span className="btn-spinner" aria-hidden="true" />}
                {deletingMarket ? 'Eliminando…' : 'Borrar este mercado'}
              </button>
              <p>
                Un mercado borrado no se puede recuperar. Si solo quieres esconderlo, quita «Se ve
                en la web».
              </p>
            </div>
          )}

          {isEdit && initial && (
            <section className="market-media-section" aria-labelledby="market-media-heading">
              <h2 id="market-media-heading">Fotos del mercado</h2>
              <p className="p-hint">
                Añade fotos del puesto, los productos o el ambiente del mercado. Puedes reordenarlas
                con las flechas.
              </p>

              {mediaMessage && (
                <div
                  ref={mediaMessageRef}
                  role={mediaMessage.kind === 'err' ? 'alert' : 'status'}
                  aria-live="polite"
                  className={`alert ${mediaMessage.kind === 'ok' ? 'alert-success' : 'alert-danger'}`}
                  style={{ marginTop: 14 }}
                >
                  {mediaMessage.text}
                </div>
              )}

              <div style={{ marginTop: 16 }} aria-busy={photoUploading || reordering}>
                <label htmlFor="market-photo-upload" className="p-label">
                  Subir fotos
                </label>
                <label className="upload-label">
                  {photoUploading
                    ? `Subiendo ${pendingPhotos} foto${pendingPhotos === 1 ? '' : 's'}…`
                    : 'Elegir fotos'}
                  <input
                    ref={photoInputRef}
                    id="market-photo-upload"
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={onPhotosSelected}
                    disabled={mediaBusy}
                  />
                </label>

                {photos.length > 0 && (
                  <ul className="market-photo-grid">
                    {photos.map((photo, index) => (
                      <li key={photo.id}>
                        <img
                          src={photo.url}
                          alt={photo.altText || `Foto ${index + 1} del mercado en ${placeLabel}`}
                          loading="lazy"
                        />
                        <div>
                          <button
                            type="button"
                            onClick={() => void movePhoto(photo.id, -1)}
                            disabled={mediaBusy || index === 0}
                            aria-label={`Mover la foto ${index + 1} a la izquierda`}
                          >
                            ←
                          </button>
                          <button
                            type="button"
                            onClick={() => void movePhoto(photo.id, 1)}
                            disabled={mediaBusy || index === photos.length - 1}
                            aria-label={`Mover la foto ${index + 1} a la derecha`}
                          >
                            →
                          </button>
                          <button
                            type="button"
                            className="photo-remove"
                            onClick={() => void deleteImage(photo)}
                            disabled={mediaBusy}
                            aria-label={`Quitar la foto ${index + 1}`}
                          >
                            {busyImageId === photo.id ? 'Quitando…' : 'Quitar'}
                          </button>
                        </div>
                      </li>
                    ))}
                    {Array.from({ length: pendingPhotos }, (_, index) => (
                      <li key={`pending-photo-${index}`} aria-hidden="true">
                        <div className="skeleton" style={{ aspectRatio: '1 / 1' }} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          )}

          {!isEdit && (
            <p className="p-hint">Al crearlo podrás añadir más fotos del mercado.</p>
          )}
        </form>

        <aside className="editor-aside">
          <h2>Así se verá</h2>
          <div className="tostado etiqueta market-tag market-tag--aside">
            <svg
              aria-hidden="true"
              viewBox="0 0 240 254"
              preserveAspectRatio="none"
              className="market-tag__stitch"
            >
              <path className="hilo" d="M69 14H171L218 60V240H22V60Z" strokeLinejoin="round"></path>
            </svg>
            <span className="market-tag__day">{tagDay}</span>
            <span className="market-tag__num">{tagNum}</span>
            <span className="market-tag__month">{tagMonth}</span>
            <span className="market-tag__place">{location.trim() || 'Nuevo mercado'}</span>
            {schedule.trim() && <span className="market-tag__schedule">{schedule}</span>}
          </div>
        </aside>
      </div>
    </>
  );
}
