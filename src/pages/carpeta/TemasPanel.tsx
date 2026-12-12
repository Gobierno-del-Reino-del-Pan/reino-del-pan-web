import { useEffect, useState } from "react";
import { Check, Palette, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  MAX_TEMAS_PROPIOS, TEMAS_PREDEFINIDOS, buscarTema, contraste, nuevoIdTema,
  type EstadoTemas, type TemaCarpeta,
} from "./temas";

const HEX = /^#[0-9a-f]{6}$/i;

function Miniatura({ t }: { t: TemaCarpeta }) {
  const superficie = t.oscuro ? "rgba(255,255,255,.09)" : "rgba(255,255,255,.75)";
  const texto = t.oscuro ? "#f2eff7" : "#29222f";
  return <div className="cp-tema-mini" style={{ background: `radial-gradient(circle at 90% 0%, ${t.acento}44, transparent 60%), ${t.fondo}` }}>
    <i className="a" style={{ background: texto }} /><i className="b" style={{ background: texto }} />
    <i className="c" style={{ background: t.acento }} /><i className="d" style={{ background: superficie }} />
  </div>;
}

function CampoColor({ etiqueta, valor, onCambio }: { etiqueta: string; valor: string; onCambio: (v: string) => void }) {
  const [texto, setTexto] = useState(valor);
  useEffect(() => setTexto(valor), [valor]);
  return <label>
    <span className="cp-label">{etiqueta}</span>
    <span className="cp-color-field">
      <input type="color" value={valor} onChange={e => onCambio(e.target.value)} aria-label={etiqueta} />
      <input type="text" value={texto} maxLength={7} spellCheck={false} aria-label={`${etiqueta} en hexadecimal`}
        onChange={e => { const v = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`; setTexto(v); if (HEX.test(v)) onCambio(v.toLowerCase()); }} />
    </span>
  </label>;
}

type Props = {
  estado: EstadoTemas;
  guardando: boolean;
  mensaje: string;
  onGuardar: (estado: EstadoTemas) => Promise<boolean>;
  onPrevisualizar: (tema: TemaCarpeta | null) => void;
};

/** Galería de temas y editor con vista previa en vivo sobre toda la Carpeta. */
export default function TemasPanel({ estado, guardando, mensaje, onGuardar, onPrevisualizar }: Props) {
  const [borrador, setBorrador] = useState<TemaCarpeta | null>(null);
  const activo = buscarTema(estado, estado.activo);

  // La vista previa se aplica a toda la página mientras se edita, y se retira al salir.
  useEffect(() => { onPrevisualizar(borrador); }, [borrador, onPrevisualizar]);
  useEffect(() => () => onPrevisualizar(null), [onPrevisualizar]);

  const editar = (base: TemaCarpeta, nuevo: boolean) => setBorrador({
    ...base, id: nuevo ? nuevoIdTema() : base.id,
    nombre: nuevo ? (base.id.startsWith("p-") ? `Mi ${base.nombre.toLowerCase()}` : `${base.nombre} 2`).slice(0, 24) : base.nombre,
  });
  const esNuevo = borrador ? !estado.personalizados.some(t => t.id === borrador.id) : false;
  const lleno = estado.personalizados.length >= MAX_TEMAS_PROPIOS;
  const legible = borrador ? contraste(borrador.acento, borrador.fondo) : 21;
  const textoLegible = borrador ? contraste(borrador.oscuro ? "#f2eff7" : "#29222f", borrador.fondo) : 21;

  async function guardarBorrador() {
    if (!borrador || !borrador.nombre.trim()) return;
    const limpio = { ...borrador, nombre: borrador.nombre.trim().slice(0, 24) };
    const personalizados = esNuevo ? [...estado.personalizados, limpio] : estado.personalizados.map(t => t.id === limpio.id ? limpio : t);
    if (await onGuardar({ activo: limpio.id, personalizados })) setBorrador(null);
  }
  async function borrar(t: TemaCarpeta) {
    if (!window.confirm(`¿Borrar el tema «${t.nombre}»?`)) return;
    const personalizados = estado.personalizados.filter(x => x.id !== t.id);
    await onGuardar({ activo: estado.activo === t.id ? TEMAS_PREDEFINIDOS[0].id : estado.activo, personalizados });
  }

  const tarjeta = (t: TemaCarpeta, propio: boolean) => <div key={t.id} style={{ position: "relative" }}>
    <button type="button" className="cp-tema-card" data-active={estado.activo === t.id && !borrador} disabled={guardando}
      onClick={() => { setBorrador(null); if (estado.activo !== t.id) void onGuardar({ ...estado, activo: t.id }); }}
      aria-pressed={estado.activo === t.id} aria-label={`Usar el tema ${t.nombre}`}>
      <Miniatura t={t} />
      <span style={{ display: "grid", gap: 2, minWidth: 0 }}><strong>{t.nombre}</strong><small>{t.oscuro ? "Oscuro" : "Claro"}{propio ? " · Tuyo" : ""}</small></span>
    </button>
    {estado.activo === t.id && !borrador && <span className="cp-tema-check" aria-hidden="true"><Check size={13} /></span>}
    {propio && <button type="button" className="cp-tema-delete" onClick={() => void borrar(t)} aria-label={`Borrar ${t.nombre}`} disabled={guardando}><Trash2 size={13} /></button>}
    {propio && <button type="button" className="cp-tema-delete" style={{ left: 46 }} onClick={() => editar(t, false)} aria-label={`Editar ${t.nombre}`}><Pencil size={13} /></button>}
  </div>;

  return <>
    <p className="cp-sub" style={{ marginBottom: 18 }}>Elige cómo se ve la web del Estado: el tema se aplica en todas las páginas y se guarda en tu cuenta. BetPAN, TVP, PKMN, los mapas, LaLiga, la Policía y el Consorcio mantienen su diseño propio.</p>
    <p className="cp-eyebrow" style={{ marginBottom: 10 }}>Temas del Estado</p>
    <div className="cp-tema-grid">{TEMAS_PREDEFINIDOS.map(t => tarjeta(t, false))}</div>

    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", margin: "26px 0 10px" }}>
      <p className="cp-eyebrow">Mis temas · {estado.personalizados.length}/{MAX_TEMAS_PROPIOS}</p>
      {!borrador && <button type="button" className="cp-btn" disabled={lleno || guardando} onClick={() => editar(activo, true)}><Plus size={15} /> Crear tema</button>}
    </div>
    {estado.personalizados.length ? <div className="cp-tema-grid">{estado.personalizados.map(t => tarjeta(t, true))}</div>
      : !borrador && <p className="cp-notice">Todavía no tienes temas propios. Pulsa «Crear tema» para hacer uno a partir del que tienes puesto.</p>}
    {lleno && !borrador && <p className="cp-notice" style={{ marginTop: 12 }}>Has llegado al máximo de {MAX_TEMAS_PROPIOS} temas. Borra uno para crear otro.</p>}

    {borrador && <div className="cp-glass" style={{ marginTop: 22, padding: "clamp(18px,2.5vw,26px)", borderRadius: 24 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}><Palette size={20} /><strong style={{ fontSize: 16 }}>{esNuevo ? "Nuevo tema" : `Editando «${borrador.nombre}»`}</strong><span className="cp-sub" style={{ marginLeft: "auto" }}>Vista previa en toda la página</span></div>
      <div className="cp-tema-editor">
        <div className="cp-form" style={{ maxWidth: "none" }}>
          <label><span className="cp-label">Nombre</span><input className="cp-input" value={borrador.nombre} maxLength={24} onChange={e => setBorrador({ ...borrador, nombre: e.target.value })} placeholder="Mi tema" /></label>
          <div className="cp-tema-colors">
            <CampoColor etiqueta="Color principal" valor={borrador.acento} onCambio={acento => setBorrador({ ...borrador, acento })} />
            <CampoColor etiqueta="Color de fondo" valor={borrador.fondo} onCambio={fondo => setBorrador({ ...borrador, fondo })} />
          </div>
          <div><span className="cp-label">Modo</span><div className="cp-mode-switch" role="group" aria-label="Modo del tema">
            <button type="button" data-active={!borrador.oscuro} onClick={() => setBorrador({ ...borrador, oscuro: false, fondo: borrador.oscuro ? "#f6f2f8" : borrador.fondo })}>☀️ Claro</button>
            <button type="button" data-active={borrador.oscuro} onClick={() => setBorrador({ ...borrador, oscuro: true, fondo: borrador.oscuro ? borrador.fondo : "#16131c" })}>🌙 Oscuro</button>
          </div></div>
          {(textoLegible < 4.5 || legible < 2) && <p className="cp-notice cp-contrast" role="status">
            {textoLegible < 4.5 ? `El texto se leerá mal sobre este fondo. ${borrador.oscuro ? "Elige un fondo más oscuro o cambia a modo claro." : "Elige un fondo más claro o cambia a modo oscuro."}` : "El color principal casi no se distingue del fondo."}
          </p>}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="button" className="cp-btn" disabled={guardando || !borrador.nombre.trim()} onClick={() => void guardarBorrador()}><Check size={15} /> {guardando ? "Guardando..." : esNuevo ? "Guardar y usar" : "Guardar cambios"}</button>
            <button type="button" className="cp-btn cp-btn-light" disabled={guardando} onClick={() => setBorrador(null)}><X size={15} /> Descartar</button>
          </div>
        </div>
        <div className="cp-tema-preview" style={{ background: borrador.fondo, color: borrador.oscuro ? "#f2eff7" : "#29222f" }} aria-hidden="true">
          <div className="chip" style={{ background: `linear-gradient(120deg, color-mix(in srgb, ${borrador.acento} 62%, black), ${borrador.acento})`, color: "#fff" }}>DPI · ESTADO PANIENSE<b>•••• 4821</b></div>
          <div className="row"><span style={{ background: borrador.acento, color: contraste(borrador.acento, "#ffffff") >= contraste(borrador.acento, "#17131c") ? "#fff" : "#17131c" }}>Mi identidad</span><span style={{ background: borrador.oscuro ? "rgba(255,255,255,.08)" : "rgba(255,255,255,.7)" }}>Registro Civil</span><span style={{ background: borrador.oscuro ? "rgba(255,255,255,.08)" : "rgba(255,255,255,.7)" }}>Rotomi PC</span></div>
        </div>
      </div>
    </div>}
    {mensaje && <p className={`cp-notice ${/no se pudo|error|válid|máximo|existe/i.test(mensaje) ? "cp-danger" : ""}`} role="status" style={{ marginTop: 14 }}>{mensaje}</p>}
  </>;
}
