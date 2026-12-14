// Aiяǝ · fase V: piezas compartidas (firma del DPI…).
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { PenLine, Eraser, Check } from "lucide-react";
import { type Yo, api, refrescar } from "./datos";
import { useFotos } from "./fase3";
import { Hoja, avisar } from "./componentes";

const TINTA = "#1d1030";

/** Lienzo para firmar con el dedo. Devuelve un PNG transparente recortado a la firma. */
function Lienzo({ alCambiar, lienzo }: { alCambiar: (vacio: boolean) => void; lienzo: React.MutableRefObject<HTMLCanvasElement | null> }) {
  const trazando = useRef(false);
  const ultimo = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const c = lienzo.current; if (!c) return;
    const r = c.getBoundingClientRect(), ppp = Math.min(3, window.devicePixelRatio || 1);
    c.width = Math.round(r.width * ppp); c.height = Math.round(r.height * ppp);
    const x = c.getContext("2d")!; x.scale(ppp, ppp);
    x.lineCap = "round"; x.lineJoin = "round"; x.strokeStyle = TINTA; x.lineWidth = 2.6;
  }, [lienzo]);

  const punto = (e: React.PointerEvent) => { const r = lienzo.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  return <canvas ref={lienzo} aria-label="Zona para firmar" style={{ width: "100%", height: 190, display: "block", touchAction: "none", borderRadius: 16, background: "#fff", boxShadow: "inset 0 0 0 1px rgba(0,0,0,.12)", cursor: "crosshair" }}
    onPointerDown={e => { (e.target as Element).setPointerCapture(e.pointerId); trazando.current = true; ultimo.current = punto(e);
      const x = lienzo.current!.getContext("2d")!; const p = ultimo.current; x.beginPath(); x.arc(p.x, p.y, 1.3, 0, Math.PI * 2); x.fillStyle = TINTA; x.fill(); alCambiar(false); }}
    onPointerMove={e => { if (!trazando.current || !ultimo.current) return; const p = punto(e); const x = lienzo.current!.getContext("2d")!;
      x.beginPath(); x.moveTo(ultimo.current.x, ultimo.current.y); x.lineTo(p.x, p.y); x.stroke(); ultimo.current = p; }}
    onPointerUp={() => { trazando.current = false; ultimo.current = null; }}
    onPointerCancel={() => { trazando.current = false; ultimo.current = null; }} />;
}

function recortar(c: HTMLCanvasElement): Promise<Blob | null> {
  const x = c.getContext("2d")!; const { width: w, height: h } = c;
  const d = x.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) if (d[(y * w + i) * 4 + 3] > 10) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return Promise.resolve(null);
  const m = 12, ax = Math.max(0, x0 - m), ay = Math.max(0, y0 - m);
  const ancho = Math.min(w, x1 + m) - ax, alto = Math.min(h, y1 + m) - ay;
  // Proporción cómoda para el DPI (mín. 3:1) y tamaño acotado.
  const sw = Math.max(ancho, alto * 3), esc = Math.min(1, 1200 / sw);
  const o = document.createElement("canvas"); o.width = Math.max(100, Math.round(sw * esc)); o.height = Math.max(40, Math.round(alto * esc));
  o.getContext("2d")!.drawImage(c, ax, ay, ancho, alto, (o.width - ancho * esc) / 2, 0, ancho * esc, alto * esc);
  return new Promise(ok => o.toBlob(ok, "image/png"));
}

/** Hoja para dibujar (o rehacer) la firma del DPI. */
export function HojaFirma({ abierta, cerrar, obligatoria }: { abierta: boolean; cerrar: () => void; obligatoria?: boolean }) {
  const fotos = useFotos();
  const lienzo = useRef<HTMLCanvasElement | null>(null);
  const [vacio, setVacio] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [clave, setClave] = useState(0);
  useEffect(() => { if (abierta) { setVacio(true); setClave(k => k + 1); } }, [abierta]);

  const guardar = useCallback(async () => {
    if (!lienzo.current) return;
    setOcupado(true);
    try {
      const png = await recortar(lienzo.current);
      if (!png) { avisar("Dibuja tu firma primero"); return; }
      await api("/api/citizen/aire/firma", { method: "POST", body: png, headers: { "Content-Type": "image/png" } });
      navigator.vibrate?.(20);
      avisar("Firma guardada en tu DPI");
      refrescar("/api/citizen/aire/fotos"); cerrar();
    } catch (e) { avisar((e as Error).message); } finally { setOcupado(false); }
  }, [cerrar]);

  return <Hoja abierta={abierta} cerrar={cerrar} titulo={fotos.datos?.firma ? "Cambiar tu firma" : "Firma tu DPI"}>
    <p className="ap-sub" style={{ margin: "-4px 0 14px", fontSize: 14, lineHeight: 1.5 }}>
      {obligatoria ? "Tu DPI aún no tiene firma y es obligatoria. " : ""}Firma con el dedo dentro del recuadro, como en un documento de verdad. Saldrá en tu DPI.</p>
    <Lienzo key={clave} lienzo={lienzo} alCambiar={setVacio} />
    <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
      <button className="ap-btn ap-btn-2" style={{ flex: 1 }} disabled={vacio || ocupado} onClick={() => { setClave(k => k + 1); setVacio(true); }}><Eraser size={18} />Borrar</button>
      <button className="ap-btn" style={{ flex: 1.4 }} disabled={vacio || ocupado} onClick={() => void guardar()}><Check size={18} />{ocupado ? "Guardando…" : "Guardar firma"}</button>
    </div>
    {obligatoria && <button className="ap-btn ap-btn-2" style={{ marginTop: 10, background: "transparent" }} onClick={cerrar}>Ahora no</button>}
  </Hoja>;
}

/**
 * Aviso obligatorio: quien tiene DPI y no ha firmado ve la hoja al abrir la app
 * (puede posponerla, pero vuelve a salir en la siguiente apertura).
 */
export function AvisoFirma({ yo }: { yo: Yo }) {
  const fotos = useFotos();
  const [pospuesta, setPospuesta] = useState(() => sessionStorage.getItem("aire-firma-luego") === "1");
  const [ruta] = useLocation();
  const falta = !!yo.dpi && !!fotos.datos && !fotos.datos.firma;
  const abierta = falta && !pospuesta && !["/dpi", "/ajustes"].includes(ruta);
  return <HojaFirma abierta={abierta} obligatoria cerrar={() => { sessionStorage.setItem("aire-firma-luego", "1"); setPospuesta(true); }} />;
}

/** Tarjeta fija en Inicio mientras falte la firma. */
export function TarjetaFirma({ yo, abrir }: { yo: Yo; abrir: () => void }) {
  const fotos = useFotos();
  if (!yo.dpi || !fotos.datos || fotos.datos.firma) return null;
  return <button className="g ap-tarjeta" onClick={abrir} style={{ display: "flex", gap: 12, alignItems: "center", textAlign: "left", width: "100%",
    boxShadow: "inset 0 0 0 1.5px color-mix(in srgb,var(--aviso) 60%,transparent)" }}>
    <span style={{ width: 40, height: 40, borderRadius: 12, display: "grid", placeItems: "center", background: "color-mix(in srgb,var(--aviso) 16%,transparent)", color: "var(--aviso)", flexShrink: 0 }}><PenLine size={20} /></span>
    <span style={{ flex: 1, minWidth: 0 }}><strong style={{ display: "block" }}>Firma tu DPI</strong><small style={{ color: "var(--tinta-2)" }}>Obligatorio · se hace en 10 segundos</small></span>
  </button>;
}
