import { cabo, delante, detras, larga, nudo1, nudo2, type Tramo } from './cordon-trazos.ts';

/** Cordón retorcido: contorno, cuerpo, vueltas de los cabos y brillo. */
function Cuerda({ tramo }: { tramo: Tramo }) {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={tramo.eje} stroke="#6A5039" strokeWidth="6.6" />
      <path d={tramo.eje} stroke="#D8C5A3" strokeWidth="5.4" />
      <path d={tramo.vueltas} stroke="#8D7050" strokeWidth="1.1" />
      <path d={tramo.brillo} stroke="#F6ECD9" strokeWidth="1.2" />
    </g>
  );
}

/**
 * Cordón del que cuelga la etiqueta, en dos capas: una mitad baja por delante
 * del cuero y entra por el agujero; la otra sube por detrás.
 */
export default function Cordon({ lado }: { lado: 'delante' | 'detras' }) {
  return (
    <svg className={`etq__cordon etq__cordon--${lado}`} aria-hidden="true" viewBox="0 -172 60 184">
      {lado === 'detras' ? (
        <Cuerda tramo={detras} />
      ) : (
        <>
          <Cuerda tramo={larga} />
          <Cuerda tramo={delante} />
          {/* Sombra donde el cordón se mete por el agujero */}
          <path d="M29.4 1.5L30 4.5" fill="none" stroke="#2A1A10" strokeOpacity="0.4" strokeWidth="6.6" strokeLinecap="round" />
          <Cuerda tramo={cabo} />
          <Cuerda tramo={nudo2} />
          <Cuerda tramo={nudo1} />
        </>
      )}
    </svg>
  );
}
