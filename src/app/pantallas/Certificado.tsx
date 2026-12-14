import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { KeyRound, FileSignature, ShieldCheck, ShieldOff, Smartphone, FileText, Download, Loader2, Upload } from "lucide-react";
import { type Yo, api, fecha, hace, refrescar } from "../datos";
import { Pantalla, Fila, Hoja, avisar, muelle } from "../componentes";
import { nombreDispositivo } from "../fase3";
import { type Certificado as TCert, type FirmaDoc, useCertificados, claveGuardada, guardarClave, borrarClave, nuevasClaves, huellaArchivo, firmarHuella } from "../fase5";

const URL_CERT = "/api/citizen/aire/certificado";
const MAX_MB = 50;

/** Tarjeta del certificado digital. */
function TarjetaCertificado({ yo, c, aqui }: { yo: Yo; c: TCert; aqui: boolean }) {
  return <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={muelle}
    style={{ borderRadius: 22, padding: 18, color: "#fff", position: "relative", overflow: "hidden",
      background: c.vigente ? "linear-gradient(140deg,#14213d 0%,#24427a 60%,#3d7bd9 130%)" : "linear-gradient(140deg,#3a3a40,#6b6b73)", boxShadow: "0 16px 36px rgba(20,33,61,.35)" }}>
    <img src="/logo.png" alt="" className="ap-escudo-blanco" style={{ position: "absolute", right: -24, bottom: -30, width: 140, opacity: .1 }} />
    <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, fontWeight: 700, opacity: .9 }}><KeyRound size={16} />Certificado digital · Estado Paniense</div>
    <div style={{ fontSize: 19, fontWeight: 760, marginTop: 14 }}>{yo.dpi ? `${yo.dpi.nombre} ${yo.dpi.apellidos}` : `@${yo.username}`}</div>
    <div className="ap-mono" style={{ fontSize: 13.5, opacity: .9, marginTop: 2 }}>{c.serie}</div>
    <div style={{ display: "flex", justifyContent: "space-between", marginTop: 16, fontSize: 12.5, opacity: .92, flexWrap: "wrap", gap: 6 }}>
      <span>{c.vigente ? `Válido hasta ${fecha(c.caduca)}` : c.revocado ? "Revocado" : "Caducado"}</span>
      <span style={{ display: "inline-flex", gap: 5, alignItems: "center" }}><Smartphone size={13} />{aqui ? "En este dispositivo" : c.dispositivo || "Otro dispositivo"}</span>
    </div>
  </motion.div>;
}

export default function Certificado({ yo }: { yo: Yo }) {
  const d = useCertificados();
  const [aqui, setAqui] = useState<Record<string, boolean>>({});
  const [ocupado, setOcupado] = useState(false);
  const [firmar, setFirmar] = useState(false);
  const [revocar, setRevocar] = useState<TCert | null>(null);
  const [hecha, setHecha] = useState<FirmaDoc | null>(null);
  const certs = d.datos?.certificados ?? [];
  const vigentes = certs.filter(c => c.vigente);

  // ¿Qué certificados tienen su clave en ESTE dispositivo?
  useEffect(() => {
    let vivo = true;
    void Promise.all(vigentes.map(async c => [c.id, !!(await claveGuardada(c.id).catch(() => undefined))] as const))
      .then(r => vivo && setAqui(Object.fromEntries(r)));
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vigentes.map(c => c.id).join()]);
  const mio = vigentes.find(c => aqui[c.id]);

  async function obtener() {
    setOcupado(true);
    try {
      if (!window.isSecureContext || !crypto?.subtle || !("indexedDB" in window)) throw new Error("Este navegador no puede guardar certificados.");
      const { privada, publica } = await nuevasClaves();
      const r = await api<{ certificado: TCert }>(URL_CERT, { method: "POST", body: JSON.stringify({ clave: publica, dispositivo: nombreDispositivo() }) });
      await guardarClave(r.certificado.id, privada);
      navigator.vibrate?.([20, 40, 20]);
      avisar("Certificado instalado en este dispositivo");
      refrescar(URL_CERT);
    } catch (e) { avisar((e as Error).message); } finally { setOcupado(false); }
  }

  async function firmarArchivo(f: File) {
    if (!mio) return;
    if (f.size > MAX_MB * 1024 * 1024) { avisar(`El archivo pasa de ${MAX_MB} MB.`); return; }
    setOcupado(true);
    try {
      const clave = await claveGuardada(mio.id);
      if (!clave) throw new Error("La clave de este certificado ya no está en el dispositivo.");
      const sha256 = await huellaArchivo(f);
      const firma = await firmarHuella(clave, sha256);
      const r = await api<{ firma: FirmaDoc }>(`${URL_CERT}/firmar`, { method: "POST", body: JSON.stringify({ certificado: mio.id, nombre: f.name, bytes: f.size, sha256, firma }) });
      setFirmar(false); setHecha(r.firma); refrescar(URL_CERT);
      navigator.vibrate?.(20);
    } catch (e) { avisar((e as Error).message); } finally { setOcupado(false); }
  }

  return (
    <Pantalla titulo="Certificado digital" sub="Firma documentos desde el móvil" volver="/cartera">
      {mio ? <TarjetaCertificado yo={yo} c={mio} aqui /> : vigentes[0] ? <TarjetaCertificado yo={yo} c={vigentes[0]} aqui={false} /> :
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={muelle} className="g ap-tarjeta" style={{ textAlign: "center", padding: "26px 20px" }}>
          <KeyRound size={46} style={{ color: "var(--acento-txt)" }} />
          <h2 style={{ margin: "10px 0 6px", fontSize: 21 }}>Tu certificado digital</h2>
          <p style={{ margin: 0, color: "var(--tinta-2)", lineHeight: 1.5, fontSize: 14.5 }}>Te identifica y te deja firmar documentos con validez en el Estado Paniense. La clave se crea en tu móvil y nunca sale de él. Vale 2 años.</p>
        </motion.div>}

      {mio ? <button className="ap-btn" style={{ width: "100%", marginTop: 16 }} onClick={() => setFirmar(true)}><FileSignature size={19} />Firmar un documento</button>
        : <button className="ap-btn" style={{ width: "100%", marginTop: 16 }} disabled={ocupado || !yo.dpi} onClick={() => void obtener()}>
          {ocupado ? <Loader2 size={18} className="ap-gira" /> : <ShieldCheck size={19} />}{vigentes.length ? "Instalarlo también en este móvil" : "Obtener mi certificado"}</button>}
      {!yo.dpi && <p className="ap-sub" style={{ fontSize: 13, textAlign: "center" }}>Necesitas un DPI para tener certificado.</p>}

      {!!d.datos?.firmas.length && <>
        <div className="ap-seccion">Documentos firmados</div>
        <div className="g ap-lista">
          {d.datos.firmas.slice(0, 15).map(f => <Fila key={f.csv} icono={<FileText size={18} />} titulo={f.nombre} sub={`${f.csv} · ${hace(new Date(f.fecha).getTime())}`}
            href={`${URL_CERT}/firmas/${f.csv}/pdf`} externo />)}
        </div>
      </>}

      {certs.length > 0 && <>
        <div className="ap-seccion">Tus certificados</div>
        <div className="g ap-lista">
          {certs.map(c => <Fila key={c.id} icono={c.vigente ? <ShieldCheck size={18} /> : <ShieldOff size={18} />} color={c.vigente ? "#2f6fd9" : "#8e8e93"}
            titulo={c.serie} sub={`${c.dispositivo || "Dispositivo"}${aqui[c.id] ? " (este)" : ""} · ${c.vigente ? `hasta ${fecha(c.caduca)}` : c.revocado ? "revocado" : "caducado"}`}
            onClick={c.vigente ? () => setRevocar(c) : undefined} flecha={c.vigente} />)}
        </div>
        <p className="ap-sub" style={{ fontSize: 12.5 }}>Si pierdes un móvil, revoca su certificado: nadie podrá firmar con él.</p>
      </>}

      <Hoja abierta={firmar} cerrar={() => setFirmar(false)} titulo="Firmar un documento">
        <p className="ap-sub" style={{ margin: "-4px 0 14px", fontSize: 14, lineHeight: 1.5 }}>Elige el archivo. Se firma aquí, en tu móvil: el archivo no se sube, solo su huella. Te daremos un justificante con código para que cualquiera pueda comprobarlo.</p>
        <label className="ap-btn" style={{ width: "100%", cursor: ocupado ? "wait" : "pointer" }}>
          {ocupado ? <Loader2 size={18} className="ap-gira" /> : <Upload size={18} />}{ocupado ? "Firmando…" : "Elegir archivo"}
          <input type="file" hidden disabled={ocupado} onChange={e => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (f) void firmarArchivo(f); }} />
        </label>
      </Hoja>

      <Hoja abierta={!!hecha} cerrar={() => setHecha(null)} titulo="Documento firmado">
        {hecha && <div style={{ textAlign: "center" }}>
          <FileSignature size={48} style={{ color: "var(--ok)" }} />
          <p style={{ fontWeight: 700, margin: "8px 0 2px", overflowWrap: "anywhere" }}>{hecha.nombre}</p>
          <p className="ap-mono" style={{ margin: 0, fontSize: 15 }}>{hecha.csv}</p>
          <p className="ap-sub" style={{ fontSize: 13.5, lineHeight: 1.5 }}>Guarda el justificante junto al documento. Con el código, cualquiera puede comprobar en la web que lo firmaste tú y que no ha cambiado.</p>
          <a className="ap-btn" style={{ width: "100%" }} href={`${URL_CERT}/firmas/${hecha.csv}/pdf?descargar`}><Download size={18} />Descargar justificante</a>
        </div>}
      </Hoja>

      <Hoja abierta={!!revocar} cerrar={() => setRevocar(null)} titulo="Revocar certificado">
        {revocar && <>
          <p className="ap-sub" style={{ margin: "-4px 0 14px", fontSize: 14.5, lineHeight: 1.5 }}>El certificado <b>{revocar.serie}</b> dejará de servir para firmar. Lo que ya firmaste con él sigue siendo válido.</p>
          <button className="ap-btn" style={{ width: "100%", background: "var(--mal)" }} disabled={ocupado} onClick={async () => {
            setOcupado(true);
            try { await api(`${URL_CERT}/${revocar.id}`, { method: "DELETE" }); await borrarClave(revocar.id).catch(() => {}); avisar("Certificado revocado"); setRevocar(null); refrescar(URL_CERT); }
            catch (e) { avisar((e as Error).message); } finally { setOcupado(false); }
          }}><ShieldOff size={18} />Revocar</button>
        </>}
      </Hoja>
    </Pantalla>
  );
}
