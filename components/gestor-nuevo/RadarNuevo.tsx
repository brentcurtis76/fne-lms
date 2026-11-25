import React from 'react';

export interface RadarPunto {
  nombre: string;
  /** The server's average, 0 to 100; printed rounded. */
  valor: number;
}

const C = 150;
const R = 100;

/**
 * «Perfil de Transformación» of the new look (redesign, release GC2): one shape over one axis per area, drawn in
 * SVG (no chart library), with each area's name and its rounded value printed beside its point. The caller draws
 * it only with three areas or more, as today. The drawing carries no role and no accessible name (gc2.md N3): the
 * printed names and values are its text.
 */
export function RadarNuevo({ puntos }: { puntos: RadarPunto[] }) {
  const n = puntos.length;
  const pt = (i: number, v: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [C + Math.cos(a) * R * (v / 100), C + Math.sin(a) * R * (v / 100)];
  };
  const poligono = (v: number) => puntos.map((_, i) => pt(i, v).join(',')).join(' ');
  const acotado = (v: number) => Math.min(100, Math.max(0, v));
  return (
    <svg viewBox="0 0 300 290" data-testid="radar-nuevo" className="mx-auto block w-full max-w-[300px] overflow-visible">
      {[25, 50, 75, 100].map((v) => (
        <polygon key={v} points={poligono(v)} fill="none" className="stroke-brand_primary/[.12]" strokeWidth="1" />
      ))}
      {puntos.map((p, i) => {
        const [x, y] = pt(i, 100);
        return <line key={`eje-${i}`} x1={C} y1={C} x2={x} y2={y} className="stroke-brand_primary/[.12]" strokeWidth="1" />;
      })}
      <polygon
        points={puntos.map((p, i) => pt(i, acotado(p.valor)).join(',')).join(' ')}
        className="fill-brand_accent/40 stroke-brand_primary"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {puntos.map((p, i) => {
        const [x, y] = pt(i, acotado(p.valor));
        const [lx, ly] = pt(i, 122);
        return (
          <g key={`punto-${i}`}>
            <circle cx={x} cy={y} r="5" className="fill-brand_primary stroke-white" strokeWidth="2" />
            <text x={lx} y={ly} textAnchor="middle" className="fill-gray-600 text-[11px]">
              {p.nombre}
            </text>
            <text x={lx} y={ly + 14} textAnchor="middle" className="fill-brand_primary text-[11px] font-bold">
              {`${Math.round(p.valor)}%`}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
