import { useEffect, useMemo, useState } from "react";
import { Ban, Copy, Gauge, History, Search, ShieldAlert, Terminal, UserX, VolumeX } from "lucide-react";

export type ComandoAdmin = { bot: string; modulo: string; comando: string; descripcion: string; web?: "xp" | "moderacion" };

type Miembro = {
  id: string; enServidor: boolean; username: string | null; nombre: string | null; avatar: string | null;
  silenciadoHasta: string | null; esAdmin: boolean; nivel: number; totalXp: number; mensajes: number; dpi: string | null;
};
type Accion = { creado_en: string; admin_id: string; accion: string; objetivo_id: string | null; detalle: Record<string, unknown> };

const ID_RE = /^\d{15,22}$/;
const fmt = (n: number) => n.toLocaleString("es-ES");

async function api<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
  return d as T;
}

const ACCIONES_LEGIBLES: Record<string, string> = {
  addxp: "Añadió XP", quitxp: "Quitó XP", expulsar: "Expulsó", banear: "Baneó",
  desbanear: "Desbaneó", silenciar: "Silenció", "quitar-silencio": "Quitó el silencio",
};

export default function AdminPanel({ comandos }: { comandos: ComandoAdmin[] }) {
  const [objetivo, setObjetivo] = useState("");
  const [miembro, setMiembro] = useState<Miembro | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [cantidad, setCantidad] = useState("100");
  const [motivo, setMotivo] = useState("");
  const [minutos, setMinutos] = useState("60");
  const [historial, setHistorial] = useState<Accion[] | null>(null);
  const [filtro, setFiltro] = useState("");
  const [copiado, setCopiado] = useState("");

  const cargarHistorial = () => api<{ acciones: Accion[] }>("/api/admin/historial").then(d => setHistorial(d.acciones)).catch(() => setHistorial([]));
  useEffect(() => { void cargarHistorial(); }, []);

  async function buscar(id = objetivo.trim(), limpiar = true) {
    if (limpiar) setAviso(null);
    if (!ID_RE.test(id)) { setAviso({ tipo: "error", texto: "Escribe el ID de Discord del usuario (15–22 cifras)." }); return; }
    setBuscando(true);
    try { setMiembro(await api<Miembro>(`/api/admin/miembro/${id}`)); }
    catch (e) { setMiembro(null); setAviso({ tipo: "error", texto: (e as Error).message }); }
    finally { setBuscando(false); }
  }

  async function ejecutar(desc: string, fn: () => Promise<string>) {
    if (!window.confirm(`${desc}\n\n¿Confirmas la acción?`)) return;
    setOcupado(true); setAviso(null);
    try { setAviso({ tipo: "ok", texto: await fn() }); void cargarHistorial(); if (miembro) void buscar(miembro.id, false); }
    catch (e) { setAviso({ tipo: "error", texto: (e as Error).message }); }
    finally { setOcupado(false); }
  }

  const nombre = miembro?.nombre || miembro?.username || objetivo;
  const xp = (accion: "add" | "quit") => {
    const n = Number(cantidad);
    if (!Number.isInteger(n) || n < 1) { setAviso({ tipo: "error", texto: "La cantidad de XP debe ser un número entero positivo." }); return; }
    void ejecutar(`${accion === "add" ? "Añadir" : "Quitar"} ${fmt(n)} XP a ${nombre}.`, async () => {
      const r = await api<{ nivel: number; nivelAntes: number; totalXp: number; rolesError: string | null }>("/api/admin/xp", { usuario: miembro!.id, cantidad: n, accion });
      return `${accion === "add" ? "Añadidos" : "Retirados"} ${fmt(n)} XP a ${nombre}. Nivel ${r.nivelAntes} → ${r.nivel} · XP total ${fmt(r.totalXp)}.`
        + (r.rolesError ? ` Aviso con los roles de nivel: ${r.rolesError}` : "");
    });
  };
  const moderar = (accion: string, texto: string, extra: Record<string, unknown> = {}) =>
    void ejecutar(`${texto} a ${nombre}.${motivo ? `\nMotivo: ${motivo}` : ""}`, async () => {
      await api("/api/admin/moderacion", { accion, usuario: miembro?.id || objetivo.trim(), motivo, ...extra });
      return `${texto}: hecho.`;
    });

  const grupos = useMemo(() => {
    const q = filtro.trim().toLowerCase();
    const out = new Map<string, ComandoAdmin[]>();
    for (const c of comandos) {
      if (q && !`${c.comando} ${c.descripcion} ${c.modulo}`.toLowerCase().includes(q)) continue;
      const k = `${c.bot} · ${c.modulo}`;
      out.set(k, [...(out.get(k) || []), c]);
    }
    return Array.from(out.entries());
  }, [comandos, filtro]);

  const copiar = async (cmd: string) => {
    try { await navigator.clipboard.writeText(cmd); setCopiado(cmd); setTimeout(() => setCopiado(""), 1500); } catch { /* sin portapapeles */ }
  };

  return <div className="ad-wrap">
    <style>{ADMIN_CSS}</style>
    <p className="cp-notice ad-notice"><ShieldAlert size={15} aria-hidden="true" />
      Solo ves esta sección porque tienes el rol de administrador en Discord. Cada acción se comprueba de nuevo en el servidor y queda registrada.</p>

    <section className="ad-block">
      <div className="ad-h" role="heading" aria-level={3}><Search size={16} /> Buscar miembro</div>
      <form className="ad-row" onSubmit={e => { e.preventDefault(); void buscar(); }}>
        <input className="cp-input" inputMode="numeric" placeholder="ID de Discord, p. ej. 1034843093826031618" value={objetivo} onChange={e => setObjetivo(e.target.value.replace(/\D/g, ""))} aria-label="ID de Discord del miembro" />
        <button className="cp-btn" type="submit" disabled={buscando}>{buscando ? "Buscando…" : "Buscar"}</button>
      </form>
      {miembro && <div className="ad-member">
        {miembro.avatar ? <img src={miembro.avatar} alt="" width={52} height={52} /> : <span className="ad-avatar-ph" aria-hidden="true">?</span>}
        <div>
          <p className="ad-member-name">{miembro.nombre || "Sin nombre"} {miembro.username && <small>@{miembro.username}</small>}</p>
          <p className="ad-member-meta">
            {miembro.enServidor ? "En el servidor" : "No está en el servidor"} · Nivel {miembro.nivel} · {fmt(miembro.totalXp)} XP · {fmt(miembro.mensajes)} mensajes · {miembro.dpi ? `DPI ${miembro.dpi}` : "Sin DPI"}
            {miembro.esAdmin && " · Administrador"}
            {miembro.silenciadoHasta && new Date(miembro.silenciadoHasta) > new Date() && ` · Silenciado hasta ${new Date(miembro.silenciadoHasta).toLocaleString("es-ES")}`}
          </p>
        </div>
      </div>}
      {aviso && <p className={`ad-aviso ad-${aviso.tipo}`} role={aviso.tipo === "error" ? "alert" : "status"}>{aviso.texto}</p>}
    </section>

    <div className="ad-grid">
      <section className="ad-block">
        <div className="ad-h" role="heading" aria-level={3}><Gauge size={16} /> Niveles · /addxp y /quitxp</div>
        <p className="ad-sub">Usa la misma curva de niveles que el bot y ajusta los roles de nivel.</p>
        <div className="ad-row">
          <input className="cp-input" inputMode="numeric" value={cantidad} onChange={e => setCantidad(e.target.value.replace(/\D/g, ""))} aria-label="Cantidad de XP" />
          <button className="cp-btn" disabled={!miembro?.enServidor || ocupado} onClick={() => xp("add")}>Añadir XP</button>
          <button className="cp-btn cp-btn-light" disabled={!miembro?.enServidor || ocupado} onClick={() => xp("quit")}>Quitar XP</button>
        </div>
        {!miembro && <p className="ad-sub">Busca primero a un miembro.</p>}
      </section>

      <section className="ad-block">
        <div className="ad-h" role="heading" aria-level={3}><ShieldAlert size={16} /> Moderación</div>
        <p className="ad-sub">Equivale a /silenciar, /expulsar, /banear y /unban. El motivo se guarda en el registro de auditoría de Discord.</p>
        <input className="cp-input" placeholder="Motivo (obligatorio salvo para desbanear o quitar silencio)" value={motivo} maxLength={400} onChange={e => setMotivo(e.target.value)} aria-label="Motivo" />
        <div className="ad-row" style={{ marginTop: 10 }}>
          <input className="cp-input ad-min" inputMode="numeric" value={minutos} onChange={e => setMinutos(e.target.value.replace(/\D/g, ""))} aria-label="Minutos de silencio" />
          <span className="ad-sub">min</span>
          <button className="cp-btn cp-btn-light" disabled={!miembro?.enServidor || ocupado} onClick={() => moderar("silenciar", `Silenciar ${minutos} min`, { minutos: Number(minutos) })}><VolumeX size={15} />Silenciar</button>
          <button className="cp-btn cp-btn-light" disabled={!miembro?.enServidor || ocupado} onClick={() => moderar("quitar-silencio", "Quitar el silencio")}>Quitar silencio</button>
        </div>
        <div className="ad-row" style={{ marginTop: 10 }}>
          <button className="cp-btn ad-danger" disabled={!miembro?.enServidor || ocupado} onClick={() => moderar("expulsar", "Expulsar del servidor")}><UserX size={15} />Expulsar</button>
          <button className="cp-btn ad-danger" disabled={!ID_RE.test(miembro?.id || objetivo.trim()) || ocupado} onClick={() => moderar("banear", "Banear permanentemente")}><Ban size={15} />Banear</button>
          <button className="cp-btn cp-btn-light" disabled={!ID_RE.test(miembro?.id || objetivo.trim()) || ocupado} onClick={() => moderar("desbanear", "Desbanear")}>Desbanear</button>
        </div>
      </section>
    </div>

    <section className="ad-block">
      <div className="ad-h" role="heading" aria-level={3}><History size={16} /> Últimas acciones desde la web</div>
      {historial === null ? <p className="ad-sub">Cargando…</p> : historial.length === 0 ? <p className="ad-sub">Todavía no hay acciones registradas.</p> :
        <ul className="ad-log">{historial.map((a, i) => <li key={i}>
          <time>{new Date(a.creado_en).toLocaleString("es-ES")}</time>
          <span><strong>{ACCIONES_LEGIBLES[a.accion] || a.accion}</strong> · objetivo {a.objetivo_id || "—"} · admin {a.admin_id}
            {typeof a.detalle?.cantidad === "number" && ` · ${fmt(a.detalle.cantidad as number)} XP`}
            {typeof a.detalle?.motivo === "string" && a.detalle.motivo && ` · «${a.detalle.motivo}»`}</span>
        </li>)}</ul>}
    </section>

    <section className="ad-block">
      <div className="ad-h" role="heading" aria-level={3}><Terminal size={16} /> Todos los comandos de administración</div>
      <p className="ad-sub">Los marcados «en la web» se pueden hacer desde aquí. El resto, cópialos y lánzalos en Discord.</p>
      <input className="cp-input" placeholder="Filtrar comandos…" value={filtro} onChange={e => setFiltro(e.target.value)} aria-label="Filtrar comandos" style={{ margin: "8px 0 12px" }} />
      {grupos.map(([grupo, lista]) => <div key={grupo} className="ad-cmd-group">
        <p className="ad-cmd-title">{grupo}</p>
        <ul>{lista.map(c => <li key={c.bot + c.comando}>
          <code>{c.comando}</code>
          <span>{c.descripcion}</span>
          {c.web ? <em className="ad-tag">en la web</em> :
            <button type="button" className="ad-copy" onClick={() => copiar(c.comando)} aria-label={`Copiar ${c.comando}`}><Copy size={13} />{copiado === c.comando ? "Copiado" : "Copiar"}</button>}
        </li>)}</ul>
      </div>)}
    </section>
  </div>;
}

const ADMIN_CSS = `
.ad-wrap{display:grid;gap:16px}
.ad-notice{display:flex;gap:8px;align-items:flex-start}
.ad-notice svg{flex:none;margin-top:2px}
.ad-block{border-radius:18px;padding:16px;background:rgba(255,255,255,.45);border:1px solid rgba(131,102,147,.16)}
.ad-h{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:800;letter-spacing:0;margin:0 0 8px;color:var(--cp-ink)}
.ad-sub{font-size:12px;line-height:1.55;color:#6b5a72;margin:0}
.ad-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.ad-row .cp-input{flex:1 1 180px;width:auto}
.ad-row .cp-input.ad-min{flex:0 0 80px}
.ad-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px}
.ad-member{display:flex;gap:12px;align-items:center;margin-top:12px}
.ad-member img,.ad-avatar-ph{width:52px;height:52px;border-radius:16px;object-fit:cover;flex:none;display:grid;place-items:center;background:rgba(112,81,128,.12)}
.ad-member-name{font-weight:800;font-size:15px;margin:0}
.ad-member-name small{font-weight:600;color:#7b6a82;margin-left:6px}
.ad-member-meta{font-size:12px;color:#6b5a72;margin:3px 0 0}
.ad-aviso{margin:12px 0 0;font-size:12.5px;border-radius:12px;padding:10px 12px}
.ad-ok{background:rgba(22,163,74,.1);color:#166534}
.ad-error{background:rgba(220,38,38,.09);color:#991b1b}
.cp-btn.ad-danger{background:#b42318;border-color:#b42318}
.cp-btn:disabled{opacity:.45;cursor:not-allowed}
.ad-log{list-style:none;margin:0;padding:0;display:grid;gap:6px;font-size:12px}
.ad-log li{display:flex;gap:10px;flex-wrap:wrap}
.ad-log time{color:#7b6a82;min-width:140px}
.ad-cmd-group{margin-top:10px}
.ad-cmd-title{font-size:11px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#7b5c86;margin:0 0 6px}
.ad-cmd-group ul{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.ad-cmd-group li{display:grid;grid-template-columns:minmax(150px,auto) 1fr auto;gap:10px;align-items:center;font-size:12.5px;padding:6px 8px;border-radius:10px;background:rgba(255,255,255,.4)}
.ad-cmd-group code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace!important;font-weight:700;color:#5b2a67}
.ad-tag{font-style:normal;font-size:10.5px;font-weight:800;color:#166534;background:rgba(22,163,74,.12);padding:3px 8px;border-radius:99px;white-space:nowrap}
.ad-copy{display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;border-radius:9px;padding:5px 9px;border:1px solid rgba(131,102,147,.25);background:transparent;color:#665073;cursor:pointer}
@media(max-width:620px){.ad-cmd-group li{grid-template-columns:1fr auto}.ad-cmd-group li span{grid-column:1/-1;order:3}}
.cp-page[data-themed=true] .ad-block{background:var(--t-surface,rgba(255,255,255,.06));border-color:var(--t-edge,rgba(255,255,255,.12))}
.cp-page[data-themed=true] :is(.ad-sub,.ad-member-meta,.ad-log time,.ad-member-name small){color:var(--t-muted)}
.cp-page[data-themed=true] .ad-cmd-group li{background:color-mix(in srgb,var(--t-ink) 5%,transparent)}
.cp-page[data-themed=true] :is(.ad-cmd-group code,.ad-cmd-title){color:var(--t-accent-text)}
.cp-page[data-themed=true] .ad-copy{color:var(--t-ink);border-color:var(--t-edge)}
`;
