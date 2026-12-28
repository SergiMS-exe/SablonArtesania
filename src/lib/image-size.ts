import { open } from 'node:fs/promises';
import { join, normalize, sep } from 'node:path';
import { getMediaDir } from './storage.ts';

/**
 * Dimensiones de las fotos del catálogo, leídas de la cabecera del archivo.
 * Sirven para que el catálogo muestre cada foto con su proporción real
 * (sin recortes) y sin saltos de maquetación mientras carga.
 */
export interface ImageSize {
  width: number;
  height: number;
}

const cache = new Map<string, ImageSize | null>();

function candidatePaths(url: string): string[] {
  const clean = decodeURIComponent(url.split('?')[0]);
  if (clean.startsWith('/media/')) {
    const mediaDir = getMediaDir();
    const abs = normalize(join(mediaDir, clean.slice('/media/'.length)));
    return abs.startsWith(mediaDir + sep) ? [abs] : [];
  }
  if (!clean.startsWith('/') || clean.includes('..')) return [];
  // public/ en desarrollo, dist/client/ en la imagen de producción.
  return [join(process.cwd(), 'public', clean), join(process.cwd(), 'dist', 'client', clean)];
}

function parse(buf: Buffer): ImageSize | null {
  // PNG
  if (buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // GIF
  if (buf.length >= 10 && buf.toString('ascii', 0, 3) === 'GIF') {
    return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  }
  // WebP
  if (buf.length >= 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8 ') {
      return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    }
    if (chunk === 'VP8L') {
      const b = buf.readUInt32LE(21);
      return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8X') {
      return { width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 };
    }
  }
  // JPEG: busca el primer marcador SOF
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isSof) return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
      i += 2 + len;
    }
  }
  return null;
}

export async function getImageSize(url: string): Promise<ImageSize | null> {
  if (cache.has(url)) return cache.get(url)!;
  let result: ImageSize | null = null;
  for (const path of candidatePaths(url)) {
    try {
      const fh = await open(path, 'r');
      try {
        const buf = Buffer.alloc(128 * 1024);
        const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
        result = parse(buf.subarray(0, bytesRead));
      } finally {
        await fh.close();
      }
      if (result) break;
    } catch {
      /* no existe en esta ruta: probamos la siguiente */
    }
  }
  if (result && (result.width <= 0 || result.height <= 0)) result = null;
  cache.set(url, result);
  return result;
}

/** Proporción ancho/alto; 3:2 si no se puede leer el archivo. */
export async function getImageRatio(url: string | undefined | null): Promise<number> {
  if (!url) return 1.5;
  const size = await getImageSize(url);
  return size ? size.width / size.height : 1.5;
}
