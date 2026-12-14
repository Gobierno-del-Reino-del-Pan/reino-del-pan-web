// WhatUP: mensajería entre ciudadanos con DPI verificado (chats, grupos y fotos).
// No hay conexión abierta con el servidor: la conversación pregunta cada pocos
// segundos por los mensajes nuevos (?despues=<último id>).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useLocation, useRoute } from "wouter";
import {
  AlertCircle, ArrowUp, BellOff, Bell, Camera, Check, CheckCheck, ChevronLeft, Clock, Copy, Flag, HandCoins, ImagePlus, Loader2,
  LogOut, Pencil, Ban, Reply, Search, Send, ShieldBan, ShieldCheck, SquarePen, Trash2, UserMinus, UserPlus, Users, X, Lock, Crown,
} from "lucide-react";
import { type Yo, api, useDatos, refrescar, pd } from "../datos";
import { type Persona, type Firma, useBanco, leerImporte } from "../fase3";
import { Autorizar } from "../fase3ui";
import { Pantalla, Fila, Hoja, Segmentado, Avatar, Interruptor, avisar, muelle } from "../componentes";

const URL_LISTA = "/api/citizen/aire/whatup";
const TURQ = "#22aed6";
const TURQ_2 = "#3ecad9";
const BURBUJA = `linear-gradient(135deg, ${TURQ_2}, ${TURQ})`;
const COLORES_AUTOR = ["#e0587a", "#8e4fb3", "#1f8a4c", "#d9822b", "#2f6fd6", "#b0407e", "#0f8f8f", "#a35d00"];

type P = Persona & { nombre?: string | null };
type ChatLista = {
  id: string; tipo: "directo" | "grupo"; nombre: string | null; foto: string | null; con: P | null; miembros: number;
  sinLeer: number; silenciado: boolean; rol: "admin" | "miembro"; fecha: string;
  ultimo: { autor: P; mio: boolean; tipo: string; texto: string } | null;
};
type Lista = { chats: ChatLista[]; bloqueados: string[] };
type Dinero = { importe: number; concepto: string | null; solicitud: string | null };
type PokemonMsg = { id: number; nombre: string; nivel: number; shiny: boolean; ball: string };
type Mensaje = {
  dinero?: Dinero | null;
  pokemon?: PokemonMsg | null;
  id: number; autor: string; tipo: "texto" | "foto" | "sistema" | "pago" | "solicitud" | "pokemon"; texto: string | null; foto: string | null; fecha: string; borrado: boolean;
  respondeA: { id: number; autor: P; tipo: string; texto: string } | null;
  local?: { estado: "enviando" | "error"; reintentar: () => void; url?: string };
};
type Miembro = P & { rol: "admin" | "miembro"; desde: string };
type ChatInfo = {
  id: string; tipo: "directo" | "grupo"; nombre: string | null; descripcion: string | null; foto: string | null; creado: string;
  con: P | null; miembros: Miembro[]; yo: { rol: "admin" | "miembro"; silenciado: boolean };
  bloqueado: boolean; meBloquea: boolean; leidoOtros: number;
};
type Respuesta = { chat: ChatInfo; mensajes: Mensaje[]; borrados: number[]; hayMas: boolean; escribiendo: P[]; estados?: Record<string, string> };
const URL_BANCO = "/api/citizen/aire/banco";

export const llamar = (p?: P | null) => p?.nombre || (p?.usuario ? `@${p.usuario}` : "Ciudadano");
const corto = (p?: P | null) => p?.nombre?.split(" ")[0] || (p?.usuario ? `@${p.usuario}` : "Alguien");
const colorAutor = (id: string) => COLORES_AUTOR[Array.from(id).reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7) % COLORES_AUTOR.length];
const hora = (d: string) => new Date(d).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
const mismoDia = (a: Date, b: Date) => a.toDateString() === b.toDateString();
function cuandoLista(d: string) {
  const f = new Date(d), hoy = new Date(), ayer = new Date(Date.now() - 86_400_000);
  if (mismoDia(f, hoy)) return hora(d);
  if (mismoDia(f, ayer)) return "Ayer";
  if (Date.now() - f.getTime() < 6 * 86_400_000) return f.toLocaleDateString("es-ES", { weekday: "long" });
  return f.toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit", year: "2-digit" });
}
function separadorDia(d: string) {
  const f = new Date(d), hoy = new Date(), ayer = new Date(Date.now() - 86_400_000);
  if (mismoDia(f, hoy)) return "Hoy";
  if (mismoDia(f, ayer)) return "Ayer";
  return f.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", ...(f.getFullYear() !== hoy.getFullYear() ? { year: "numeric" } : {}) });
}

/** Repite `fn` cada `ms` mientras la app esté a la vista. */
function useCada(fn: () => void, ms: number, activo = true) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!activo) return;
    const t = window.setInterval(() => { if (document.visibilityState === "visible") ref.current(); }, ms);
    const alVolver = () => { if (document.visibilityState === "visible") ref.current(); };
    document.addEventListener("visibilitychange", alVolver);
    return () => { window.clearInterval(t); document.removeEventListener("visibilitychange", alVolver); };
  }, [ms, activo]);
}

/** Reduce la foto en el móvil antes de subirla (lado largo 1600 px, JPEG). */
async function comprimir(archivo: File): Promise<Blob> {
  const tipo = archivo.type;
  if (archivo.size < 400_000 && (tipo === "image/jpeg" || tipo === "image/webp" || tipo === "image/png")) return archivo;
  let img: ImageBitmap;
  try { img = await createImageBitmap(archivo); }
  catch { throw new Error("No se puede leer esa imagen. Prueba con una foto JPG o PNG."); }
  const escala = Math.min(1, 1600 / Math.max(img.width, img.height));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.round(img.width * escala); lienzo.height = Math.round(img.height * escala);
  lienzo.getContext("2d")!.drawImage(img, 0, 0, lienzo.width, lienzo.height);
  img.close?.();
  const blob = await new Promise<Blob | null>(r => lienzo.toBlob(r, "image/jpeg", .82));
  if (!blob) throw new Error("No se ha podido preparar la foto.");
  return blob;
}
const subir = (url: string, blob: Blob) => api<{ id: number }>(url, { method: "POST", body: blob, headers: { "Content-Type": blob.type || "image/jpeg" } });

export function LogoWhatup({ tam = 28 }: { tam?: number }) {
  return <img src="/app/whatup.png" alt="" width={tam} height={tam} style={{ borderRadius: "50%", flexShrink: 0 }} />;
}

function FotoChat({ c, tam = 52 }: { c: { tipo: string; foto: string | null; con: P | null }; tam?: number }) {
  if (c.tipo === "directo") return <Avatar id={c.con?.id} avatar={c.con?.avatar} tam={tam} />;
  if (c.foto) return <img src={c.foto} alt="" width={tam} height={tam} style={{ width: tam, height: tam, borderRadius: "50%", objectFit: "cover", flexShrink: 0, boxShadow: "0 0 0 2px var(--vidrio-borde)" }} />;
  return <span style={{ width: tam, height: tam, borderRadius: "50%", display: "grid", placeItems: "center", flexShrink: 0, color: "#fff", background: BURBUJA, boxShadow: "0 0 0 2px var(--vidrio-borde)" }}><Users size={tam * .46} /></span>;
}

// ── Lista de chats ──────────────────────────────────────────────────────────
function Bandeja({ yo }: { yo: Yo }) {
  const [, ir] = useLocation();
  const lista = useDatos<Lista>(URL_LISTA);
  const [q, setQ] = useState("");
  const [nuevo, setNuevo] = useState(false);
  useCada(lista.recargar, 8000);
  const chats = useMemo(() => {
    const t = q.trim().toLowerCase();
    const todos = lista.datos?.chats ?? [];
    if (!t) return todos;
    return todos.filter(c => [c.nombre, c.con?.nombre, c.con?.usuario, c.ultimo?.texto].some(v => v?.toLowerCase().includes(t)));
  }, [lista.datos, q]);
  const sinLeer = (lista.datos?.chats ?? []).reduce((s, c) => s + (c.silenciado ? 0 : c.sinLeer), 0);

  return (
    <Pantalla titulo="WhatUP" volver="/mas"
      sub={<span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><LogoWhatup tam={20} />{sinLeer ? `${sinLeer} sin leer` : "Mensajes entre ciudadanos"}</span>}
      derecha={<button className="ap-boton-redondo g" onClick={() => setNuevo(true)} aria-label="Nuevo chat"><SquarePen size={19} /></button>}>
      <div style={{ position: "relative", marginBottom: 12 }}>
        <Search size={17} style={{ position: "absolute", left: 13, top: "50%", transform: "translateY(-50%)", color: "var(--tinta-3)" }} />
        <input className="ap-input" style={{ paddingLeft: 40 }} value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar chats" aria-label="Buscar chats" />
      </div>

      {!lista.datos && lista.cargando ? <div className="g ap-vacio"><Loader2 className="ap-gira" size={20} /></div>
        : !chats.length ? (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={muelle} className="g ap-vacio" style={{ display: "grid", justifyItems: "center", gap: 10, padding: "30px 20px" }}>
            <LogoWhatup tam={64} />
            {q ? <span>No hay chats que coincidan.</span> : <>
              <strong style={{ color: "var(--tinta)", fontSize: 17 }}>Aún no tienes chats</strong>
              <span>Escribe a cualquier ciudadano con DPI verificado o crea un grupo.</span>
              <button className="ap-btn" style={{ width: "auto", marginTop: 4, background: BURBUJA }} onClick={() => setNuevo(true)}><SquarePen size={17} />Nuevo chat</button>
            </>}
          </motion.div>
        ) : (
          <div className="g ap-lista">
            {chats.map(c => {
              const titulo = c.tipo === "grupo" ? c.nombre : llamar(c.con);
              const autor = c.ultimo && c.tipo === "grupo" && c.ultimo.tipo !== "sistema" ? (c.ultimo.mio ? "Tú: " : `${corto(c.ultimo.autor)}: `) : c.ultimo?.mio && c.ultimo.tipo !== "sistema" ? "Tú: " : "";
              const bloqueado = c.con && lista.datos?.bloqueados.includes(c.con.id);
              return (
                <button key={c.id} className="ap-fila" onClick={() => ir(`/whatup/${c.id}`)} style={{ gap: 12, padding: "11px 14px" }}>
                  <FotoChat c={c} />
                  <span className="ap-fila-txt">
                    <span style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                      <strong style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{titulo}</strong>
                      <span style={{ fontSize: 12.5, color: c.sinLeer && !c.silenciado ? TURQ : "var(--tinta-3)", fontWeight: c.sinLeer ? 650 : 400, flexShrink: 0 }}>{cuandoLista(c.fecha)}</span>
                    </span>
                    <span style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
                      <small style={{ flex: 1, minWidth: 0, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontStyle: c.ultimo?.tipo === "sistema" ? "italic" : undefined }}>
                        {bloqueado ? "Bloqueado" : c.ultimo ? `${autor}${c.ultimo.texto}` : c.tipo === "grupo" ? `${c.miembros} personas` : "Di hola 👋"}</small>
                      {c.silenciado && <BellOff size={14} style={{ color: "var(--tinta-3)", flexShrink: 0 }} />}
                      {c.sinLeer > 0 && <span style={{ minWidth: 20, height: 20, padding: "0 6px", borderRadius: 99, fontSize: 12, fontWeight: 700, display: "grid", placeItems: "center", color: "#fff", background: c.silenciado ? "var(--tinta-3)" : TURQ, flexShrink: 0 }}>{c.sinLeer > 99 ? "99+" : c.sinLeer}</span>}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      <p className="ap-sub" style={{ display: "flex", gap: 7, alignItems: "flex-start", fontSize: 12.5, lineHeight: 1.45, margin: "14px 4px 0" }}>
        <Lock size={14} style={{ flexShrink: 0, marginTop: 1 }} />Los mensajes se guardan en el servidor del Estado Paniense y no están cifrados de extremo a extremo. No compartas contraseñas ni datos privados.</p>
      <HojaNuevo abierta={nuevo} cerrar={() => setNuevo(false)} yo={yo} />
    </Pantalla>
  );
}

/** Buscador de ciudadanos con DPI verificado. */
function BuscarGente({ elegir, fuera = [], autoFocus }: { elegir: (p: P) => void; fuera?: string[]; autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<P[]>([]);
  const [buscando, setBuscando] = useState(false);
  useEffect(() => {
    if (q.trim().length < 2) { setLista([]); return; }
    const t = window.setTimeout(() => {
      setBuscando(true);
      api<{ personas: P[] }>(`/api/citizen/aire/civil/personas?q=${encodeURIComponent(q.trim())}`)
        .then(r => setLista(r.personas)).catch(() => setLista([])).finally(() => setBuscando(false));
    }, 280);
    return () => window.clearTimeout(t);
  }, [q]);
  const visibles = lista.filter(p => !fuera.includes(p.id));
  return <>
    <div style={{ position: "relative", marginBottom: 10 }}>
      <Search size={17} style={{ position: "absolute", left: 13, top: "50%", transform: "translateY(-50%)", color: "var(--tinta-3)" }} />
      <input className="ap-input" style={{ paddingLeft: 40 }} value={q} onChange={e => setQ(e.target.value)} placeholder="Nombre, @usuario o DPI" autoFocus={autoFocus} aria-label="Buscar personas" />
      {buscando && <Loader2 size={16} className="ap-gira" style={{ position: "absolute", right: 13, top: "35%", color: "var(--tinta-3)" }} />}
    </div>
    {visibles.length > 0 && <div className="g ap-lista" style={{ marginBottom: 12 }}>
      {visibles.map(p => <Fila key={p.id} icono={<Avatar id={p.id} avatar={p.avatar} tam={34} />} color="transparent" titulo={llamar(p)}
        sub={p.usuario ? `@${p.usuario}` : undefined} onClick={() => { elegir(p); setQ(""); }} />)}
    </div>}
    {q.trim().length >= 2 && !buscando && !visibles.length && <p className="ap-sub" style={{ fontSize: 13, margin: "0 4px 12px" }}>Nadie con DPI verificado coincide.</p>}
  </>;
}

function HojaNuevo({ abierta, cerrar }: { abierta: boolean; cerrar: () => void; yo: Yo }) {
  const [, ir] = useLocation();
  const [modo, setModo] = useState<"chat" | "grupo">("chat");
  const [nombre, setNombre] = useState("");
  const [elegidos, setElegidos] = useState<P[]>([]);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { if (abierta) { setModo("chat"); setNombre(""); setElegidos([]); } }, [abierta]);

  async function abrirCon(p: P) {
    setOcupado(true);
    try {
      const r = await api<{ id: string }>(`${URL_LISTA}/directo`, { method: "POST", body: JSON.stringify({ con: p.id }) });
      cerrar(); refrescar(URL_LISTA); ir(`/whatup/${r.id}`);
    } catch (e) { avisar((e as Error).message); } finally { setOcupado(false); }
  }
  async function crearGrupo() {
    setOcupado(true);
    try {
      const r = await api<{ id: string; fuera: number }>(`${URL_LISTA}/grupos`, { method: "POST", body: JSON.stringify({ nombre, miembros: elegidos.map(p => p.id) }) });
      if (r.fuera) avisar(`${r.fuera} persona${r.fuera > 1 ? "s" : ""} no se ha${r.fuera > 1 ? "n" : ""} podido añadir`);
      cerrar(); refrescar(URL_LISTA); ir(`/whatup/${r.id}`);
    } catch (e) { avisar((e as Error).message); } finally { setOcupado(false); }
  }

  return (
    <Hoja abierta={abierta} cerrar={cerrar} titulo="Nuevo">
      <div style={{ marginBottom: 14 }}><Segmentado id="wu-nuevo" valor={modo} cambiar={setModo} opciones={[{ v: "chat", t: "Chat" }, { v: "grupo", t: "Grupo" }]} /></div>
      {modo === "chat" ? <>
        <BuscarGente elegir={p => void abrirCon(p)} autoFocus />
        {ocupado && <div className="ap-vacio"><Loader2 className="ap-gira" size={20} /></div>}
      </> : <>
        <label className="ap-campo"><span>Nombre del grupo</span>
          <input className="ap-input" value={nombre} maxLength={60} onChange={e => setNombre(e.target.value)} placeholder="Ej.: Vecinos de Pantopía" /></label>
        <div className="ap-campo" style={{ marginBottom: 8 }}><span>Personas ({elegidos.length})</span></div>
        {elegidos.length > 0 && <div className="ap-chips" style={{ margin: "0 0 10px", padding: 0, flexWrap: "wrap" }}>
          {elegidos.map(p => <button key={p.id} className="g ap-chip" onClick={() => setElegidos(e => e.filter(x => x.id !== p.id))}>
            <Avatar id={p.id} avatar={p.avatar} tam={20} />{corto(p)}<X size={13} /></button>)}
        </div>}
        <BuscarGente elegir={p => setElegidos(e => e.some(x => x.id === p.id) ? e : [...e, p])} fuera={elegidos.map(p => p.id)} />
        <button className="ap-btn" style={{ background: BURBUJA }} disabled={ocupado || !nombre.trim() || !elegidos.length} onClick={() => void crearGrupo()}>
          {ocupado ? <Loader2 size={18} className="ap-gira" /> : <Users size={18} />}Crear grupo</button>
      </>}
    </Hoja>
  );
}

// ── Conversación ────────────────────────────────────────────────────────────
function Conversacion({ id, yo }: { id: string; yo: Yo }) {
  const [, ir] = useLocation();
  const base = `${URL_LISTA}/${id}`;
  const [chat, setChat] = useState<ChatInfo | null>(null);
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [pendientes, setPendientes] = useState<Mensaje[]>([]);
  const [hayMas, setHayMas] = useState(false);
  const [escribiendo, setEscribiendo] = useState<P[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [cargandoAntiguos, setCargandoAntiguos] = useState(false);
  const [texto, setTexto] = useState("");
  const [respondiendo, setRespondiendo] = useState<Mensaje | null>(null);
  const [menu, setMenu] = useState<Mensaje | null>(null);
  const [verFoto, setVerFoto] = useState<string | null>(null);
  const [fotoNueva, setFotoNueva] = useState<{ blob: Blob; url: string } | null>(null);
  const [info, setInfo] = useState(false);
  const [denunciar, setDenunciar] = useState<{ mensaje?: number; denunciado: string } | null>(null);
  const [dinero, setDinero] = useState<"enviar" | "pedir" | null>(null);
  const [estados, setEstados] = useState<Record<string, string>>({});
  const [pagando, setPagando] = useState<Mensaje | null>(null);
  const [pokemon, setPokemon] = useState(false);
  const banco = useBanco();
  const ultimoId = useRef(0);
  const pidiendo = useRef(false);
  const alto = useRef<{ antes: number; y: number } | null>(null);
  const abajo = useRef(true);
  const avisoEscribiendo = useRef(0);
  const archivo = useRef<HTMLInputElement>(null);
  const caja = useRef<HTMLTextAreaElement>(null);
  const yoId = yo.id;

  const aplicar = useCallback((r: Respuesta, modo: "todo" | "nuevos" | "antiguos") => {
    setChat(r.chat); setEscribiendo(r.escribiendo);
    if (r.estados) setEstados(e => ({ ...e, ...r.estados }));
    setMensajes(prev => {
      let lista = modo === "todo" ? r.mensajes : modo === "antiguos" ? [...r.mensajes, ...prev] : [...prev, ...r.mensajes.filter(m => !prev.some(p => p.id === m.id))];
      if (r.borrados.length) lista = lista.map(m => r.borrados.includes(m.id) ? { ...m, borrado: true, texto: null, foto: null } : m);
      const ult = lista.length ? lista[lista.length - 1].id : 0;
      if (ult > ultimoId.current) ultimoId.current = ult;
      return lista;
    });
    if (modo !== "nuevos") setHayMas(r.hayMas);
  }, []);

  const cargar = useCallback(async () => {
    try { aplicar(await api<Respuesta>(base), "todo"); setError(null); refrescar(URL_LISTA); }
    catch (e) { setError((e as Error).message); }
  }, [base, aplicar]);
  useEffect(() => { ultimoId.current = 0; setChat(null); setMensajes([]); setPendientes([]); void cargar(); }, [cargar]);

  const nuevos = useCallback(async () => {
    if (pidiendo.current || !chat) return;
    pidiendo.current = true;
    try { aplicar(await api<Respuesta>(`${base}?despues=${ultimoId.current}`), "nuevos"); }
    catch (e) { if ((e as { status?: number }).status === 404) { avisar((e as Error).message); ir("/whatup"); } }
    finally { pidiendo.current = false; }
  }, [base, chat, aplicar, ir]);
  useCada(() => void nuevos(), 2500, !!chat);

  async function antiguos() {
    if (!mensajes.length) return;
    setCargandoAntiguos(true);
    alto.current = { antes: document.documentElement.scrollHeight, y: window.scrollY };
    try { aplicar(await api<Respuesta>(`${base}?antes=${mensajes[0].id}`), "antiguos"); }
    catch (e) { avisar((e as Error).message); alto.current = null; }
    finally { setCargandoAntiguos(false); }
  }

  // Bajar al final con mensajes nuevos (si ya estabas abajo); mantener el sitio al cargar antiguos.
  useEffect(() => {
    const alMover = () => { abajo.current = window.innerHeight + window.scrollY > document.documentElement.scrollHeight - 140; };
    window.addEventListener("scroll", alMover, { passive: true });
    return () => window.removeEventListener("scroll", alMover);
  }, []);
  // Las fotos llegan después del texto: si estabas abajo, sigue abajo.
  const alCargarFoto = useCallback(() => { if (abajo.current) window.scrollTo(0, document.documentElement.scrollHeight); }, []);
  const cuantos = mensajes.length + pendientes.length;
  useLayoutEffect(() => {
    if (alto.current) {
      const { antes, y } = alto.current; alto.current = null;
      window.scrollTo(0, y + document.documentElement.scrollHeight - antes);
    } else if (abajo.current) window.scrollTo(0, document.documentElement.scrollHeight);
  }, [cuantos, escribiendo.length]);

  // Un mensaje se pinta al momento y se confirma al llegar al servidor.
  function encolar(m: Omit<Mensaje, "id" | "fecha" | "autor" | "borrado" | "local">, enviar: () => Promise<unknown>, url?: string) {
    const temp = -Date.now();
    const intentar = async () => {
      setPendientes(p => p.map(x => x.id === temp ? { ...x, local: { ...x.local!, estado: "enviando" } } : x));
      try {
        await enviar();
        await nuevos();
        setPendientes(p => p.filter(x => x.id !== temp));
        if (url) URL.revokeObjectURL(url);
        refrescar(URL_LISTA);
      } catch (e) {
        avisar((e as Error).message);
        setPendientes(p => p.map(x => x.id === temp ? { ...x, local: { ...x.local!, estado: "error" } } : x));
      }
    };
    abajo.current = true;
    setPendientes(p => [...p, { ...m, id: temp, autor: yoId, fecha: new Date().toISOString(), borrado: false, local: { estado: "enviando", reintentar: () => void intentar(), url } }]);
    void intentar();
  }
  const cita = (r: Mensaje | null) => r ? { id: r.id, autor: autorDe(r.autor), tipo: r.tipo, texto: r.tipo === "foto" ? (r.texto ? `📷 ${r.texto}` : "📷 Foto") : r.texto || "" } : null;

  function enviarTexto() {
    const t = texto.trim();
    if (!t) return;
    const responde = respondiendo;
    setTexto(""); setRespondiendo(null);
    caja.current?.focus();
    void api(`${base}/escribiendo`, { method: "POST", body: JSON.stringify({ parar: true }) }).catch(() => {});
    avisoEscribiendo.current = 0;
    encolar({ tipo: "texto", texto: t, foto: null, respondeA: cita(responde) },
      () => api(`${base}/mensajes`, { method: "POST", body: JSON.stringify({ texto: t, respondeA: responde?.id }) }));
  }
  async function elegirFoto(f?: File) {
    if (!f) return;
    try { const blob = await comprimir(f); setFotoNueva({ blob, url: URL.createObjectURL(blob) }); }
    catch (e) { avisar((e as Error).message); }
  }
  function enviarFoto(pie: string) {
    if (!fotoNueva) return;
    const { blob, url } = fotoNueva;
    const responde = respondiendo;
    setFotoNueva(null); setRespondiendo(null);
    const qs = new URLSearchParams();
    if (pie.trim()) qs.set("pie", pie.trim());
    if (responde) qs.set("respondeA", String(responde.id));
    encolar({ tipo: "foto", texto: pie.trim() || null, foto: url, respondeA: cita(responde) }, () => subir(`${base}/fotos?${qs}`, blob), url);
  }
  function alEscribir(v: string) {
    setTexto(v);
    const ahora = Date.now();
    if (v.trim() && ahora - avisoEscribiendo.current > 4000) {
      avisoEscribiendo.current = ahora;
      void api(`${base}/escribiendo`, { method: "POST", body: "{}" }).catch(() => {});
    }
  }
  useLayoutEffect(() => {
    const c = caja.current;
    if (!c) return;
    c.style.height = "auto";
    c.style.height = `${Math.min(140, c.scrollHeight)}px`;
  }, [texto]);

  const miembros = useMemo(() => new Map((chat?.miembros ?? []).map(m => [m.id, m])), [chat]);
  const autorDe = (id: string): P => miembros.get(id) || (chat?.con?.id === id ? chat.con : null) || { id, usuario: null, avatar: null };

  async function resolverSolicitud(m: Mensaje, accion: "rechazar" | "cancelar") {
    try {
      await api(`${URL_BANCO}/solicitudes/${m.dinero!.solicitud}/${accion}`, { method: "POST", body: "{}" });
      setEstados(e => ({ ...e, [m.dinero!.solicitud!]: accion === "rechazar" ? "rechazada" : "cancelada" }));
      avisar(accion === "rechazar" ? "Solicitud rechazada" : "Solicitud cancelada");
      refrescar(URL_BANCO);
    } catch (e) { avisar((e as Error).message); }
  }
  async function pagarSolicitud(f: Firma) {
    const m = pagando!;
    await api(`${URL_BANCO}/enviar`, { method: "POST", body: JSON.stringify({ solicitud: m.dinero!.solicitud, chat: id, ...f }) });
    setPagando(null); navigator.vibrate?.([20, 40, 20]);
    setEstados(e => ({ ...e, [m.dinero!.solicitud!]: "pagada" }));
    avisar(`Pagado: ${pd(m.dinero!.importe)}`);
    abajo.current = true; void nuevos(); refrescar(URL_BANCO); refrescar(URL_LISTA);
  }

  if (error && !chat) return (
    <Pantalla titulo="WhatUP" volver="/whatup">
      <div className="g ap-vacio" style={{ display: "grid", gap: 10, justifyItems: "center" }}><AlertCircle size={22} />{error}
        <button className="ap-btn-2" style={{ width: "auto" }} onClick={() => ir("/whatup")}>Volver a los chats</button></div>
    </Pantalla>
  );

  const titulo = chat ? (chat.tipo === "grupo" ? chat.nombre! : llamar(chat.con)) : "";
  const subtitulo = escribiendo.length
    ? (chat?.tipo === "grupo" ? `${escribiendo.map(corto).join(", ")} ${escribiendo.length > 1 ? "están" : "está"} escribiendo…` : "escribiendo…")
    : chat?.tipo === "grupo" ? chat.miembros.map(m => m.id === yoId ? "Tú" : corto(m)).join(", ") : chat?.con?.usuario ? `@${chat.con.usuario}` : "toca para ver la info";
  const todos = [...mensajes, ...pendientes];
  const noPuede = chat?.tipo === "directo" && (chat.bloqueado || chat.meBloquea);

  return (
    <div style={{ minHeight: "100svh", paddingTop: "calc(env(safe-area-inset-top) + 64px)", paddingBottom: "calc(env(safe-area-inset-bottom) + 86px)" }}>
      <header style={{ position: "fixed", zIndex: 20, left: 0, right: 0, top: 0, padding: "calc(env(safe-area-inset-top) + 6px) 8px 6px", display: "flex", alignItems: "center", gap: 6,
        background: "var(--vidrio-fuerte)", WebkitBackdropFilter: "blur(24px) saturate(180%)", backdropFilter: "blur(24px) saturate(180%)", borderBottom: ".5px solid var(--linea)" }}>
        <button className="ap-boton-redondo" onClick={() => history.length > 1 ? history.back() : ir("/whatup")} aria-label="Atrás"><ChevronLeft size={26} /></button>
        <button onClick={() => chat && setInfo(true)} style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0, textAlign: "left" }} aria-label="Información del chat">
          {chat ? <FotoChat c={chat} tam={38} /> : <span style={{ width: 38, height: 38 }} />}
          <span style={{ minWidth: 0 }}>
            <strong style={{ display: "block", fontSize: 16, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{titulo}</strong>
            <small style={{ display: "block", fontSize: 12.5, color: escribiendo.length ? TURQ : "var(--tinta-2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{subtitulo}</small>
          </span>
        </button>
        {chat?.tipo === "directo" && chat.con && !noPuede && <button className="ap-boton-redondo" aria-label="Enviar Panedas con BuckMe"
          onClick={() => setDinero("enviar")}><img src="/app/buckme.png" alt="" height={20} style={{ width: "auto" }} /></button>}
        {chat?.tipo === "directo" && chat.con && !noPuede && <button className="ap-boton-redondo" aria-label="Enviar un Pokémon con Rotomi"
          onClick={() => setPokemon(true)}><img src="/rotomi.png" alt="" height={30} style={{ width: "auto" }} /></button>}
      </header>

      <div style={{ padding: "8px 10px 0", maxWidth: 720, margin: "0 auto" }}>
        {!chat ? <div className="ap-vacio"><Loader2 className="ap-gira" size={22} /></div> : <>
          {hayMas ? <div style={{ textAlign: "center", margin: "6px 0 10px" }}>
            <button className="g ap-chip" onClick={() => void antiguos()} disabled={cargandoAntiguos}>{cargandoAntiguos ? <Loader2 size={14} className="ap-gira" /> : <ArrowUp size={14} />}Mensajes anteriores</button></div>
            : <div className="g" style={{ margin: "6px auto 14px", maxWidth: 340, padding: "9px 13px", borderRadius: 14, fontSize: 12.5, lineHeight: 1.45, color: "var(--tinta-2)", textAlign: "center" }}>
              <Lock size={12} style={{ verticalAlign: -1, marginRight: 5 }} />Los mensajes se guardan en el servidor del Estado Paniense y no van cifrados de extremo a extremo.</div>}
          {todos.map((m, i) => {
            const antes = todos[i - 1];
            const dia = !antes || !mismoDia(new Date(antes.fecha), new Date(m.fecha));
            const seguido = !dia && antes && antes.autor === m.autor && antes.tipo !== "sistema" && new Date(m.fecha).getTime() - new Date(antes.fecha).getTime() < 5 * 60_000;
            return <div key={m.id}>
              {dia && <div style={{ textAlign: "center", margin: "12px 0 8px" }}><span className="g" style={{ display: "inline-block", padding: "4px 11px", borderRadius: 99, fontSize: 12, fontWeight: 600, color: "var(--tinta-2)", textTransform: "capitalize" }}>{separadorDia(m.fecha)}</span></div>}
              <Burbuja m={m} mio={m.autor === yoId} grupo={chat.tipo === "grupo"} seguido={!!seguido} autor={autorDe(m.autor)} leido={m.id > 0 && m.id <= chat.leidoOtros}
                abrirMenu={() => !m.local && !m.borrado && m.tipo !== "sistema" && setMenu(m)} verFoto={setVerFoto} alCargar={alCargarFoto}
                estado={m.dinero?.solicitud ? estados[m.dinero.solicitud] : undefined} pagar={() => setPagando(m)}
                rechazar={() => void resolverSolicitud(m, m.autor === yoId ? "cancelar" : "rechazar")}
                responder={() => { if (!m.local && !m.borrado && m.tipo !== "sistema" && !noPuede) { setRespondiendo(m); caja.current?.focus(); } }} />
            </div>;
          })}
          <AnimatePresence>{escribiendo.length > 0 && <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="g" style={{ display: "inline-flex", gap: 4, padding: "11px 14px", borderRadius: 18, margin: "4px 0 0 4px" }} aria-label="Escribiendo">
            {[0, 1, 2].map(n => <motion.i key={n} style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--tinta-3)", display: "block" }}
              animate={{ y: [0, -4, 0] }} transition={{ repeat: Infinity, duration: .9, delay: n * .15 }} />)}
          </motion.div>}</AnimatePresence>
        </>}
      </div>

      {/* Barra para escribir */}
      <div style={{ position: "fixed", zIndex: 20, left: 0, right: 0, bottom: 0, padding: "8px 10px calc(env(safe-area-inset-bottom) + 8px)",
        background: "var(--vidrio-fuerte)", WebkitBackdropFilter: "blur(24px) saturate(180%)", backdropFilter: "blur(24px) saturate(180%)", borderTop: ".5px solid var(--linea)" }}>
        <div style={{ maxWidth: 720, margin: "0 auto" }}>
          {noPuede ? <p className="ap-sub" style={{ textAlign: "center", margin: "6px 0", fontSize: 13.5 }}>
            {chat!.bloqueado ? <>Has bloqueado a esta persona. <button style={{ color: TURQ, fontWeight: 650 }} onClick={() => setInfo(true)}>Desbloquear</button></> : "No puedes escribir a esta persona."}</p> : <>
            <AnimatePresence>{respondiendo && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: "hidden" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 4px 8px" }}>
                <Reply size={16} style={{ color: TURQ, flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0, borderLeft: `3px solid ${TURQ}`, paddingLeft: 8 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 650, color: TURQ }}>{respondiendo.autor === yoId ? "Tú" : llamar(autorDe(respondiendo.autor))}</div>
                  <div style={{ fontSize: 13, color: "var(--tinta-2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{respondiendo.tipo === "foto" ? `📷 ${respondiendo.texto || "Foto"}` : respondiendo.texto}</div>
                </div>
                <button className="ap-boton-redondo" style={{ width: 30, height: 30 }} onClick={() => setRespondiendo(null)} aria-label="No responder"><X size={16} /></button>
              </div>
            </motion.div>}</AnimatePresence>
            <div style={{ display: "flex", alignItems: "flex-end", gap: 8 }}>
              <button className="ap-boton-redondo g" style={{ width: 42, height: 42, flexShrink: 0 }} onClick={() => archivo.current?.click()} aria-label="Enviar una foto" disabled={!chat}><Camera size={20} /></button>
              {chat?.tipo === "directo" && <button className="ap-boton-redondo g" style={{ width: 42, height: 42, flexShrink: 0, fontWeight: 800, fontSize: 19, color: TURQ }} onClick={() => setDinero("enviar")} aria-label="Enviar o pedir Panedas">Ᵽ</button>}
              <input ref={archivo} type="file" accept="image/*" hidden onChange={e => { void elegirFoto(e.target.files?.[0]); e.target.value = ""; }} />
              <textarea ref={caja} rows={1} value={texto} onChange={e => alEscribir(e.target.value)} placeholder="Mensaje" aria-label="Mensaje" maxLength={2000} disabled={!chat}
                onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !("ontouchstart" in window)) { e.preventDefault(); enviarTexto(); } }}
                className="ap-input" style={{ flex: 1, resize: "none", borderRadius: 21, padding: "10px 15px", minHeight: 42, lineHeight: 1.35, fontSize: 16 }} />
              <motion.button whileTap={{ scale: .88 }} onClick={enviarTexto} disabled={!texto.trim()} aria-label="Enviar"
                style={{ width: 42, height: 42, borderRadius: "50%", flexShrink: 0, display: "grid", placeItems: "center", color: "#fff", background: texto.trim() ? BURBUJA : "var(--tinta-3)", transition: "background .2s" }}>
                <Send size={19} style={{ marginLeft: -2 }} /></motion.button>
            </div>
          </>}
        </div>
      </div>

      <MenuMensaje m={menu} mio={menu?.autor === yoId} cerrar={() => setMenu(null)} puedeResponder={!noPuede}
        responder={() => { setRespondiendo(menu); setMenu(null); caja.current?.focus(); }}
        borrar={async () => {
          const m = menu!; setMenu(null);
          try { await api(`${base}/mensajes/${m.id}`, { method: "DELETE" }); setMensajes(l => l.map(x => x.id === m.id ? { ...x, borrado: true, texto: null, foto: null } : x)); refrescar(URL_LISTA); }
          catch (e) { avisar((e as Error).message); }
        }}
        denunciar={() => { setDenunciar({ mensaje: menu!.id, denunciado: menu!.autor }); setMenu(null); }} />
      <HojaFoto foto={fotoNueva} cerrar={() => { if (fotoNueva) URL.revokeObjectURL(fotoNueva.url); setFotoNueva(null); }} enviar={enviarFoto} />
      <VisorFoto url={verFoto} cerrar={() => setVerFoto(null)} />
      {chat && <HojaInfo abierta={info} cerrar={() => setInfo(false)} chat={chat} yoId={yoId} recargar={cargar}
        denunciar={d => { setInfo(false); setDenunciar(d); }} dinero={m => { setInfo(false); setDinero(m); }} pokemon={() => { setInfo(false); setPokemon(true); }} />}
      {chat?.con && <HojaPokemon abierta={pokemon} cerrar={() => setPokemon(false)} chat={chat.id} con={chat.con}
        hecho={() => { setPokemon(false); abajo.current = true; void nuevos(); refrescar(URL_LISTA); refrescar("/api/citizen/pokemon"); }} />}
      {chat && <HojaDenuncia d={denunciar} chat={chat.id} cerrar={() => setDenunciar(null)} />}
      {chat?.con && <HojaDinero modo={dinero} cambiarModo={setDinero} cerrar={() => setDinero(null)} chat={chat.id} con={chat.con} banco={banco.datos}
        hecho={() => { abajo.current = true; void nuevos(); refrescar(URL_BANCO); refrescar(URL_LISTA); }} />}
      <Autorizar abierta={!!pagando} cerrar={() => setPagando(null)} conPasskey={!!banco.datos?.cuenta?.passkeys.length}
        resumen={pagando?.dinero && <ResumenDinero persona={autorDe(pagando.autor)} importe={pagando.dinero.importe} concepto={pagando.dinero.concepto} />}
        firmar={pagarSolicitud} />
    </div>
  );
}

function Burbuja({ m, mio, grupo, seguido, autor, leido, abrirMenu, verFoto, responder, alCargar, estado, pagar, rechazar }: {
  m: Mensaje; mio: boolean; grupo: boolean; seguido: boolean; autor: P; leido: boolean;
  abrirMenu: () => void; verFoto: (u: string) => void; responder: () => void; alCargar: () => void;
  estado?: string; pagar: () => void; rechazar: () => void;
}) {
  const pulsado = useRef<number | null>(null);
  if (m.tipo === "sistema") return <div style={{ textAlign: "center", margin: "8px 20px" }}>
    <span style={{ display: "inline-block", fontSize: 12.5, color: "var(--tinta-2)", padding: "4px 10px", borderRadius: 10, background: "color-mix(in srgb, var(--tinta-3) 12%, transparent)" }}>{m.texto}</span></div>;
  if (m.pokemon) return <TarjetaPokemon m={m} mio={mio} autor={autor} abrirMenu={abrirMenu} />;
  if (m.dinero) return <TarjetaDinero m={m} mio={mio} autor={autor} estado={estado} pagar={pagar} rechazar={rechazar} abrirMenu={abrirMenu} />;
  const color = colorAutor(m.autor);
  const empezarPulsar = () => { pulsado.current = window.setTimeout(() => { pulsado.current = null; navigator.vibrate?.(12); abrirMenu(); }, 450); };
  const soltar = () => { if (pulsado.current) { window.clearTimeout(pulsado.current); pulsado.current = null; } };
  const foto = m.foto && !m.borrado;
  return (
    <motion.div initial={m.local ? { opacity: 0, y: 10, scale: .97 } : false} animate={{ opacity: 1, y: 0, scale: 1 }} transition={muelle}
      style={{ display: "flex", justifyContent: mio ? "flex-end" : "flex-start", alignItems: "flex-end", gap: 6, marginTop: seguido ? 2 : 8 }}>
      {grupo && !mio && <span style={{ width: 28, flexShrink: 0 }}>{!seguido && <Avatar id={autor.id} avatar={autor.avatar} tam={28} />}</span>}
      <motion.div drag={m.local || m.borrado ? false : "x"} dragConstraints={{ left: 0, right: 0 }} dragElastic={{ left: 0, right: .35 }} dragSnapToOrigin
        onDragEnd={(_, i) => { if (i.offset.x > 60) responder(); }}
        onPointerDown={empezarPulsar} onPointerUp={soltar} onPointerLeave={soltar} onPointerCancel={soltar}
        onContextMenu={e => { e.preventDefault(); abrirMenu(); }}
        style={{ maxWidth: "78%", minWidth: 0, borderRadius: 18, padding: foto ? 4 : "7px 11px 6px", position: "relative", touchAction: "pan-y",
          borderBottomRightRadius: mio && !seguido ? 6 : 18, borderBottomLeftRadius: !mio && !seguido ? 6 : 18,
          ...(mio ? { background: BURBUJA, color: "#fff", boxShadow: "0 4px 14px rgba(34,174,214,.25)" }
            : { background: "var(--vidrio-fuerte)", border: "1px solid var(--vidrio-borde)", boxShadow: "var(--sombra)" }),
          opacity: m.local?.estado === "error" ? .65 : 1, WebkitUserSelect: "none", userSelect: "none" }}>
        {grupo && !mio && !seguido && <div style={{ fontSize: 12.5, fontWeight: 650, color, padding: foto ? "3px 8px 4px" : "0 0 2px" }}>{llamar(autor)}</div>}
        {m.respondeA && !m.borrado && <div style={{ borderLeft: `3px solid ${mio ? "rgba(255,255,255,.85)" : colorAutor(m.respondeA.autor.id)}`, borderRadius: 8, padding: "4px 8px", margin: foto ? "0 0 4px" : "1px 0 5px",
          background: mio ? "rgba(255,255,255,.18)" : "color-mix(in srgb, var(--tinta-3) 12%, transparent)" }}>
          <div style={{ fontSize: 12, fontWeight: 650, color: mio ? "#fff" : colorAutor(m.respondeA.autor.id) }}>{llamar(m.respondeA.autor)}</div>
          <div style={{ fontSize: 12.5, opacity: .85, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.respondeA.texto}</div>
        </div>}
        {m.borrado ? <span style={{ fontStyle: "italic", opacity: .7, fontSize: 14.5 }}>Mensaje eliminado</span> : <>
          {foto && <button onClick={() => !m.local && verFoto(m.foto!)} style={{ display: "block", borderRadius: 14, overflow: "hidden", position: "relative" }} aria-label="Ver foto">
            <img src={m.foto!} alt="Foto" onLoad={alCargar} style={{ display: "block", maxWidth: "min(260px, 64vw)", maxHeight: 320, objectFit: "cover", minWidth: 120, minHeight: 80, background: "rgba(127,127,127,.15)" }} />
            {m.local?.estado === "enviando" && <span style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "rgba(0,0,0,.25)", color: "#fff" }}><Loader2 className="ap-gira" size={26} /></span>}
          </button>}
          {m.texto && <span style={{ display: "block", whiteSpace: "pre-wrap", wordBreak: "break-word", fontSize: 15.5, lineHeight: 1.35, padding: foto ? "5px 7px 0" : 0 }}>{m.texto}</span>}
        </>}
        <span style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 3, fontSize: 11, opacity: .75, marginTop: 1, padding: foto ? "0 7px 3px" : 0 }}>
          {hora(m.fecha)}
          {mio && (m.local?.estado === "enviando" ? <Clock size={12} />
            : m.local?.estado === "error" ? <button onClick={m.local.reintentar} style={{ color: "#fff", display: "inline-flex", alignItems: "center", gap: 3, fontWeight: 700 }} aria-label="Reintentar"><AlertCircle size={13} />Reintentar</button>
            : leido ? <CheckCheck size={14} color="#0d3b6e" strokeWidth={2.4} aria-label="Leído" /> : <Check size={13} aria-label="Enviado" />)}
        </span>
      </motion.div>
    </motion.div>
  );
}

function MenuMensaje({ m, mio, cerrar, responder, borrar, denunciar, puedeResponder }: {
  m: Mensaje | null; mio: boolean; cerrar: () => void; responder: () => void; borrar: () => void; denunciar: () => void; puedeResponder: boolean;
}) {
  return (
    <Hoja abierta={!!m} cerrar={cerrar} titulo="Mensaje">
      {m && <>
        <p className="ap-sub" style={{ margin: "0 4px 12px", fontSize: 14, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical" }}>
          {m.tipo === "foto" ? `📷 ${m.texto || "Foto"}` : m.texto} · {new Date(m.fecha).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" })}</p>
        <div className="g ap-lista">
          {puedeResponder && <Fila icono={<Reply size={17} />} color={TURQ} titulo="Responder" onClick={responder} />}
          {m.texto && !m.dinero && !m.pokemon && <Fila icono={<Copy size={17} />} color="#8e8e93" titulo="Copiar texto" onClick={() => { void navigator.clipboard?.writeText(m.texto!); avisar("Copiado"); cerrar(); }} />}
          {mio ? (m.tipo === "pago" || m.tipo === "solicitud" || m.tipo === "pokemon" ? null : <Fila icono={<Trash2 size={17} />} color="var(--mal)" titulo="Eliminar para todos" onClick={borrar} />)
            : <Fila icono={<Flag size={17} />} color="var(--mal)" titulo="Denunciar mensaje" sub="Lo revisará la administración" onClick={denunciar} />}
        </div>
      </>}
    </Hoja>
  );
}

function HojaFoto({ foto, cerrar, enviar }: { foto: { url: string } | null; cerrar: () => void; enviar: (pie: string) => void }) {
  const [pie, setPie] = useState("");
  useEffect(() => { if (foto) setPie(""); }, [foto]);
  return (
    <Hoja abierta={!!foto} cerrar={cerrar} titulo="Enviar foto">
      {foto && <>
        <img src={foto.url} alt="" style={{ display: "block", width: "100%", maxHeight: "48vh", objectFit: "contain", borderRadius: 16, background: "rgba(127,127,127,.12)", marginBottom: 12 }} />
        <div style={{ display: "flex", gap: 8 }}>
          <input className="ap-input" value={pie} maxLength={500} onChange={e => setPie(e.target.value)} placeholder="Añade un comentario…" aria-label="Comentario de la foto"
            onKeyDown={e => { if (e.key === "Enter") enviar(pie); }} />
          <button onClick={() => enviar(pie)} aria-label="Enviar foto" style={{ width: 46, height: 46, borderRadius: "50%", flexShrink: 0, display: "grid", placeItems: "center", color: "#fff", background: BURBUJA }}><Send size={19} /></button>
        </div>
      </>}
    </Hoja>
  );
}

function VisorFoto({ url, cerrar }: { url: string | null; cerrar: () => void }) {
  useEffect(() => {
    if (!url) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") cerrar(); };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [url, cerrar]);
  return (
    <AnimatePresence>
      {url && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={cerrar}
        style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(0,0,0,.92)", display: "grid", placeItems: "center", padding: "calc(env(safe-area-inset-top) + 50px) 10px calc(env(safe-area-inset-bottom) + 20px)" }}>
        <motion.img src={url} alt="Foto" initial={{ scale: .92 }} animate={{ scale: 1 }} transition={muelle} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", borderRadius: 6 }} onClick={e => e.stopPropagation()} />
        <button onClick={cerrar} aria-label="Cerrar" style={{ position: "fixed", top: "calc(env(safe-area-inset-top) + 10px)", right: 12, width: 40, height: 40, borderRadius: "50%", display: "grid", placeItems: "center", color: "#fff", background: "rgba(255,255,255,.16)" }}><X size={22} /></button>
      </motion.div>}
    </AnimatePresence>
  );
}

function HojaInfo({ abierta, cerrar, chat, yoId, recargar, denunciar, dinero, pokemon }: {
  abierta: boolean; cerrar: () => void; chat: ChatInfo; yoId: string; recargar: () => Promise<void>;
  denunciar: (d: { denunciado: string }) => void; dinero: (m: "enviar" | "pedir") => void; pokemon: () => void;
}) {
  const [, ir] = useLocation();
  const [ocupado, setOcupado] = useState(false);
  const [editar, setEditar] = useState(false);
  const [nombre, setNombre] = useState(chat.nombre || "");
  const [descripcion, setDescripcion] = useState(chat.descripcion || "");
  const [añadir, setAñadir] = useState(false);
  const [miembro, setMiembro] = useState<Miembro | null>(null);
  const fotoRef = useRef<HTMLInputElement>(null);
  const base = `${URL_LISTA}/${chat.id}`;
  const admin = chat.yo.rol === "admin";
  useEffect(() => { if (abierta) { setEditar(false); setNombre(chat.nombre || ""); setDescripcion(chat.descripcion || ""); setAñadir(false); } }, [abierta, chat.nombre, chat.descripcion]);

  async function hacer(f: () => Promise<unknown>, ok?: string, luego?: () => void) {
    setOcupado(true);
    try { await f(); if (ok) avisar(ok); await recargar(); refrescar(URL_LISTA); luego?.(); }
    catch (e) { avisar((e as Error).message); } finally { setOcupado(false); }
  }
  const json = (method: string, cuerpo?: unknown) => ({ method, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });

  const cabecera: ReactNode = (
    <div style={{ display: "grid", justifyItems: "center", gap: 6, textAlign: "center", marginBottom: 16 }}>
      <div style={{ position: "relative" }}>
        <FotoChat c={chat} tam={92} />
        {chat.tipo === "grupo" && admin && <button className="g" onClick={() => fotoRef.current?.click()} aria-label="Cambiar la foto del grupo"
          style={{ position: "absolute", right: -4, bottom: -4, width: 34, height: 34, borderRadius: "50%", display: "grid", placeItems: "center" }}><ImagePlus size={16} /></button>}
        <input ref={fotoRef} type="file" accept="image/*" hidden onChange={e => {
          const f = e.target.files?.[0]; e.target.value = "";
          if (f) void hacer(async () => subir(`${base}/foto`, await comprimir(f)), "Foto del grupo cambiada");
        }} />
      </div>
      <strong style={{ fontSize: 21 }}>{chat.tipo === "grupo" ? chat.nombre : llamar(chat.con)}</strong>
      <span className="ap-sub" style={{ fontSize: 14 }}>{chat.tipo === "grupo" ? `Grupo · ${chat.miembros.length} personas` : chat.con?.usuario ? `@${chat.con.usuario}` : ""}</span>
      {chat.tipo === "grupo" && chat.descripcion && <p style={{ margin: "4px 8px 0", fontSize: 14.5, lineHeight: 1.45, whiteSpace: "pre-wrap" }}>{chat.descripcion}</p>}
    </div>
  );

  return (
    <Hoja abierta={abierta} cerrar={cerrar} titulo={chat.tipo === "grupo" ? "Info del grupo" : "Info del contacto"}>
      {cabecera}
      {chat.tipo === "directo" && chat.con && <>
        {!chat.bloqueado && !chat.meBloquea && <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 14 }}>
          <button className="g" style={{ padding: "12px 8px", borderRadius: 16, display: "grid", justifyItems: "center", gap: 5, fontSize: 13, fontWeight: 600 }}
            onClick={() => dinero("enviar")}>
            <Send size={20} color={TURQ} />Enviar Ᵽ</button>
          <button className="g" style={{ padding: "12px 8px", borderRadius: 16, display: "grid", justifyItems: "center", gap: 5, fontSize: 13, fontWeight: 600 }}
            onClick={() => dinero("pedir")}>
            <HandCoins size={20} color={TURQ} />Pedir Ᵽ</button>
          <button className="g" style={{ padding: "12px 8px", borderRadius: 16, display: "grid", justifyItems: "center", gap: 5, fontSize: 13, fontWeight: 600 }}
            onClick={pokemon}>
            <img src="/rotomi.png" alt="" height={20} style={{ width: "auto" }} />Pokémon</button>
        </div>}
      </>}

      {chat.tipo === "grupo" && admin && (editar ? <div className="g" style={{ padding: 14, borderRadius: 18, marginBottom: 14 }}>
        <label className="ap-campo"><span>Nombre</span><input className="ap-input" value={nombre} maxLength={60} onChange={e => setNombre(e.target.value)} /></label>
        <label className="ap-campo"><span>Descripción</span><textarea className="ap-input" rows={3} value={descripcion} maxLength={300} onChange={e => setDescripcion(e.target.value)} style={{ resize: "none" }} /></label>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="ap-btn-2" onClick={() => setEditar(false)}>Cancelar</button>
          <button className="ap-btn" style={{ background: BURBUJA }} disabled={ocupado || !nombre.trim()} onClick={() => void hacer(() => api(base, json("PATCH", { nombre, descripcion })), "Guardado", () => setEditar(false))}>Guardar</button>
        </div>
      </div> : null)}

      <div className="g ap-lista" style={{ marginBottom: 14 }}>
        <div className="ap-fila"><span className="ap-fila-ico" style={{ background: "#8e8e93" }}>{chat.yo.silenciado ? <BellOff size={17} /> : <Bell size={17} />}</span>
          <span className="ap-fila-txt"><strong>Silenciar avisos</strong></span>
          <Interruptor etiqueta="Silenciar avisos" valor={chat.yo.silenciado} cambiar={v => void hacer(() => api(base, json("PATCH", { silenciado: v })), v ? "Chat silenciado" : "Avisos activados")} /></div>
        {chat.tipo === "grupo" && admin && !editar && <Fila icono={<Pencil size={17} />} color={TURQ} titulo="Editar nombre y descripción" onClick={() => setEditar(true)} />}
      </div>

      {chat.tipo === "grupo" && <>
        <div className="ap-seccion">{chat.miembros.length} personas</div>
        <div className="g ap-lista" style={{ marginBottom: 14 }}>
          {admin && <Fila icono={<UserPlus size={17} />} color={TURQ} titulo="Añadir personas" onClick={() => setAñadir(a => !a)} />}
          {chat.miembros.map(m => <Fila key={m.id} icono={<Avatar id={m.id} avatar={m.avatar} tam={34} />} color="transparent"
            titulo={m.id === yoId ? "Tú" : llamar(m)} sub={m.usuario ? `@${m.usuario}` : undefined}
            derecha={m.rol === "admin" ? <span className="ap-chip" style={{ padding: "3px 8px", fontSize: 11.5, color: TURQ, background: "color-mix(in srgb, #22aed6 14%, transparent)" }}><Crown size={12} />Admin</span> : undefined}
            flecha={false} onClick={admin && m.id !== yoId ? () => setMiembro(m) : undefined} />)}
        </div>
        {añadir && <div style={{ marginBottom: 14 }}><BuscarGente autoFocus fuera={chat.miembros.map(m => m.id)}
          elegir={p => void hacer(() => api(`${base}/miembros`, json("POST", { ids: [p.id] })), `${corto(p)} añadido`)} /></div>}
      </>}

      <div className="g ap-lista">
        {chat.tipo === "directo" && chat.con && <>
          <Fila icono={chat.bloqueado ? <ShieldCheck size={17} /> : <ShieldBan size={17} />} color="var(--mal)" titulo={chat.bloqueado ? `Desbloquear a ${corto(chat.con)}` : `Bloquear a ${corto(chat.con)}`}
            sub={chat.bloqueado ? undefined : "No podrá escribirte ni añadirte a grupos"}
            onClick={() => void hacer(() => api(`${URL_LISTA}/bloqueos`, json("POST", { a: chat.con!.id, bloquear: !chat.bloqueado })), chat.bloqueado ? "Desbloqueado" : "Bloqueado")} />
          <Fila icono={<Flag size={17} />} color="var(--mal)" titulo={`Denunciar a ${corto(chat.con)}`} onClick={() => denunciar({ denunciado: chat.con!.id })} />
          <Fila icono={<Trash2 size={17} />} color="var(--mal)" titulo="Eliminar chat" sub="Desaparece de tu lista hasta que haya un mensaje nuevo"
            onClick={() => void hacer(() => api(`${base}/miembros/${yoId}`, json("DELETE")), "Chat eliminado", () => ir("/whatup"))} />
        </>}
        {chat.tipo === "grupo" && <Fila icono={<LogOut size={17} />} color="var(--mal)" titulo="Salir del grupo"
          onClick={() => { if (confirm(`¿Salir de «${chat.nombre}»?`)) void hacer(() => api(`${base}/miembros/${yoId}`, json("DELETE")), "Has salido del grupo", () => ir("/whatup")); }} />}
      </div>
      {ocupado && <div style={{ textAlign: "center", marginTop: 12 }}><Loader2 className="ap-gira" size={20} /></div>}

      <Hoja abierta={!!miembro} cerrar={() => setMiembro(null)} titulo={miembro ? llamar(miembro) : ""}>
        {miembro && <div className="g ap-lista">
          {miembro.rol === "admin"
            ? <Fila icono={<Crown size={17} />} color="#8e8e93" titulo="Quitar como admin" onClick={() => void hacer(() => api(`${base}/admins/${miembro.id}`, json("POST", { admin: false })), "Ya no es admin", () => setMiembro(null))} />
            : <Fila icono={<Crown size={17} />} color={TURQ} titulo="Hacer admin del grupo" onClick={() => void hacer(() => api(`${base}/admins/${miembro.id}`, json("POST", { admin: true })), "Ahora es admin", () => setMiembro(null))} />}
          <Fila icono={<UserMinus size={17} />} color="var(--mal)" titulo="Eliminar del grupo" onClick={() => void hacer(() => api(`${base}/miembros/${miembro.id}`, json("DELETE")), "Eliminado del grupo", () => setMiembro(null))} />
        </div>}
      </Hoja>
    </Hoja>
  );
}

function HojaDenuncia({ d, chat, cerrar }: { d: { mensaje?: number; denunciado: string } | null; chat: string; cerrar: () => void }) {
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { if (d) setMotivo(""); }, [d]);
  async function enviar() {
    setOcupado(true);
    try {
      await api(`${URL_LISTA}/denuncias`, { method: "POST", body: JSON.stringify({ chat, ...d, motivo }) });
      avisar("Denuncia enviada. Gracias."); cerrar();
    } catch (e) { avisar((e as Error).message); } finally { setOcupado(false); }
  }
  return (
    <Hoja abierta={!!d} cerrar={cerrar} titulo={d?.mensaje ? "Denunciar mensaje" : "Denunciar"}>
      <p className="ap-sub" style={{ margin: "0 4px 12px", fontSize: 14, lineHeight: 1.45 }}>La administración del Estado Paniense recibirá {d?.mensaje ? "una copia del mensaje" : "tu denuncia"} y lo revisará. La otra persona no sabrá que has sido tú.</p>
      <label className="ap-campo"><span>¿Qué ha pasado?</span>
        <textarea className="ap-input" rows={3} value={motivo} maxLength={500} onChange={e => setMotivo(e.target.value)} placeholder="Acoso, estafa, spam…" style={{ resize: "none" }} /></label>
      <button className="ap-btn" style={{ background: "var(--mal)" }} disabled={ocupado || motivo.trim().length < 3} onClick={() => void enviar()}>
        {ocupado ? <Loader2 size={18} className="ap-gira" /> : <Flag size={18} />}Enviar denuncia</button>
    </Hoja>
  );
}

export default function WhatUP({ yo }: { yo: Yo }) {
  const [, p] = useRoute("/whatup/:id");
  return p?.id ? <Conversacion key={p.id} id={p.id} yo={yo} /> : <Bandeja yo={yo} />;
}

// ── Dinero en el chat ───────────────────────────────────────────────────────
const ESTADOS: Record<string, { t: string; c: string }> = {
  pendiente: { t: "Pendiente", c: "#b26a00" }, pagada: { t: "Pagada", c: "#1f8a4c" },
  rechazada: { t: "Rechazada", c: "#c2283e" }, cancelada: { t: "Cancelada", c: "#8e8e93" },
};

function ResumenDinero({ persona, importe, concepto, pedir }: { persona: P | null; importe: number; concepto?: string | null; pedir?: boolean }) {
  return <div style={{ display: "grid", justifyItems: "center", gap: 4 }}>
    {persona && <Avatar id={persona.id} avatar={persona.avatar} tam={46} />}
    <div style={{ fontSize: 30, fontWeight: 760 }}>{pd(importe)}</div>
    <div style={{ color: "var(--tinta-2)", fontSize: 14 }}>{pedir ? "a" : "para"} {llamar(persona)}</div>
    {concepto && <div style={{ fontSize: 13, color: "var(--tinta-3)" }}>«{concepto}»</div>}
  </div>;
}

function TarjetaDinero({ m, mio, autor, estado, pagar, rechazar, abrirMenu }: {
  m: Mensaje; mio: boolean; autor: P; estado?: string; pagar: () => void; rechazar: () => void; abrirMenu: () => void;
}) {
  const d = m.dinero!;
  const pago = m.tipo === "pago";
  const e = !pago ? ESTADOS[estado || "pendiente"] ?? ESTADOS.pendiente : null;
  const pendiente = !pago && (estado || "pendiente") === "pendiente";
  const titulo = pago ? (mio ? "Has enviado" : `${corto(autor)} te ha enviado`) : (mio ? "Has pedido" : `${corto(autor)} te pide`);
  return (
    <motion.div initial={false} animate={{ opacity: 1 }} style={{ display: "flex", justifyContent: mio ? "flex-end" : "flex-start", marginTop: 8 }}>
      <div onContextMenu={ev => { ev.preventDefault(); abrirMenu(); }}
        style={{ width: "min(272px, 78%)", borderRadius: 20, overflow: "hidden", boxShadow: "var(--sombra)", border: "1px solid var(--vidrio-borde)", background: "var(--vidrio-fuerte)" }}>
        <div style={{ padding: "12px 14px 10px", color: "#fff", background: pago ? "linear-gradient(135deg,#2bb673,#1f8a4c)" : BURBUJA, position: "relative" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 650, opacity: .92 }}>
            <img src="/app/buckme.png" alt="" height={14} style={{ width: "auto", filter: "brightness(0) invert(1)" }} />{pago ? "BuckMe · Pago" : "BuckMe · Solicitud"}</div>
          <div style={{ fontSize: 13.5, marginTop: 8, opacity: .95 }}>{titulo}</div>
          <div style={{ fontSize: 30, fontWeight: 780, letterSpacing: "-.02em", lineHeight: 1.1 }}>{pd(d.importe)}</div>
          {d.concepto && <div style={{ fontSize: 13.5, marginTop: 3, opacity: .92, wordBreak: "break-word" }}>«{d.concepto}»</div>}
        </div>
        <div style={{ padding: "8px 12px 10px", display: "grid", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12.5, color: "var(--tinta-2)" }}>
            {pago ? <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "#1f8a4c", fontWeight: 650 }}><Check size={14} />{mio ? "Enviado" : "Recibido en tu cuenta"}</span>
              : <span style={{ fontWeight: 650, color: e!.c }}>{e!.t}</span>}
            <span>{hora(m.fecha)}</span>
          </div>
          {pendiente && (mio
            ? <button className="ap-btn-2" style={{ padding: "8px 10px", fontSize: 14 }} onClick={rechazar}><Ban size={15} />Cancelar solicitud</button>
            : <div style={{ display: "flex", gap: 8 }}>
              <button className="ap-btn-2" style={{ padding: "8px 10px", fontSize: 14 }} onClick={rechazar}>Rechazar</button>
              <button className="ap-btn" style={{ padding: "8px 10px", fontSize: 14, background: BURBUJA }} onClick={pagar}>Pagar</button>
            </div>)}
        </div>
      </div>
    </motion.div>
  );
}

// ── Rotomi en el chat ──────────────────────────────────────────────────────
const spritePokemon = (id: number, shiny: boolean) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${shiny ? "shiny/" : ""}${id}.png`;
const artePokemon = (id: number, shiny: boolean) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${shiny ? "shiny/" : ""}${id}.png`;
const ROTOMI = "linear-gradient(140deg,#7a1fa2 0%,#c2185b 60%,#ff7043 130%)";

function TarjetaPokemon({ m, mio, autor, abrirMenu }: { m: Mensaje; mio: boolean; autor: P; abrirMenu: () => void }) {
  const p = m.pokemon!;
  const [, ir] = useLocation();
  const [mal, setMal] = useState(false);
  return (
    <motion.div initial={false} animate={{ opacity: 1 }} style={{ display: "flex", justifyContent: mio ? "flex-end" : "flex-start", marginTop: 8 }}>
      <div onContextMenu={ev => { ev.preventDefault(); abrirMenu(); }}
        style={{ width: "min(250px, 74%)", borderRadius: 20, overflow: "hidden", boxShadow: "var(--sombra)", border: "1px solid var(--vidrio-borde)", background: "var(--vidrio-fuerte)" }}>
        <div style={{ padding: "10px 14px 4px", color: "#fff", background: ROTOMI, position: "relative" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 650, opacity: .95 }}>
            <img src="/rotomi.png" alt="" height={16} style={{ width: "auto" }} />Rotomi · {mio ? "Has enviado" : `${corto(autor)} te ha enviado`}</div>
          <div style={{ display: "grid", placeItems: "center", height: 120 }}>
            {mal ? <span aria-hidden style={{ fontSize: 54 }}>❔</span>
              : <img src={artePokemon(p.id, p.shiny)} alt={p.nombre} loading="lazy" onError={() => setMal(true)}
                style={{ height: 112, width: 112, objectFit: "contain", filter: "drop-shadow(0 6px 12px rgba(0,0,0,.3))" }} />}
          </div>
        </div>
        <div style={{ padding: "8px 12px 10px", display: "grid", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
            <b style={{ fontSize: 17, textTransform: "capitalize" }}>{p.shiny ? "✨ " : ""}{p.nombre}</b>
            <span style={{ fontSize: 13, color: "var(--tinta-2)" }}>Nv. {p.nivel} · #{p.id}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12.5, color: "var(--tinta-2)" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "#c2185b", fontWeight: 650 }}><Check size={14} />{mio ? "Transferido" : "Ya está en tu PC"}</span>
            <span>{hora(m.fecha)}</span>
          </div>
          {!mio && <button className="ap-btn-2" style={{ padding: "7px 10px", fontSize: 14 }} onClick={() => ir("/rotomi")}>Ver en Rotomi</button>}
        </div>
      </div>
    </motion.div>
  );
}

type CapturaRotomi = { id: number | null; pokemon_id: number; pokemon_name: string; level: number; is_shiny: boolean };

/** Elegir una captura propia y transferirla a la otra persona del chat. */
function HojaPokemon({ abierta, cerrar, chat, con, hecho }: { abierta: boolean; cerrar: () => void; chat: string; con: P; hecho: () => void }) {
  const [lista, setLista] = useState<CapturaRotomi[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [elegido, setElegido] = useState<CapturaRotomi | null>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    if (!abierta) return;
    setElegido(null); setQ(""); setError(null);
    api<{ captures: CapturaRotomi[] }>("/api/citizen/pokemon").then(r => setLista(r.captures)).catch(e => setError((e as Error).message));
  }, [abierta]);
  const filtradas = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (lista ?? []).filter(c => c.id && (!t || c.pokemon_name.toLowerCase().includes(t) || String(c.pokemon_id) === t));
  }, [lista, q]);
  async function enviar() {
    if (!elegido?.id) return;
    setOcupado(true);
    try {
      await api("/api/citizen/pokemon/transfer", { method: "POST", body: JSON.stringify({ captureId: elegido.id, recipientId: con.id, chat }) });
      navigator.vibrate?.([20, 40, 20]);
      avisar(`${elegido.pokemon_name} enviado a ${llamar(con)}`);
      hecho();
    } catch (e) { avisar((e as Error).message); }
    finally { setOcupado(false); }
  }
  return (
    <Hoja abierta={abierta} cerrar={cerrar} titulo={elegido ? <span style={{ textTransform: "capitalize" }}>Enviar {elegido.pokemon_name}</span> : "Enviar un Pokémon"}>
      {elegido ? <div style={{ textAlign: "center" }}>
        <img src={artePokemon(elegido.pokemon_id, elegido.is_shiny)} alt="" style={{ width: 150, height: 150, objectFit: "contain" }} />
        <div style={{ fontSize: 15, color: "var(--tinta-2)", marginBottom: 6 }}>{elegido.is_shiny ? "✨ Shiny · " : ""}Nv. {elegido.level} · #{elegido.pokemon_id}</div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, margin: "6px 0 10px" }}>
          <Avatar id={con.id} avatar={con.avatar} tam={28} /><b>{llamar(con)}</b></div>
        <p className="ap-sub" style={{ fontSize: 13.5, lineHeight: 1.5 }}>Pasará a su PC de Rotomi y desaparecerá del tuyo. No se puede deshacer.</p>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="ap-btn ap-btn-2" style={{ flex: 1 }} onClick={() => setElegido(null)} disabled={ocupado}>Elegir otro</button>
          <button className="ap-btn" style={{ flex: 1, background: ROTOMI }} disabled={ocupado} onClick={() => void enviar()}>
            {ocupado ? <Loader2 size={18} className="ap-gira" /> : <Send size={18} />}Enviar</button>
        </div>
      </div> : <>
        <div style={{ marginBottom: 10 }}>
          <div style={{ position: "relative" }}><Search size={17} style={{ position: "absolute", left: 13, top: "50%", transform: "translateY(-50%)", color: "var(--tinta-3)" }} />
            <input className="ap-input" style={{ paddingLeft: 40 }} value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar en tu PC" aria-label="Buscar en tu PC" /></div></div>
        {error ? <p className="ap-aviso" style={{ color: "var(--mal)" }}>{error}</p>
          : !lista ? <div className="ap-vacio"><Loader2 className="ap-gira" size={22} /></div>
          : !filtradas.length ? <p className="ap-sub" style={{ textAlign: "center" }}>{lista.length ? "Ningún Pokémon coincide." : "Tu PC de Rotomi está vacío."}</p>
          : <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(76px, 1fr))", gap: 8, maxHeight: "52vh", overflowY: "auto", padding: 2 }}>
            {filtradas.slice(0, 120).map(c => <motion.button key={c.id} whileTap={{ scale: .92 }} className="g" onClick={() => setElegido(c)}
              aria-label={`${c.pokemon_name}${c.is_shiny ? " shiny" : ""}, nivel ${c.level}`}
              style={{ borderRadius: 16, padding: "6px 4px 8px", display: "grid", justifyItems: "center", gap: 2, position: "relative" }}>
              {c.is_shiny && <span aria-hidden style={{ position: "absolute", top: 4, right: 6, fontSize: 12 }}>✨</span>}
              <img src={spritePokemon(c.pokemon_id, c.is_shiny)} alt="" loading="lazy" style={{ width: 56, height: 56, imageRendering: "pixelated" }} />
              <span style={{ fontSize: 11.5, fontWeight: 600, textTransform: "capitalize", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.pokemon_name}</span>
              <span style={{ fontSize: 10.5, color: "var(--tinta-3)" }}>Nv. {c.level}</span>
            </motion.button>)}
          </div>}
      </>}
    </Hoja>
  );
}

type BancoDatos = ReturnType<typeof useBanco>["datos"];

/** Enviar o pedir Panedas sin salir del chat. Enviar pide el PIN o Face ID. */
function HojaDinero({ modo, cambiarModo, cerrar, chat, con, banco, hecho }: {
  modo: "enviar" | "pedir" | null; cambiarModo: (m: "enviar" | "pedir") => void; cerrar: () => void;
  chat: string; con: P; banco: BancoDatos; hecho: () => void;
}) {
  const [, ir] = useLocation();
  const [importe, setImporte] = useState("");
  const [concepto, setConcepto] = useState("");
  const [firmar, setFirmar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { if (modo) { setImporte(""); setConcepto(""); setFirmar(false); } }, [modo]);
  const valor = leerImporte(importe);
  const b = banco;
  const usado = b?.usado ?? { dia: 0, mes: 0 };
  const queda = b ? Math.min(b.limites.envio, b.limites.dia - usado.dia, b.limites.mes - usado.mes) : 0;
  const fallo = !importe || !b ? null : !(valor >= 1) ? "Escribe una cantidad"
    : valor > b.limites.envio ? `Máximo ${pd(b.limites.envio)} por envío`
    : modo === "enviar" && valor > queda ? `Hoy puedes enviar ${pd(Math.max(0, queda))} como mucho`
    : modo === "enviar" && valor > (b.saldo ?? 0) ? "No tienes saldo suficiente" : null;
  const listo = !!importe && valor >= 1 && !fallo;
  const cuerpo = { destino: con.id, importe: valor, concepto: concepto.trim() || null, chat };

  async function pedir() {
    setOcupado(true);
    try {
      await api(`${URL_BANCO}/pedir`, { method: "POST", body: JSON.stringify(cuerpo) });
      avisar(`Has pedido ${pd(valor)} a ${corto(con)}`); cerrar(); hecho();
    } catch (e) { avisar((e as Error).message); } finally { setOcupado(false); }
  }
  async function enviar(f: Firma) {
    await api(`${URL_BANCO}/enviar`, { method: "POST", body: JSON.stringify({ ...cuerpo, ...f }) });
    navigator.vibrate?.([20, 40, 20]);
    avisar(`Enviado: ${pd(valor)} a ${corto(con)}`); setFirmar(false); cerrar(); hecho();
  }

  return <>
    <Hoja abierta={!!modo && !firmar} cerrar={cerrar} titulo={<span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><img src="/app/buckme.png" alt="" height={20} style={{ width: "auto" }} />BuckMe</span>}>
      {!b ? <div className="ap-vacio"><Loader2 className="ap-gira" size={20} /></div>
        : !b.cuenta ? <div className="ap-vacio" style={{ display: "grid", gap: 10, justifyItems: "center" }}>
          <Lock size={22} />Para enviar o pedir Panedas necesitas abrir tu cuenta en el Banco.
          <button className="ap-btn" style={{ width: "auto" }} onClick={() => ir("/banco")}>Ir al Banco</button></div>
        : <>
          <div style={{ marginBottom: 14 }}><Segmentado id="wu-dinero" valor={modo ?? "enviar"} cambiar={cambiarModo} opciones={[{ v: "enviar", t: "Enviar" }, { v: "pedir", t: "Pedir" }]} /></div>
          <div style={{ display: "grid", justifyItems: "center", gap: 4, marginBottom: 6 }}>
            <Avatar id={con.id} avatar={con.avatar} tam={44} />
            <span style={{ fontSize: 14, color: "var(--tinta-2)" }}>{modo === "pedir" ? "Pedir a" : "Enviar a"} <b style={{ color: "var(--tinta)" }}>{llamar(con)}</b></span>
          </div>
          <label style={{ display: "flex", justifyContent: "center", alignItems: "baseline", gap: 6, margin: "6px 0 2px" }}>
            <input value={importe} onChange={ev => setImporte(ev.target.value.replace(/[^\d.]/g, "").slice(0, 9))} inputMode="numeric" placeholder="0" aria-label="Cantidad" autoFocus
              style={{ width: `${Math.max(1, importe.replace(/\D/g, "").length) + .4}ch`, minWidth: "1.4ch", fontSize: 44, fontWeight: 780, textAlign: "right", background: "none", border: 0, outline: "none", color: "var(--tinta)", padding: 0 }} />
            <span style={{ fontSize: 34, fontWeight: 760, color: "var(--tinta-2)" }}>Ᵽ</span>
          </label>
          <p style={{ textAlign: "center", fontSize: 13, margin: "0 0 12px", color: fallo ? "var(--mal)" : "var(--tinta-3)" }}>
            {fallo || (modo === "enviar" ? `Saldo ${pd(b.saldo ?? 0)}` : "Le saldrá en el chat para pagarte")}</p>
          <label className="ap-campo"><span>Concepto (opcional)</span>
            <input className="ap-input" value={concepto} maxLength={80} onChange={ev => setConcepto(ev.target.value)} placeholder="Cena, regalo, alquiler…" /></label>
          <button className="ap-btn" style={{ background: BURBUJA }} disabled={!listo || ocupado} onClick={() => modo === "pedir" ? void pedir() : setFirmar(true)}>
            {ocupado ? <Loader2 size={18} className="ap-gira" /> : modo === "pedir" ? <HandCoins size={18} /> : <Send size={18} />}
            {modo === "pedir" ? `Pedir ${listo ? pd(valor) : ""}` : `Enviar ${listo ? pd(valor) : ""}`}</button>
        </>}
    </Hoja>
    <Autorizar abierta={firmar} cerrar={() => setFirmar(false)} conPasskey={!!b?.cuenta?.passkeys.length}
      resumen={<ResumenDinero persona={con} importe={valor} concepto={concepto.trim() || null} />} firmar={enviar} />
  </>;
}
