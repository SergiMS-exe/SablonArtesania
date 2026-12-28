import type { ReactNode } from 'react';

/**
 * Etiqueta de cuero con pespunte y, opcionalmente, colgada de un cordón.
 * Es la única implementación: la usan el hero, los mercados, el precio de la
 * ficha y el panel (en Astro se renderiza en el servidor, sin JavaScript).
 * El tamaño se ajusta desde fuera con las variables --etq-* (ver global.css).
 */
interface Props {
  tono?: 'tostado' | 'berenjena';
  colgada?: boolean;
  giro?: number;
  className?: string;
  as?: 'div' | 'li';
  children?: ReactNode;
}

export default function Etiqueta({ tono = 'tostado', colgada = false, giro = 0, className, as = 'div', children }: Props) {
  const Tag = as;
  const classes = ['etq', colgada ? 'etq--colgada' : '', className ?? ''].filter(Boolean).join(' ');
  return (
    <Tag className={classes} style={giro ? ({ '--etq-giro': `${giro}deg` } as React.CSSProperties) : undefined}>
      {colgada && (
        <svg className="etq__cuerda" aria-hidden="true" viewBox="0 0 60 170" fill="none">
          <path d="M30 0V80M30 80C12 110 15 148 30 160C45 148 48 110 30 80" stroke="#5B4636" strokeWidth="7" />
          <path
            d="M30 0V80M30 80C12 110 15 148 30 160C45 148 48 110 30 80"
            stroke="#E9DCC6"
            strokeWidth="4"
            strokeDasharray="7 3"
          />
        </svg>
      )}
      <div className="etq__sombra">
        <div className={`etq__cuero ${tono}`}>
          <svg className="etq__pespunte" aria-hidden="true" viewBox="0 0 240 254" preserveAspectRatio="none">
            <path className="hilo" d="M69 14H171L218 60V240H22V60Z" />
          </svg>
          <div className="etq__contenido">{children}</div>
        </div>
      </div>
    </Tag>
  );
}
