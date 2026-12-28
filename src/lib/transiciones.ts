/**
 * Nombre de transición de vista de la foto de una pieza. Es el mismo en el catálogo
 * y en la ficha, así la foto pulsada crece hasta su sitio y vuelve al ir atrás.
 * Tiene que ser único en la página y un identificador CSS válido.
 */
export function nombreFotoPieza(slug: string): string {
  return `foto-${slug.toLowerCase().replace(/[^a-z0-9_-]/g, '-')}`;
}
