// Página pública: comprueba un certificado de la Carpeta por su código (QR del papel).
import { useEffect, useState } from "react";
import { Link, useParams } from "wouter";
import { CircleCheck, CircleX, FileSearch, KeyRound, ShieldCheck } from "lucide-react";
import Header from "../components/Header";
import Footer from "../components/Footer";

type Cert = {
  tipo: string; nombre: string; dpi: string | null; region: string | null; resultado: string;
  anotaciones: number; periodo_meses: number; emitido: string; caduca: string; vigente: boolean;
};
type Justificante = {
  tipo: "justificante"; csv: string; numero: string; presentado: string; asunto: string; estado: string;
  procedimiento: { codigo: string; nombre: string | null }; interesado: { nombre: string; dpi: string | null };
  documentos: { nombre: string; bytes: number; sha256: string }[]; huella: string;
};
type Noti = {
  tipo: "notificacion"; clase?: "notificacion" | "requerimiento" | "resolucion"; plazo_hasta?: string | null; documentos?: { nombre: string; bytes: number; sha256: string }[]; csv: string; expediente: string | null; titulo: string;
  destinatario: { nombre: string; dpi: string | null }; emitida: string; notificada: string | null;
  firmante: { nombre: string; cargo: string; huella: string; creada: string; revocada: string | null } | null;
  firma_valida: boolean; pdf_sha256: string;
  comprobacion: { algoritmo: string; clave_publica_spki_b64: string; contenido_firmado: string; firma_b64: string } | null;
};
type Firma = {
  tipo: "firma"; csv: string; documento: string; bytes: number | null; sha256: string; firmada: string;
  firmante: { nombre: string; dpi: string | null };
  certificado: { serie: string; huella: string; emitido: string; caduca: string; revocado: string | null; vigenteAlFirmar: boolean } | null;
  firma_valida: boolean; comprobacion: { algoritmo: string; jwk: JsonWebKey; firma_b64: string } | null;
};
const b64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, "0")).join("");
const fechaHora = (s: string) => new Intl.DateTimeFormat("es-ES", { dateStyle: "long", timeStyle: "short" }).format(new Date(s));

/** Comprueba la firma Ed25519 en el propio navegador (sin fiarse del servidor). */
async function firmaEnNavegador(c: NonNullable<Noti["comprobacion"]>): Promise<boolean | null> {
  try {
    const clave = await crypto.subtle.importKey("spki", b64(c.clave_publica_spki_b64), { name: "Ed25519" }, false, ["verify"]);
    return await crypto.subtle.verify({ name: "Ed25519" }, clave, b64(c.firma_b64), new TextEncoder().encode(c.contenido_firmado));
  } catch { return null; }
}

function ResultadoNotificacion({ n }: { n: Noti }) {
  const [local, setLocal] = useState<boolean | null | undefined>(undefined);
  const [archivo, setArchivo] = useState<{ nombre: string; igual: boolean } | null>(null);
  useEffect(() => { if (n.comprobacion) void firmaEnNavegador(n.comprobacion).then(setLocal); else setLocal(null); }, [n]);
  async function compararPdf(f?: File) {
    if (!f) return;
    const h = hex(await crypto.subtle.digest("SHA-256", await f.arrayBuffer()));
    setArchivo({ nombre: f.name, igual: h === n.pdf_sha256 });
  }
  const valida = n.firma_valida && local !== false;
  return <div className={`vf-res ${valida ? "ok" : "mal"}`} role="status">
    <div className="vf-res-top">{valida ? <CircleCheck size={22} /> : <CircleX size={22} />}{valida ? "Notificación auténtica con firma válida" : "La firma NO es válida"}</div>
    <dl className="vf-datos">
      <dt>Documento</dt><dd>{n.clase === "requerimiento" ? "Requerimiento de subsanación" : n.clase === "resolucion" ? "Resolución" : "Notificación oficial"}</dd>
      <dt>Asunto</dt><dd>{n.titulo}</dd>
      {n.expediente && <><dt>Expediente</dt><dd>{n.expediente}</dd></>}
      <dt>Destinatario</dt><dd>{n.destinatario.nombre}{n.destinatario.dpi ? ` · DPI ${n.destinatario.dpi}` : ""}</dd>
      <dt>Firmada</dt><dd>{fechaHora(n.emitida)}</dd>
      {n.plazo_hasta && <><dt>Plazo</dt><dd>Hasta el {fechaHora(n.plazo_hasta)}</dd></>}
      {!!n.documentos?.length && <><dt>Adjuntos</dt><dd>{n.documentos.map(d => <span key={d.sha256} style={{ display: "block" }}><b>{d.nombre}</b> <code className="vf-code">{d.sha256}</code></span>)}</dd></>}
      <dt>Notificada</dt><dd>{n.notificada ? `Abierta por el destinatario el ${fechaHora(n.notificada)}` : "El destinatario aún no la ha abierto"}</dd>
      {n.firmante && <><dt>Firmante</dt><dd><b>{n.firmante.nombre}</b> · {n.firmante.cargo}</dd>
        <dt>Huella de la clave</dt><dd><code className="vf-code">{n.firmante.huella.match(/.{1,16}/g)!.join(" ")}</code></dd>
        <dt>Estado de la clave</dt><dd>{n.firmante.revocada ? `Revocada el ${fechaHora(n.firmante.revocada)}${new Date(n.firmante.revocada) > new Date(n.emitida) ? " (después de firmar: este documento sigue siendo válido)" : ""}` : `Activa desde ${fechaHora(n.firmante.creada)}`}</dd></>}
      <dt>Comprobado</dt><dd>{n.firma_valida ? "✔ por el servidor" : "✘ por el servidor"} · {local === undefined ? "comprobando en tu navegador…" : local === null ? "tu navegador no permite comprobar Ed25519" : local ? "✔ también en tu navegador" : "✘ en tu navegador"}</dd>
    </dl>
    <label className="vf-subir"><FileSearch size={16} /> ¿Tienes el PDF? Compruébalo aquí para ver que no se ha modificado
      <input type="file" accept="application/pdf" onChange={e => void compararPdf(e.currentTarget.files?.[0])} /></label>
    {archivo && <p className={`vf-pdf ${archivo.igual ? "ok" : "mal"}`}>{archivo.igual ? `✔ «${archivo.nombre}» es exactamente el documento firmado.` : `✘ «${archivo.nombre}» no coincide con el documento original: puede estar modificado o ser otro archivo.`}</p>}
    {n.comprobacion && <details className="vf-tecnico"><summary><KeyRound size={14} /> Datos técnicos para comprobarlo por tu cuenta</summary>
      <p>Algoritmo: {n.comprobacion.algoritmo}. Clave pública (SPKI, base64):</p><code className="vf-code">{n.comprobacion.clave_publica_spki_b64}</code>
      <p>Firma (base64):</p><code className="vf-code">{n.comprobacion.firma_b64}</code>
      <p>Contenido firmado (texto exacto, UTF-8):</p><code className="vf-code">{n.comprobacion.contenido_firmado}</code>
      <p>SHA-256 del PDF: <code className="vf-code">{n.pdf_sha256}</code></p>
    </details>}
  </div>;
}

function ResultadoJustificante({ j }: { j: Justificante }) {
  const [archivo, setArchivo] = useState<{ nombre: string; doc: string | null } | null>(null);
  async function comparar(f?: File) {
    if (!f) return;
    const h = hex(await crypto.subtle.digest("SHA-256", await f.arrayBuffer()));
    setArchivo({ nombre: f.name, doc: j.documentos.find(d => d.sha256 === h)?.nombre || null });
  }
  return <div className="vf-res ok" role="status">
    <div className="vf-res-top"><CircleCheck size={22} /> Asiento auténtico del Registro General</div>
    <dl className="vf-datos">
      <dt>Nº de registro</dt><dd><b>{j.numero}</b></dd>
      <dt>Presentado</dt><dd>{fechaHora(j.presentado)}</dd>
      <dt>Interesado</dt><dd>{j.interesado.nombre}{j.interesado.dpi ? ` · DPI ${j.interesado.dpi}` : ""}</dd>
      <dt>Procedimiento</dt><dd>{j.procedimiento.codigo}{j.procedimiento.nombre ? ` · ${j.procedimiento.nombre}` : ""}</dd>
      <dt>Asunto</dt><dd>{j.asunto}</dd>
      <dt>Estado actual</dt><dd>{j.estado}</dd>
      {j.documentos.length > 0 && <><dt>Documentos</dt><dd>{j.documentos.map(d => <span key={d.sha256} style={{ display: "block" }}><b>{d.nombre}</b> <code className="vf-code">{d.sha256}</code></span>)}</dd></>}
      <dt>Huella del asiento</dt><dd><code className="vf-code">{j.huella}</code></dd>
    </dl>
    {j.documentos.length > 0 && <label className="vf-subir"><FileSearch size={16} /> ¿Tienes uno de los documentos presentados? Compruébalo aquí
      <input type="file" onChange={e => void comparar(e.currentTarget.files?.[0])} /></label>}
    {archivo && <p className={`vf-pdf ${archivo.doc ? "ok" : "mal"}`}>{archivo.doc ? `✔ «${archivo.nombre}» es exactamente el documento «${archivo.doc}» presentado.` : `✘ «${archivo.nombre}» no coincide con ningún documento de este asiento.`}</p>}
    <p className="vf-pdf" style={{ color: "var(--tm-ink, #3a2d42)", fontWeight: 500 }}>Compara la huella del asiento con la que aparece en tu justificante PDF: si coinciden, el justificante no se ha modificado.</p>
  </div>;
}

/** Firma hecha con el certificado digital de Aiяǝ: se comprueba también en el navegador. */
function ResultadoFirma({ f }: { f: Firma }) {
  const [enNavegador, setEnNavegador] = useState<boolean | null>(null);
  const [archivo, setArchivo] = useState<{ nombre: string; igual: boolean } | null>(null);
  useEffect(() => {
    if (!f.comprobacion) return;
    void (async () => {
      try {
        const k = await crypto.subtle.importKey("jwk", f.comprobacion!.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
        const datos = new Uint8Array(f.sha256.match(/../g)!.map(x => parseInt(x, 16)));
        setEnNavegador(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k, b64(f.comprobacion!.firma_b64), datos));
      } catch { setEnNavegador(null); }
    })();
  }, [f]);
  async function comparar(a?: File) {
    if (!a) return;
    setArchivo({ nombre: a.name, igual: hex(await crypto.subtle.digest("SHA-256", await a.arrayBuffer())) === f.sha256 });
  }
  const ok = f.firma_valida && f.certificado?.vigenteAlFirmar;
  return <div className={`vf-res ${ok ? "ok" : "mal"}`} role="status">
    <div className="vf-res-top">{ok ? <CircleCheck size={22} /> : <CircleX size={22} />}{ok ? "Firma electrónica válida" : "La firma no es válida"}</div>
    <dl className="vf-datos">
      <dt>Documento</dt><dd><b>{f.documento}</b>{f.bytes != null ? ` · ${f.bytes.toLocaleString("es-ES")} bytes` : ""}</dd>
      <dt>Firmado por</dt><dd>{f.firmante.nombre}{f.firmante.dpi ? ` · DPI ${f.firmante.dpi}` : ""}</dd>
      <dt>Fecha</dt><dd>{fechaHora(f.firmada)}</dd>
      {f.certificado && <><dt>Certificado</dt><dd>{f.certificado.serie}{f.certificado.revocado ? ` · revocado el ${fechaHora(f.certificado.revocado)}` : ""}</dd></>}
      <dt>Huella del documento</dt><dd><code className="vf-code">{f.sha256}</code></dd>
    </dl>
    <label className="vf-subir"><FileSearch size={16} /> ¿Tienes el documento? Compruébalo aquí: no se sube a ningún sitio
      <input type="file" onChange={e => void comparar(e.currentTarget.files?.[0])} /></label>
    {archivo && <p className={`vf-pdf ${archivo.igual ? "ok" : "mal"}`}>{archivo.igual ? `✔ «${archivo.nombre}» es exactamente el documento firmado.` : `✘ «${archivo.nombre}» no es el documento firmado (o ha cambiado).`}</p>}
    {enNavegador !== null && <p className={`vf-pdf ${enNavegador ? "ok" : "mal"}`}><KeyRound size={14} style={{ display: "inline", verticalAlign: -2 }} /> {enNavegador ? "Firma comprobada también en tu navegador con la clave pública del certificado." : "Tu navegador no ha podido validar la firma."}</p>}
  </div>;
}

const fecha = (s: string) => new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "long", year: "numeric" }).format(new Date(s));

export default function Verificar() {
  const params = useParams<{ codigo?: string }>();
  const [codigo, setCodigo] = useState((params.codigo || "").toUpperCase());
  const [cert, setCert] = useState<Cert | null>(null);
  const [noti, setNoti] = useState<Noti | null>(null);
  const [just, setJust] = useState<Justificante | null>(null);
  const [firma, setFirma] = useState<Firma | null>(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);

  async function comprobar(c: string) {
    setCargando(true); setError(""); setCert(null); setNoti(null); setJust(null); setFirma(null);
    try {
      const r = await fetch(`/api/verificar/${encodeURIComponent(c.trim().toUpperCase())}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "No se pudo comprobar.");
      if (j.notificacion) setNoti(j.notificacion); else if (j.justificante) setJust(j.justificante); else if (j.firma) setFirma(j.firma); else setCert(j.certificado);
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo comprobar."); }
    finally { setCargando(false); }
  }
  useEffect(() => { if (params.codigo) void comprobar(params.codigo); }, [params.codigo]);

  const valido = cert?.vigente;
  return <div className="vf-pagina">
    <style>{`
.vf-pagina{min-height:100vh;background:radial-gradient(ellipse 700px 500px at 90% 0%,rgba(178,140,200,.25),transparent 70%),#f7f2fa;color:#33263b}
.vf-main{max-width:640px;margin:0 auto;padding:110px 18px 70px}
.vf-caja{background:rgba(255,255,255,.8);border:1px solid rgba(132,103,149,.2);border-radius:28px;padding:clamp(22px,5vw,36px);box-shadow:0 20px 50px rgba(100,64,111,.1)}
.vf-caja h1{font-size:clamp(26px,6vw,34px);font-size-adjust:none;letter-spacing:normal;line-height:1.12;margin:6px 0 8px;font-family:"Playfair Display",Georgia,serif}
.vf-eyebrow{font-size:11px;letter-spacing:.16em;font-weight:760;color:#86638b;text-transform:uppercase;display:flex;align-items:center;gap:7px}
.vf-sub{color:#6d5876;font-size:14px;line-height:1.6}
.vf-form{display:flex;gap:10px;margin-top:20px;flex-wrap:wrap}
.vf-form input{flex:1 1 200px;font:inherit;font-size:16px;letter-spacing:.1em;text-transform:uppercase;padding:12px 14px;border-radius:14px;border:1px solid rgba(131,102,147,.3);background:#fff}
.vf-form button{font:inherit;font-weight:760;border:0;border-radius:14px;padding:12px 20px;background:#64406f;color:#fff;cursor:pointer}
.vf-res{margin-top:22px;padding:18px;border-radius:20px;display:grid;gap:12px}
.vf-res.ok{background:#e6f5ea;color:#1d5e34}.vf-res.mal{background:#fdecef;color:#8a2a47}
.vf-res-top{display:flex;gap:12px;align-items:center;font-weight:800;font-size:17px}
.vf-datos{display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px 16px;font-size:14px;color:#3a2d42;margin:0}
.vf-datos dd{margin:0;min-width:0;overflow-wrap:anywhere}
.vf-res{min-width:0;overflow:hidden;grid-template-columns:minmax(0,1fr)}
@media(max-width:560px){.vf-datos{grid-template-columns:minmax(0,1fr);gap:2px}.vf-datos dt{margin-top:8px;font-size:12px}}
.vf-datos dt{color:#7a6782}
.vf-code{display:block;font-family:ui-monospace,Menlo,monospace;font-size:11px;word-break:break-all;background:rgba(255,255,255,.6);padding:6px 8px;border-radius:8px;color:#3a2d42}
.vf-datos dd .vf-code{display:inline;padding:2px 5px}
.vf-subir{display:grid;min-width:0;overflow-wrap:anywhere;gap:8px;font-size:13px;font-weight:700;color:#3a2d42;background:rgba(255,255,255,.55);padding:12px;border-radius:14px;cursor:pointer}
.vf-subir svg{display:inline;vertical-align:-3px;margin-right:4px}
.vf-subir input{max-width:100%}
.vf-pdf{font-size:13px;font-weight:700;margin:0}.vf-pdf.ok{color:#1d5e34}.vf-pdf.mal{color:#8a2a47}
.vf-tecnico{font-size:12px;color:#3a2d42}.vf-tecnico summary{cursor:pointer;font-weight:700;display:flex;gap:6px;align-items:center}
.vf-tecnico p{margin:10px 0 4px}
.vf-nota{font-size:12px;color:#8a7b90;margin-top:16px}
`}</style>
    <Header />
    <main className="vf-main">
      <div className="vf-caja">
        <p className="vf-eyebrow"><ShieldCheck size={14} /> Estado Paniense · Verificación</p>
        <h1>Comprobar un documento</h1>
        <p className="vf-sub">Escribe el código seguro de verificación (CSV) que aparece al pie del certificado, de la notificación, del justificante de registro o de firma, o escanea su código QR.</p>
        <form className="vf-form" onSubmit={e => { e.preventDefault(); void comprobar(codigo); }}>
          <input aria-label="Código de verificación" placeholder="NOT-…, REG-…, FIR-… o XXXX-XXXX-XXXX" value={codigo} maxLength={18} onChange={e => setCodigo(e.target.value)} />
          <button disabled={cargando || codigo.trim().length < 14}>{cargando ? "Comprobando…" : "Comprobar"}</button>
        </form>
        {error && <div className="vf-res mal"><div className="vf-res-top"><CircleX size={22} /> {error}</div></div>}
        {noti && <ResultadoNotificacion n={noti} />}
        {just && <ResultadoJustificante j={just} />}
        {firma && <ResultadoFirma f={firma} />}
        {cert && <div className={`vf-res ${valido ? "ok" : "mal"}`} role="status">
          <div className="vf-res-top">{valido ? <CircleCheck size={22} /> : <CircleX size={22} />}{valido ? "Certificado auténtico y vigente" : "Certificado auténtico pero caducado"}</div>
          <dl className="vf-datos">
            <dt>Documento</dt><dd>Certificado de buena conducta</dd>
            <dt>Titular</dt><dd>{cert.nombre}</dd>
            {cert.dpi && <><dt>DPI</dt><dd>{cert.dpi}</dd></>}
            <dt>Resultado</dt><dd><b>{cert.resultado === "sin_antecedentes" ? `Sin antecedentes en ${cert.periodo_meses} meses` : `${cert.anotaciones} anotación(es) en ${cert.periodo_meses} meses`}</b></dd>
            <dt>Emitido</dt><dd>{fecha(cert.emitido)}</dd>
            <dt>Válido hasta</dt><dd>{fecha(cert.caduca)}</dd>
          </dl>
        </div>}
        <p className="vf-nota">Documentos del juego de rol del Estado Paniense en Discord, sin validez legal real. <Link href="/carpeta">Ir a mi Carpeta</Link></p>
      </div>
    </main>
    <Footer />
  </div>;
}
