// Registro Civil en la Sede de Tramitación: actas y certificados de cualquier persona.
import { useEffect, useState } from "react";
import { Baby, Download, HeartHandshake, HeartCrack, ScrollText, UserRound, Users } from "lucide-react";
import BuscadorPersona from "../../components/BuscadorPersona";
import { api, fecha } from "./comun";
import { BASE } from "./firmas";

type Ref = { id: string | null; usuario: string | null };
type Parte = Ref & { nombre: string | null; dpi: string | null; papel?: string };
type Acta = { numero: string; tipo: "nacimiento" | "adopcion" | "matrimonio" | "divorcio"; created_at: string | null; fecha: string | null; region: string | null; referencia: string | null; partes: Parte[] };
type Ficha = {
  persona: { id: string; usuario: string | null; nombre: string | null; dpi: string | null; region: string | null };
  matrimonio: { conyuge: Ref; fecha: string | null } | null;
  hijos: (Ref & { nombre: string | null; tipo: "creado" | "adoptivo"; fecha: string | null })[];
  progenitores: (Ref & { tipo: "creado" | "adoptivo"; fecha: string | null })[];
  actas: Acta[];
};

const TIPO = {
  nacimiento: { t: "Nacimiento", i: Baby },
  adopcion: { t: "Adopción", i: Users },
  matrimonio: { t: "Matrimonio", i: HeartHandshake },
  divorcio: { t: "Divorcio", i: HeartCrack },
} as const;

const nombreRef = (r: Ref | null, alt = "—") => (r?.usuario ? `@${r.usuario}` : r?.id || alt);
const fechaTxt = (s: string | null) => (!s ? null : /^\d{4}-\d{2}-\d{2}/.test(s) ? fecha(s) : s);

export function RegistroCivil({ inicial }: { inicial?: string | null }) {
  const [id, setId] = useState(inicial || "");
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [clave, setClave] = useState(0);
  const [bajando, setBajando] = useState("");
  const [errorPdf, setErrorPdf] = useState("");

  async function descargar(a: Acta) {
    setBajando(a.numero); setErrorPdf("");
    try {
      const r = await fetch(`${BASE}/registro-civil/actas/${encodeURIComponent(a.numero)}/pdf`, { credentials: "same-origin", cache: "no-store" });
      if (!r.ok || !(r.headers.get("content-type") || "").includes("pdf")) {
        const j = await r.json().catch(() => null) as { error?: string } | null;
        throw new Error(j?.error || "No se pudo generar el certificado.");
      }
      const url = URL.createObjectURL(await r.blob());
      const enlace = document.createElement("a"); enlace.href = url; enlace.download = `RegistroCivil_${a.tipo}_${a.numero}.pdf`; enlace.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (e) { setErrorPdf(e instanceof Error ? e.message : "Error"); }
    finally { setBajando(""); }
  }

  useEffect(() => {
    setFicha(null); setError("");
    if (!id) { setCargando(false); return; }
    let vivo = true; setCargando(true);
    const t = setTimeout(() => {
      api<Ficha>(`${BASE}/registro-civil/${encodeURIComponent(id)}`)
        .then(f => { if (vivo) setFicha(f); })
        .catch(e => { if (vivo) setError(e instanceof Error ? e.message : "Error"); })
        .finally(() => { if (vivo) setCargando(false); });
    }, 300);
    return () => { vivo = false; clearTimeout(t); };
  }, [id]);

  const ir = (otro: string | null) => { if (otro) { setId(otro); setClave(c => c + 1); window.scrollTo({ top: 0, behavior: "smooth" }); } };
  const Persona = ({ r, alt }: { r: Ref | null; alt?: string }) => r?.id
    ? <button type="button" className="rc-enlace" onClick={() => ir(r.id)} title="Ver su Registro Civil">{nombreRef(r, alt)}</button>
    : <span>{alt || "—"}</span>;

  return <div className="rg-card">
    <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}><ScrollText size={18} /> Registro Civil</h2>
    <p className="rg-muted" style={{ marginTop: 0 }}>Consulta las actas de nacimiento, adopción, matrimonio y divorcio de cualquier persona y descarga sus certificados. Cada consulta queda registrada con tu nombre.</p>
    <div className="rg-form">
      <label>Persona<BuscadorPersona key={`${inicial || ""}-${clave}`} url={`${BASE}/personas`} valor={id} onCambio={v => setId(v)} /></label>
    </div>
    {cargando && <p className="rg-vacio">Consultando el Registro Civil…</p>}
    {error && <p className="rg-msg mal">{error}</p>}
    {ficha && <>
      <dl className="rg-dl">
        <dt>Persona</dt><dd><b>{ficha.persona.nombre || nombreRef(ficha.persona)}</b>{ficha.persona.dpi ? ` · ${ficha.persona.dpi}` : " · sin DPI verificado"}{ficha.persona.region ? ` · ${ficha.persona.region}` : ""}<br /><small className="rg-muted">{ficha.persona.usuario ? `@${ficha.persona.usuario} · ` : ""}{ficha.persona.id}</small></dd>
        <dt>Estado civil</dt><dd>{ficha.matrimonio ? <>Casado/a con <Persona r={ficha.matrimonio.conyuge} />{ficha.matrimonio.fecha ? ` desde el ${fecha(ficha.matrimonio.fecha)}` : ""}</> : "Sin matrimonio vigente"}</dd>
        <dt>Progenitores</dt><dd>{ficha.progenitores.length ? ficha.progenitores.map((p, i) => <span key={i}>{i > 0 && ", "}<Persona r={p} />{p.tipo === "adoptivo" ? " (adoptivo)" : ""}</span>) : "No constan"}</dd>
        <dt>Hijos</dt><dd>{ficha.hijos.length ? ficha.hijos.map((h, i) => <span key={i}>{i > 0 && ", "}{h.id ? <Persona r={h} alt={h.nombre || undefined} /> : h.nombre || "—"}{h.nombre && h.id ? ` («${h.nombre}»)` : ""}{h.tipo === "adoptivo" ? " (adoptivo)" : ""}</span>) : "No constan"}</dd>
      </dl>
      <h3 style={{ marginTop: 18 }}>Actas inscritas</h3>
      {errorPdf && <p className="rg-msg mal">{errorPdf}</p>}
      {ficha.actas.length === 0 ? <p className="rg-vacio">No tiene actas inscritas en el Registro Civil.</p> : <ul className="rg-lista">
        {ficha.actas.map(a => { const T = TIPO[a.tipo]; const I = T.i; return <li key={a.numero} className="rc-acta">
          <span className="rc-acta-ico" aria-hidden="true"><I size={18} /></span>
          <div className="rc-acta-txt">
            <strong>{T.t} <code className="rg-proc-cod">{a.numero}</code></strong>
            <small>{a.partes.map((p, i) => <span key={i}>{i > 0 && (a.tipo === "matrimonio" || a.tipo === "divorcio" ? " y " : " → ")}{p.nombre || nombreRef(p)}{p.id && p.id !== ficha.persona.id ? <> (<Persona r={p} />)</> : ""}</span>)}</small>
            <small>{[fechaTxt(a.fecha) && `Fecha: ${fechaTxt(a.fecha)}`, a.region, a.referencia && `Ref. ${a.referencia}`, a.created_at && `inscrita el ${fecha(a.created_at)}`].filter(Boolean).join(" · ")}</small>
          </div>
          <button type="button" className="rg-btn rg-btn-sm" disabled={!!bajando} onClick={() => void descargar(a)}><Download size={14} /> {bajando === a.numero ? "Generando…" : "Certificado"}</button>
        </li>; })}
      </ul>}
    </>}
    {!id && !cargando && <p className="rg-vacio" style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "center" }}><UserRound size={16} /> Busca a alguien para ver su Registro Civil.</p>}
  </div>;
}

export const estilosCivil = `
.rc-acta{display:flex;align-items:center;gap:12px;padding:12px;border-radius:14px;border:1px solid var(--tm-line,#eadff0);background:var(--rg-input,#fff)}
.rc-acta-ico{flex:none;display:grid;place-items:center;width:36px;height:36px;border-radius:12px;background:var(--rg-acc-bg,#f1e9f6);color:var(--tm-accent-text,#5b3f66)}
.rc-acta-txt{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.rc-acta-txt small{color:var(--tm-muted,#7a6782);font-size:12.5px;overflow-wrap:anywhere}
.rc-enlace{border:0;background:none;padding:0;font:inherit;color:var(--tm-accent-text,#5b3f66);font-weight:700;cursor:pointer;text-decoration:underline;text-underline-offset:2px}
@media(max-width:560px){.rc-acta{flex-wrap:wrap}.rc-acta .rg-btn{width:100%;justify-content:center}}
`;
