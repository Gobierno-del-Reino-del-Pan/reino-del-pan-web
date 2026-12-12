// Página pública: comprueba un certificado de la Carpeta por su código (QR del papel).
import { useEffect, useState } from "react";
import { Link, useParams } from "wouter";
import { CircleCheck, CircleX, ShieldCheck } from "lucide-react";
import Header from "../components/Header";
import Footer from "../components/Footer";

type Cert = {
  tipo: string; nombre: string; dpi: string | null; region: string | null; resultado: string;
  anotaciones: number; periodo_meses: number; emitido: string; caduca: string; vigente: boolean;
};
const fecha = (s: string) => new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "long", year: "numeric" }).format(new Date(s));

export default function Verificar() {
  const params = useParams<{ codigo?: string }>();
  const [codigo, setCodigo] = useState((params.codigo || "").toUpperCase());
  const [cert, setCert] = useState<Cert | null>(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);

  async function comprobar(c: string) {
    setCargando(true); setError(""); setCert(null);
    try {
      const r = await fetch(`/api/verificar/${encodeURIComponent(c.trim().toUpperCase())}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "No se pudo comprobar.");
      setCert(j.certificado);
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
.vf-caja h1{font-size:clamp(26px,6vw,34px);margin:6px 0 8px;font-family:"Playfair Display",Georgia,serif}
.vf-eyebrow{font-size:11px;letter-spacing:.16em;font-weight:760;color:#86638b;text-transform:uppercase;display:flex;align-items:center;gap:7px}
.vf-sub{color:#6d5876;font-size:14px;line-height:1.6}
.vf-form{display:flex;gap:10px;margin-top:20px;flex-wrap:wrap}
.vf-form input{flex:1 1 200px;font:inherit;font-size:16px;letter-spacing:.1em;text-transform:uppercase;padding:12px 14px;border-radius:14px;border:1px solid rgba(131,102,147,.3);background:#fff}
.vf-form button{font:inherit;font-weight:760;border:0;border-radius:14px;padding:12px 20px;background:#64406f;color:#fff;cursor:pointer}
.vf-res{margin-top:22px;padding:18px;border-radius:20px;display:grid;gap:12px}
.vf-res.ok{background:#e6f5ea;color:#1d5e34}.vf-res.mal{background:#fdecef;color:#8a2a47}
.vf-res-top{display:flex;gap:12px;align-items:center;font-weight:800;font-size:17px}
.vf-datos{display:grid;grid-template-columns:auto 1fr;gap:6px 16px;font-size:14px;color:#3a2d42}
.vf-datos dt{color:#7a6782}
.vf-nota{font-size:12px;color:#8a7b90;margin-top:16px}
`}</style>
    <Header />
    <main className="vf-main">
      <div className="vf-caja">
        <p className="vf-eyebrow"><ShieldCheck size={14} /> Estado Paniense · Verificación</p>
        <h1>Comprobar un certificado</h1>
        <p className="vf-sub">Escribe el código que aparece al pie del certificado o escanea su código QR.</p>
        <form className="vf-form" onSubmit={e => { e.preventDefault(); void comprobar(codigo); }}>
          <input aria-label="Código de verificación" placeholder="XXXX-XXXX-XXXX" value={codigo} maxLength={14} onChange={e => setCodigo(e.target.value)} />
          <button disabled={cargando || codigo.trim().length < 14}>{cargando ? "Comprobando…" : "Comprobar"}</button>
        </form>
        {error && <div className="vf-res mal"><div className="vf-res-top"><CircleX size={22} /> {error}</div></div>}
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
