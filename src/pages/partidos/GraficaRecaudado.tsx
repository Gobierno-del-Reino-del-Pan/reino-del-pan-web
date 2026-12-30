import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { pd } from "./Donar";

// Gráfica de cómo ha crecido la cuenta de un partido (lo que le llega de las
// donaciones, acumulado día a día). Una sola serie con el color del partido;
// los textos usan el color del texto de la sección (currentColor).

interface Punto { dia: string; entra: number; total: number }

const ALTO = 230;
const M = { arriba: 14, derecha: 14, abajo: 28, izquierda: 64 };

const fecha = (dia: string, largo = false) =>
  new Date(`${dia}T12:00:00Z`).toLocaleDateString("es-ES", largo
    ? { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }
    : { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "");

/** 600.000 → «600 mil», 1.250.000 → «1,25 M». */
function corto(n: number) {
  if (n >= 1e6) return `${(n / 1e6).toLocaleString("es-ES", { maximumFractionDigits: 2 })} M`;
  if (n >= 1e4) return `${Math.round(n / 1e3).toLocaleString("es-ES")} mil`;
  return n.toLocaleString("es-ES");
}

/** Máximo «redondo» del eje y sus marcas (4 tramos). */
function escala(max: number) {
  if (max <= 0) return { tope: 100, marcas: [0, 25, 50, 75, 100] };
  const bruto = max / 4;
  const pot = 10 ** Math.floor(Math.log10(bruto));
  const paso = [1, 2, 2.5, 5, 10].map(k => k * pot).find(p => p >= bruto) ?? 10 * pot;
  const tope = paso * Math.ceil(max / paso);
  const marcas: number[] = [];
  for (let v = 0; v <= tope + 1e-9; v += paso) marcas.push(v);
  return { tope, marcas };
}

export function useRecaudacion(siglas: string, recarga = 0) {
  const [serie, setSerie] = useState<Punto[] | null>(null);
  const [fallo, setFallo] = useState(false);
  useEffect(() => {
    let vivo = true;
    setFallo(false);
    fetch(`/api/electoral/partidos/${encodeURIComponent(siglas)}/recaudacion`)
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j: { serie?: Punto[] }) => { if (vivo) setSerie(Array.isArray(j.serie) ? j.serie : []); })
      .catch(() => { if (vivo) setFallo(true); });
    return () => { vivo = false; };
  }, [siglas, recarga]);
  return { serie, fallo };
}

export default function GraficaRecaudado({ siglas, color, recarga = 0, titulo = "Cómo crece la cuenta del partido" }: {
  siglas: string; color: string; recarga?: number; titulo?: string;
}) {
  const { serie, fallo } = useRecaudacion(siglas, recarga);
  const caja = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(640);
  const [sel, setSel] = useState<number | null>(null);

  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setAncho(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const g = useMemo(() => {
    if (!serie?.length) return null;
    const w = ancho - M.izquierda - M.derecha;
    const h = ALTO - M.arriba - M.abajo;
    const { tope, marcas } = escala(Math.max(...serie.map(p => p.total)));
    const x = (i: number) => M.izquierda + (serie.length === 1 ? w / 2 : (i / (serie.length - 1)) * w);
    const y = (v: number) => M.arriba + h - (v / tope) * h;
    // Escalones: el total se mantiene hasta el día siguiente y sube de golpe.
    let linea = `M${x(0)},${y(serie[0].total)}`;
    serie.forEach((p, i) => { if (i) linea += `H${x(i)}V${y(p.total)}`; });
    const area = `${linea}V${y(0)}H${x(0)}Z`;
    const nx = Math.min(serie.length, ancho < 420 ? 3 : 5);
    const etiquetasX = Array.from({ length: nx }, (_, k) => Math.round((k / Math.max(1, nx - 1)) * (serie.length - 1)));
    return { x, y, linea, area, marcas, etiquetasX: etiquetasX.filter((v, k, a) => a.indexOf(v) === k), fondo: y(0) };
  }, [serie, ancho]);

  if (fallo) return null;
  const ultimo = serie?.[serie.length - 1];
  const hace30 = serie && serie.length > 30 ? serie[serie.length - 31].total : 0;
  const subida30 = ultimo ? ultimo.total - hace30 : 0;
  const dias = serie?.filter(p => p.entra > 0) ?? [];
  const actual = sel !== null && serie ? serie[sel] : null;

  const elegir = (e: PointerEvent<SVGSVGElement>) => {
    if (!serie?.length || !g) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * ancho;
    const w = ancho - M.izquierda - M.derecha;
    setSel(Math.max(0, Math.min(serie.length - 1, Math.round(((px - M.izquierda) / w) * (serie.length - 1)))));
  };
  const teclas = (e: KeyboardEvent<SVGSVGElement>) => {
    if (!serie?.length) return;
    const i = sel ?? serie.length - 1;
    const sig = e.key === "ArrowLeft" ? i - 1 : e.key === "ArrowRight" ? i + 1 : e.key === "Home" ? 0 : e.key === "End" ? serie.length - 1 : null;
    if (sig === null) return;
    e.preventDefault();
    setSel(Math.max(0, Math.min(serie.length - 1, sig)));
  };

  return (
    <figure className="w-full" style={{ margin: 0 }}>
      <figcaption className="mb-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <span className="text-base font-bold">{titulo}</span>
        {ultimo && (
          <span className="text-sm" style={{ opacity: 0.75 }}>
            {subida30 > 0 ? <>+{pd(subida30)} en los últimos 30 días</> : "Sin donaciones en los últimos 30 días"}
          </span>
        )}
      </figcaption>
      <div ref={caja} className="relative w-full" style={{ height: ALTO }}>
        {!g ? (
          <div className="grid h-full place-items-center text-sm" style={{ opacity: 0.6 }} role="status">Cargando la gráfica…</div>
        ) : (
          <>
            <svg width={ancho} height={ALTO} viewBox={`0 0 ${ancho} ${ALTO}`} role="img" tabIndex={0}
              aria-label={`${titulo}: ${pd(ultimo!.total)} recibidos en total. Usa las flechas para recorrer los días.`}
              onPointerMove={elegir} onPointerDown={elegir} onPointerLeave={() => setSel(null)}
              onKeyDown={teclas} onFocus={() => setSel(s => s ?? serie!.length - 1)} onBlur={() => setSel(null)}
              className="rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
              style={{ display: "block", touchAction: "pan-y" }}>
              {g.marcas.map(v => (
                <g key={v}>
                  <line x1={M.izquierda} x2={ancho - M.derecha} y1={g.y(v)} y2={g.y(v)} stroke="currentColor" strokeOpacity={v ? 0.1 : 0.3} />
                  <text x={M.izquierda - 8} y={g.y(v)} dy="0.32em" textAnchor="end" fontSize="11" fill="currentColor" fillOpacity={0.65}
                    style={{ fontVariantNumeric: "tabular-nums" }}>{corto(v)}{v ? " Ᵽ" : ""}</text>
                </g>
              ))}
              {g.etiquetasX.map(i => (
                <text key={i} x={g.x(i)} y={ALTO - 8} fontSize="11" fill="currentColor" fillOpacity={0.65}
                  textAnchor={i === 0 ? "start" : i === serie!.length - 1 ? "end" : "middle"}>{fecha(serie![i].dia)}</text>
              ))}
              <path d={g.area} fill={color} fillOpacity={0.16} />
              <path d={g.linea} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
              {actual && (
                <g pointerEvents="none">
                  <line x1={g.x(sel!)} x2={g.x(sel!)} y1={M.arriba} y2={g.fondo} stroke="currentColor" strokeOpacity={0.35} strokeDasharray="3 3" />
                  <circle cx={g.x(sel!)} cy={g.y(actual.total)} r={5} fill={color} stroke="var(--grafica-fondo, #fff)" strokeWidth={2} />
                </g>
              )}
            </svg>
            {actual && (
              <div className="pointer-events-none absolute rounded-xl px-3 py-2 text-xs shadow-lg"
                style={{
                  left: Math.min(Math.max(g.x(sel!) - 90, 0), ancho - 180), width: 180,
                  // por debajo del punto si está arriba, por encima si está abajo: nunca tapa la línea
                  top: g.y(actual.total) < ALTO / 2 ? g.y(actual.total) + 14 : Math.max(0, g.y(actual.total) - 86),
                  background: "rgba(15,15,20,.92)", color: "#fff", lineHeight: 1.45,
                }}>
                <div style={{ opacity: 0.75 }}>{fecha(actual.dia, true)}</div>
                <div className="text-sm font-bold" style={{ fontVariantNumeric: "tabular-nums" }}>{pd(actual.total)}</div>
                <div style={{ opacity: 0.75 }}>{actual.entra > 0 ? `+${pd(actual.entra)} ese día` : "Sin donaciones ese día"}</div>
              </div>
            )}
          </>
        )}
      </div>
      {dias.length > 0 && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer" style={{ opacity: 0.75 }}>Ver los datos</summary>
          <table className="mt-2 w-full text-left" style={{ fontVariantNumeric: "tabular-nums" }}>
            <caption className="sr-only">Días con donaciones a {siglas}</caption>
            <thead><tr><th className="py-1 pr-4 font-semibold">Día</th><th className="py-1 pr-4 font-semibold">Entró</th><th className="py-1 font-semibold">Total</th></tr></thead>
            <tbody>
              {dias.slice(-30).reverse().map(p => (
                <tr key={p.dia} style={{ borderTop: "1px solid color-mix(in srgb, currentColor 15%, transparent)" }}>
                  <td className="py-1 pr-4">{fecha(p.dia, true)}</td><td className="py-1 pr-4">+{pd(p.entra)}</td><td className="py-1">{pd(p.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </figure>
  );
}
