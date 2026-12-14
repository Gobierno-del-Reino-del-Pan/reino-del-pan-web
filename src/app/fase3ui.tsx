// Piezas de la fase III: teclado del PIN, lector de QR y editor de foto.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion, useAnimationControls } from "framer-motion";
import { Delete, Fingerprint, ScanFace, Camera, ImagePlus, UserRound, IdCard, Undo2, Loader2 } from "lucide-react";
import jsQR from "jsqr";
import { Hoja, Fila, avisar } from "./componentes";
import { api } from "./datos";
import { type Firma, type Fotos, firmarConPasskey, passkeysDisponibles, prepararFoto, subirFoto } from "./fase3";

const esApple = () => /iPhone|iPad|Mac/.test(navigator.userAgent);
export const IconoBio = esApple() ? ScanFace : Fingerprint;
export const nombreBio = () => (esApple() ? "Face ID" : "huella");

/** Hoja para confirmar con PIN (4–6 cifras) o con Face ID / huella. */
export function Autorizar({ abierta, cerrar, titulo = "Confirma la operación", resumen, conPasskey, firmar }: {
  abierta: boolean; cerrar: () => void; titulo?: string; resumen?: ReactNode; conPasskey?: boolean;
  firmar: (f: Firma) => Promise<void>;
}) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const temblor = useAnimationControls();
  const bio = conPasskey && passkeysDisponibles();
  useEffect(() => { if (abierta) { setPin(""); setError(null); } }, [abierta]);

  async function enviar(f: Firma) {
    setOcupado(true); setError(null);
    try { await firmar(f); setPin(""); }
    catch (e) {
      const m = (e as Error).name === "NotAllowedError" ? "Se canceló la verificación." : (e as Error).message;
      setError(m); setPin("");
      void temblor.start({ x: [0, -12, 12, -8, 8, 0], transition: { duration: .38 } });
    } finally { setOcupado(false); }
  }
  async function conBio() {
    setOcupado(true); setError(null);
    try { await enviar(await firmarConPasskey()); }
    catch (e) { setError((e as Error).name === "NotAllowedError" ? "Se canceló la verificación." : (e as Error).message); setOcupado(false); }
  }
  const pulsar = (d: string) => { setError(null); setPin(p => (p.length < 6 ? p + d : p)); };

  return (
    <Hoja abierta={abierta} cerrar={ocupado ? () => {} : cerrar} titulo={titulo}>
      {resumen && <div style={{ textAlign: "center", marginBottom: 10 }}>{resumen}</div>}
      <motion.div animate={temblor} style={{ display: "flex", justifyContent: "center", gap: 14, margin: "10px 0 6px" }} aria-label={`${pin.length} cifras escritas`}>
        {Array.from({ length: 6 }, (_, i) => <span key={i} style={{
          width: 14, height: 14, borderRadius: 99, transition: "all .15s",
          background: i < pin.length ? "var(--acento)" : "transparent",
          border: `2px solid ${i < 4 || i < pin.length ? "var(--acento)" : "var(--linea)"}`, opacity: i < 4 || i < pin.length ? 1 : .5,
        }} />)}
      </motion.div>
      <p style={{ textAlign: "center", minHeight: 20, margin: "4px 0 8px", fontSize: 13.5, color: error ? "var(--mal)" : "var(--tinta-3)" }}>
        {error || (ocupado ? "Comprobando…" : "Tu PIN de 4 a 6 cifras")}</p>
      <div className="ap-teclado">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map(d => <button key={d} disabled={ocupado} onClick={() => pulsar(d)}>{d}</button>)}
        {bio ? <button disabled={ocupado} onClick={() => void conBio()} aria-label={`Usar ${nombreBio()}`}><IconoBio size={26} /></button> : <span />}
        <button disabled={ocupado} onClick={() => pulsar("0")}>0</button>
        <button disabled={ocupado || !pin} onClick={() => setPin(p => p.slice(0, -1))} aria-label="Borrar"><Delete size={24} /></button>
      </div>
      <button className="ap-btn" style={{ width: "100%", marginTop: 14 }} disabled={ocupado || pin.length < 4} onClick={() => void enviar({ pin })}>
        {ocupado ? <Loader2 size={20} className="ap-gira" /> : null}Confirmar</button>
    </Hoja>
  );
}

/** Teclado para elegir un PIN nuevo (dos veces). */
export function ElegirPin({ abierta, cerrar, titulo, listo }: { abierta: boolean; cerrar: () => void; titulo: string; listo: (pin: string) => Promise<void> }) {
  const [primero, setPrimero] = useState<string | null>(null);
  useEffect(() => { if (abierta) setPrimero(null); }, [abierta]);
  return (
    <Autorizar abierta={abierta} cerrar={cerrar} titulo={titulo}
      resumen={<span className="ap-sub" style={{ fontSize: 14 }}>{primero ? "Repítelo para confirmarlo" : "Elige un PIN de 4 a 6 cifras. Evita 1234, 0000 y similares."}</span>}
      firmar={async f => {
        const pin = "pin" in f ? f.pin : "";
        if (!primero) {
          if (/^(\d)\1+$/.test(pin) || "0123456789".includes(pin) || "9876543210".includes(pin)) throw new Error("Ese PIN es demasiado fácil.");
          setPrimero(pin); return;
        }
        if (pin !== primero) { setPrimero(null); throw new Error("No coinciden. Empieza otra vez."); }
        await listo(pin);
      }} />
  );
}

/** Lector de QR con la cámara (BarcodeDetector si existe; si no, jsQR). */
export function Escaner({ abierta, cerrar, leido }: { abierta: boolean; cerrar: () => void; leido: (texto: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!abierta) return;
    let vivo = true, flujo: MediaStream | null = null, t = 0;
    setError(null);
    const lienzo = document.createElement("canvas");
    const ctx = lienzo.getContext("2d", { willReadFrequently: true });
    type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
    const D = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
    const detector = D ? new D({ formats: ["qr_code"] }) : null;
    const mirar = async () => {
      const v = video.current;
      if (!vivo || !v || v.readyState < 2) { t = window.setTimeout(mirar, 200); return; }
      try {
        let texto: string | null = null;
        if (detector) texto = (await detector.detect(v))[0]?.rawValue ?? null;
        else if (ctx) {
          lienzo.width = v.videoWidth; lienzo.height = v.videoHeight;
          ctx.drawImage(v, 0, 0);
          texto = jsQR(ctx.getImageData(0, 0, lienzo.width, lienzo.height).data, lienzo.width, lienzo.height)?.data ?? null;
        }
        if (texto && vivo) { vivo = false; navigator.vibrate?.(30); leido(texto); return; }
      } catch { /* siguiente fotograma */ }
      t = window.setTimeout(mirar, 160);
    };
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: "environment" }, audio: false }).then(s => {
      if (!vivo) { s.getTracks().forEach(x => x.stop()); return; }
      flujo = s;
      if (video.current) { video.current.srcObject = s; void video.current.play(); }
      void mirar();
    }).catch(() => setError("No se pudo abrir la cámara. Dale permiso en los ajustes del navegador."));
    if (!navigator.mediaDevices) setError("Este navegador no deja usar la cámara.");
    return () => { vivo = false; window.clearTimeout(t); flujo?.getTracks().forEach(x => x.stop()); };
  }, [abierta, leido]);
  return (
    <Hoja abierta={abierta} cerrar={cerrar} titulo="Escanear QR">
      {error ? <p className="ap-aviso" style={{ color: "var(--mal)" }}><Camera size={16} />{error}</p> :
        <div style={{ position: "relative", borderRadius: 22, overflow: "hidden", aspectRatio: "1", background: "#000" }}>
          <video ref={video} playsInline muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          <div style={{ position: "absolute", inset: "16%", border: "3px solid rgba(255,255,255,.9)", borderRadius: 26, boxShadow: "0 0 0 999px rgba(0,0,0,.35)" }} />
        </div>}
      <p className="ap-sub" style={{ textAlign: "center", fontSize: 13.5, marginTop: 12 }}>Apunta al QR de cobro de BuckMe</p>
    </Hoja>
  );
}

/** Cambiar la foto: solo el perfil o también los documentos (DPI y carnet). */
export function EditarFoto({ abierta, cerrar, fotos, cambiada }: { abierta: boolean; cerrar: () => void; fotos: Fotos | null; cambiada: () => void }) {
  const entrada = useRef<HTMLInputElement>(null);
  const [destino, setDestino] = useState<"perfil" | "ambos">("perfil");
  const [ocupado, setOcupado] = useState(false);
  const elegir = (d: "perfil" | "ambos") => { setDestino(d); entrada.current?.click(); };
  async function alElegir(f?: File | null) {
    if (!f) return;
    setOcupado(true);
    try {
      await subirFoto(await prepararFoto(f), destino);
      avisar(destino === "ambos" ? "Foto cambiada en tu perfil y tus documentos" : "Foto de perfil cambiada");
      cambiada(); cerrar();
    } catch (e) { avisar((e as Error).message); }
    finally { setOcupado(false); if (entrada.current) entrada.current.value = ""; }
  }
  async function quitar(d: "perfil" | "documentos" | "ambos") {
    setOcupado(true);
    try { await api(`/api/citizen/aire/fotos?destino=${d}`, { method: "DELETE" }); avisar("Vuelves a usar la foto de Discord"); cambiada(); cerrar(); }
    catch (e) { avisar((e as Error).message); }
    finally { setOcupado(false); }
  }
  return (
    <Hoja abierta={abierta} cerrar={ocupado ? () => {} : cerrar} titulo="Cambiar foto">
      <input ref={entrada} type="file" accept="image/*" hidden onChange={e => void alElegir(e.target.files?.[0])} />
      <div className="g ap-lista">
        <Fila icono={<UserRound size={18} />} titulo="Solo la foto de perfil" sub="La que se ve en la app" onClick={() => elegir("perfil")} />
        <Fila icono={<IdCard size={18} />} color="#0a84ff" titulo="Perfil y documentos" sub="También en tu DPI y tu carnet de conducir" onClick={() => elegir("ambos")} />
      </div>
      {(fotos?.perfil || fotos?.documentos) && <div className="g ap-lista" style={{ marginTop: 12 }}>
        <Fila icono={<Undo2 size={18} />} color="#8e8e93" titulo="Volver a la foto de Discord" sub={fotos?.perfil && fotos?.documentos ? "En el perfil y los documentos" : fotos?.perfil ? "En el perfil" : "En los documentos"}
          onClick={() => void quitar("ambos")} flecha={false} />
      </div>}
      <p style={{ fontSize: 12.5, color: "var(--tinta-3)", lineHeight: 1.5, margin: "14px 4px 0", display: "flex", gap: 8 }}>
        <ImagePlus size={16} style={{ flexShrink: 0 }} />Se recorta en cuadrado y se aplica al momento. Cada cambio queda registrado y la administración puede retirar fotos que no cumplan las normas.</p>
      {ocupado && <p style={{ textAlign: "center", marginTop: 12, display: "flex", gap: 8, justifyContent: "center" }}><Loader2 size={18} className="ap-gira" />Subiendo…</p>}
    </Hoja>
  );
}
