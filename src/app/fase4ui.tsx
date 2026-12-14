// Aiяǝ · fase IV: piezas compartidas (renovar en un clic, adjuntos, abrir documentos).
import { useRef, useState } from "react";
import { RefreshCw, Paperclip, Trash2, X, Loader2 } from "lucide-react";
import { api, aFecha, fecha } from "./datos";
import { Hoja, Fila, avisar } from "./componentes";

/** Se puede renovar cuando quedan menos de 2 años (igual que el servidor). */
export const renovable = (caduca?: string | null) => { const f = aFecha(caduca); return !f || f.getTime() - Date.now() < 730 * 864e5; };
const dentroDe10 = () => { const d = new Date(); d.setFullYear(d.getFullYear() + 10); return d.toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit", year: "numeric" }); };

/** Botón «Renovar» con hoja de confirmación. `que` decide la ruta y los textos. */
export function Renovar({ que, caduca, hecho }: { que: "dpi" | "carnet"; caduca?: string | null; hecho: () => void }) {
  const [abierta, setAbierta] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nombre = que === "dpi" ? "el DPI" : "el carnet";
  if (!renovable(caduca)) return <p style={{ fontSize: 12.5, color: "var(--tinta-3)", margin: "10px 4px", lineHeight: 1.5 }}>
    Podrás renovar {nombre} cuando le queden menos de 2 años. Es gratis y al momento.</p>;
  async function renovar() {
    setOcupado(true); setError(null);
    try {
      await api(`/api/citizen/aire/${que}/renovar`, { method: "POST", body: "{}" });
      navigator.vibrate?.([20, 40, 20]); avisar(`${que === "dpi" ? "DPI" : "Carnet"} renovado 10 años`); setAbierta(false); hecho();
    } catch (e) { setError((e as Error).message); } finally { setOcupado(false); }
  }
  return <>
    <button className="ap-btn" style={{ width: "100%", marginTop: 14 }} onClick={() => setAbierta(true)}><RefreshCw size={18} />Renovar {nombre}</button>
    <Hoja abierta={abierta} cerrar={() => setAbierta(false)} titulo={`Renovar ${nombre}`}>
      <div className="g ap-lista" style={{ marginBottom: 14 }}>
        <Fila titulo="Ahora caduca" derecha={fecha(caduca)} flecha={false} />
        <Fila titulo="Tras renovar" derecha={<b style={{ color: "var(--ok)" }}>{dentroDe10()}</b>} flecha={false} />
      </div>
      <p className="ap-sub" style={{ margin: "0 0 14px", fontSize: 14, lineHeight: 1.5 }}>Gratis y al momento. Mantiene el número y los datos; solo cambian la fecha de expedición y la de caducidad.</p>
      {error && <p className="ap-aviso" style={{ color: "var(--mal)" }}>{error}</p>}
      <button className="ap-btn" disabled={ocupado} onClick={() => void renovar()}>{ocupado ? <Loader2 size={18} className="ap-gira" /> : <RefreshCw size={18} />}{ocupado ? "Renovando…" : "Renovar 10 años"}</button>
    </Hoja>
  </>;
}

// ── Adjuntos del Registro General ─────────────────────────────────────────
const MAX = 5, MAX_BYTES = 10 * 1024 * 1024;
const TIPOS = "application/pdf,image/png,image/jpeg,image/webp,text/plain";
type Subida = { clave: string; nombre: string; bytes: number; estado: "subiendo" | "listo" | "error"; id?: string; error?: string };
const tam = (b: number) => b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;

/** Sube cada archivo con una URL firmada y devuelve los IDs para presentar. */
export function Adjuntos({ onChange, onOcupado }: { onChange: (ids: string[]) => void; onOcupado?: (o: boolean) => void }) {
  const [lista, setLista] = useState<Subida[]>([]);
  const input = useRef<HTMLInputElement>(null);
  function actualizar(fn: (l: Subida[]) => Subida[]) {
    setLista(prev => {
      const nueva = fn(prev);
      onChange(nueva.filter(s => s.estado === "listo" && s.id).map(s => s.id!));
      onOcupado?.(nueva.some(s => s.estado === "subiendo"));
      return nueva;
    });
  }
  async function subir(f: File) {
    const clave = `${f.name}-${f.size}-${Math.random()}`;
    if (f.size > MAX_BYTES) { actualizar(l => [...l, { clave, nombre: f.name, bytes: f.size, estado: "error", error: "Más de 10 MB" }]); return; }
    if (!TIPOS.split(",").includes(f.type)) { actualizar(l => [...l, { clave, nombre: f.name, bytes: f.size, estado: "error", error: "Tipo no admitido" }]); return; }
    actualizar(l => [...l, { clave, nombre: f.name, bytes: f.size, estado: "subiendo" }]);
    try {
      const { subida } = await api<{ subida: { id: string; url: string } }>("/api/registro/subidas", { method: "POST", body: JSON.stringify({ nombre: f.name, mime: f.type, bytes: f.size }) });
      const fd = new FormData(); fd.append("cacheControl", "3600"); fd.append("", f);
      const r = await fetch(subida.url, { method: "PUT", body: fd, headers: { "x-upsert": "false" } });
      if (!r.ok) throw new Error(`No se pudo subir (${r.status})`);
      actualizar(l => l.map(s => s.clave === clave ? { ...s, estado: "listo", id: subida.id } : s));
    } catch (e) {
      actualizar(l => l.map(s => s.clave === clave ? { ...s, estado: "error", error: (e as Error).message || "Error al subir" } : s));
    }
  }
  const validos = lista.filter(s => s.estado !== "error").length;
  return <div style={{ margin: "12px 0" }}>
    {lista.length > 0 && <div className="g ap-lista" style={{ marginBottom: 10 }}>
      {lista.map(s => <div key={s.clave} className="ap-fila">
        <span style={{ width: 30, height: 30, borderRadius: 9, display: "grid", placeItems: "center", flexShrink: 0, background: s.estado === "error" ? "var(--mal)" : "rgba(127,127,127,.16)", color: s.estado === "error" ? "#fff" : "var(--tinta-2)" }}>
          {s.estado === "subiendo" ? <Loader2 size={15} className="ap-gira" /> : <Paperclip size={15} />}</span>
        <span className="ap-fila-txt"><b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.nombre}</b>
          <small style={{ color: s.estado === "error" ? "var(--mal)" : "var(--tinta-3)" }}>{s.estado === "subiendo" ? "Subiendo…" : s.estado === "error" ? s.error : tam(s.bytes)}</small></span>
        <button aria-label={`Quitar ${s.nombre}`} disabled={s.estado === "subiendo"} onClick={() => actualizar(l => l.filter(x => x.clave !== s.clave))}
          style={{ background: "none", border: 0, color: "var(--tinta-2)", padding: 8, cursor: "pointer" }}>{s.estado === "error" ? <X size={17} /> : <Trash2 size={17} />}</button>
      </div>)}
    </div>}
    {validos < MAX && <button type="button" className="ap-btn ap-btn-2" style={{ minHeight: 44 }} onClick={() => input.current?.click()}>
      <Paperclip size={17} />Adjuntar documento <small style={{ opacity: .7, fontWeight: 500 }}>({validos}/{MAX})</small></button>}
    <p style={{ fontSize: 12, color: "var(--tinta-3)", margin: "6px 4px 0" }}>PDF, imagen o texto · hasta 10 MB cada uno.</p>
    <input ref={input} type="file" hidden multiple accept={TIPOS}
      onChange={e => { const fs = Array.from(e.currentTarget.files || []).slice(0, Math.max(0, MAX - validos)); e.currentTarget.value = ""; fs.forEach(f => void subir(f)); }} />
  </div>;
}

/** Los documentos se sirven con una URL temporal que hay que pedir antes. */
export async function abrirDocumento(id: string) {
  const ventana = window.open("", "_blank");
  try {
    const r = await api<{ url: string }>(`/api/registro/documentos/${id}`);
    if (ventana) ventana.location.href = r.url; else location.href = r.url;
  } catch (e) { ventana?.close(); avisar((e as Error).message || "No se pudo abrir"); }
}
