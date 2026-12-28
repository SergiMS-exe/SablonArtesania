/**
 * Lectura de los tokens de movimiento de global.css desde los scripts del navegador.
 * El CSS de producción se minifica (350ms pasa a .35s), así que se aceptan las dos unidades.
 */
const estilo = () => getComputedStyle(document.documentElement);

/** Duración de un token (--dur-*) en milisegundos. */
export function duracion(token: string, porDefecto: number): number {
  const valor = estilo().getPropertyValue(token).trim();
  const numero = parseFloat(valor);
  if (!Number.isFinite(numero)) return porDefecto;
  return /ms$/.test(valor) ? numero : /s$/.test(valor) ? numero * 1000 : porDefecto;
}

/** Curva común de la web (--ease-out). */
export function curva(): string {
  return estilo().getPropertyValue('--ease-out').trim() || 'ease-out';
}

const reducido = typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

/** Con movimiento reducido los cambios son inmediatos. */
export function sinMovimiento(): boolean {
  return !!reducido?.matches;
}
