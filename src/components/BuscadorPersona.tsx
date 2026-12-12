// Campo para elegir a una persona: se puede pegar su ID de Discord (como siempre)
// o buscarla por nombre, número de DPI o usuario de Discord.
import { useEffect, useId, useRef, useState } from "react";
import { Search, UserCheck, UserRound, X } from "lucide-react";

export type Persona = { id: string; usuario: string | null; nombre: string | null; dpi: string | null; region: string | null; verificado: boolean };

const ID = /^\d{15,22}$/;

type Props = {
  /** Endpoint de búsqueda, p. ej. "/api/tramitacion/personas". */
  url: string;
  /** ID de Discord elegido ("" si ninguno). */
  valor: string;
  onCambio: (id: string, persona: Persona | null) => void;
  soloVerificados?: boolean;
  required?: boolean;
  placeholder?: string;
  inputClassName?: string;
  /** Texto del error de validación si no se ha elegido a nadie. */
  aviso?: string;
};

export default function BuscadorPersona({ url, valor, onCambio, soloVerificados, required, placeholder, inputClassName, aviso }: Props) {
  const lista = useId();
  const input = useRef<HTMLInputElement>(null);
  const [texto, setTexto] = useState(valor);
  const [elegido, setElegido] = useState<Persona | null>(null);
  const [resultados, setResultados] = useState<Persona[] | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(0);
  const [cargando, setCargando] = useState(false);

  // Si el formulario se vacía desde fuera (tras enviar), vaciar también aquí.
  useEffect(() => { if (!valor) { setElegido(null); setTexto(t => (ID.test(t) ? "" : t)); } }, [valor]);

  useEffect(() => {
    const q = texto.trim();
    if (elegido || q.length < 2) { setResultados(null); setCargando(false); return; }
    setCargando(true);
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch(`${url}?${new URLSearchParams({ q, ...(soloVerificados ? { verificados: "1" } : {}) })}`, { credentials: "same-origin", cache: "no-store", signal: ctl.signal })
        .then(r => (r.ok ? r.json() : { personas: [] }))
        .then((d: { personas?: Persona[] }) => { setResultados(d.personas || []); setActivo(0); })
        .catch(() => {})
        .finally(() => { if (!ctl.signal.aborted) setCargando(false); });
    }, 250);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [texto, elegido, url, soloVerificados]);

  // Validación nativa del formulario.
  useEffect(() => {
    input.current?.setCustomValidity(!elegido && !ID.test(texto.trim()) && texto.trim()
      ? aviso || "Elige a una persona de la lista o escribe su ID de Discord." : "");
  }, [texto, elegido, aviso]);

  function elegir(p: Persona) {
    setElegido(p); setTexto(p.id); setAbierto(false); setResultados(null); onCambio(p.id, p);
  }
  function quitar() {
    setElegido(null); setTexto(""); onCambio("", null);
    setTimeout(() => input.current?.focus(), 0);
  }

  if (elegido) return <span className="bp-elegido">
    {elegido.verificado ? <UserCheck size={16} aria-hidden="true" /> : <UserRound size={16} aria-hidden="true" />}
    <span className="bp-txt"><b>{elegido.nombre || (elegido.usuario ? `@${elegido.usuario}` : elegido.id)}</b>
      <small>{[elegido.dpi, elegido.region, elegido.nombre && elegido.usuario ? `@${elegido.usuario}` : null, elegido.id].filter(Boolean).join(" · ")}{!elegido.verificado && " · sin DPI verificado"}</small></span>
    <button type="button" className="bp-quitar" onClick={quitar} aria-label="Cambiar de persona" title="Cambiar"><X size={15} /></button>
    <style>{estilos}</style>
  </span>;

  const visibles = abierto && texto.trim().length >= 2;
  return <span className="bp">
    <span className="bp-campo">
      <Search size={15} className="bp-lupa" aria-hidden="true" />
      <input ref={input} className={inputClassName} value={texto} required={required} autoComplete="off" spellCheck={false}
        placeholder={placeholder || "Nombre, DPI, @usuario o ID de Discord"}
        role="combobox" aria-expanded={visibles && !!resultados?.length} aria-controls={lista} aria-autocomplete="list"
        onFocus={() => setAbierto(true)} onBlur={() => setTimeout(() => setAbierto(false), 120)}
        onChange={e => { const v = e.target.value; setTexto(v); setAbierto(true); onCambio(ID.test(v.trim()) ? v.trim() : "", null); }}
        onKeyDown={e => {
          if (!resultados?.length) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setActivo(i => (i + 1) % resultados.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActivo(i => (i - 1 + resultados.length) % resultados.length); }
          else if (e.key === "Enter" && visibles) { e.preventDefault(); elegir(resultados[activo]); }
          else if (e.key === "Escape") setAbierto(false);
        }} />
    </span>
    {visibles && <span className="bp-lista" id={lista} role="listbox">
      {cargando && !resultados ? <span className="bp-vacio">Buscando…</span>
        : resultados && resultados.length === 0 ? <span className="bp-vacio">{ID.test(texto.trim()) ? "No consta en la web, pero puedes usar ese ID." : "Nadie coincide. Prueba con otro nombre, el DPI o el ID de Discord."}</span>
        : resultados?.map((p, i) => <span key={p.id} role="option" aria-selected={i === activo} className="bp-op"
            onMouseDown={e => { e.preventDefault(); elegir(p); }} onMouseEnter={() => setActivo(i)}>
            <b>{p.nombre || (p.usuario ? `@${p.usuario}` : p.id)}</b>
            <small>{[p.dpi, p.region, p.nombre && p.usuario ? `@${p.usuario}` : null].filter(Boolean).join(" · ") || p.id}{!p.verificado && " · sin DPI verificado"}</small>
          </span>)}
    </span>}
    <style>{estilos}</style>
  </span>;
}

const estilos = `
.bp{position:relative;display:block}
.bp-campo{position:relative;display:block}
.bp-campo input{width:100%;padding-left:34px!important;box-sizing:border-box}
.bp-lupa{position:absolute;left:12px;top:50%;transform:translateY(-50%);opacity:.55;pointer-events:none}
.bp-lista{position:absolute;z-index:40;left:0;right:0;top:calc(100% + 4px);display:block;max-height:300px;overflow:auto;padding:4px;border-radius:12px;
  background:var(--tm-surface-solid,#fff);color:var(--tm-ink,#2b2238);border:1px solid var(--tm-line,rgba(60,40,90,.16));box-shadow:0 12px 32px rgba(20,10,40,.18)}
.bp-op{display:flex;flex-direction:column;gap:1px;padding:8px 10px;border-radius:8px;cursor:pointer;font-weight:400;line-height:1.3}
.bp-op b{font-weight:600}
.bp-op small,.bp-elegido small{opacity:.7;font-size:.78rem}
.bp-op[aria-selected=true]{background:var(--rg-acc-bg,color-mix(in srgb,var(--tm-accent,#6e46a0) 16%,transparent))}
.bp-vacio{display:block;padding:10px;font-size:.85rem;opacity:.75;font-weight:400}
.bp-elegido{display:flex;align-items:center;gap:10px;padding:9px 10px 9px 12px;border-radius:12px;font-weight:400;
  background:var(--rg-ok-bg,rgba(40,160,90,.1));color:var(--rg-ok,#1d6b40);border:1px solid color-mix(in srgb,currentColor 25%,transparent)}
.bp-elegido .bp-txt{display:flex;flex-direction:column;min-width:0;flex:1;line-height:1.3}
.bp-elegido .bp-txt b{font-weight:600;overflow-wrap:anywhere}
.bp-quitar{flex:none;display:grid;place-items:center;width:30px;height:30px;border-radius:999px;border:0;background:transparent;color:inherit;cursor:pointer}
.bp-quitar:hover{background:color-mix(in srgb,currentColor 12%,transparent)}
`;
