import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabaseClient";

// Donar panedas (Ᵽ) a un partido: la mitad va a su cuenta y la otra mitad al
// Estado. Se paga desde el banco con el PIN, igual que en la app.

const MIN = 10;
const MAX = 1000000;
const RAPIDOS = [100, 500, 1000, 5000];

export const pd = (n: number) => `${Math.round(n).toLocaleString("es-ES")} Ᵽ`;

/** Lo recaudado por el partido (público). */
export function useRecaudado(partidoId?: string, recarga = 0) {
  const [datos, setDatos] = useState<{ total: number; donaciones: number } | null>(null);
  useEffect(() => {
    if (!supabase || !partidoId) return;
    supabase.from("electa_partido_cuentas").select("total_recibido, donaciones").eq("partido_id", partidoId).limit(1)
      .then(({ data, error }) => {
        if (error) return;
        const f = data?.[0] as { total_recibido?: number; donaciones?: number } | undefined;
        setDatos({ total: Number(f?.total_recibido || 0), donaciones: Number(f?.donaciones || 0) });
      });
  }, [partidoId, recarga]);
  return datos;
}

export default function Donar({ siglas, color, onDonado, importeInicial }: { siglas: string; color: string; onDonado?: () => void; importeInicial?: number }) {
  const [importe, setImporte] = useState(String(importeInicial || 500));
  // Si otra parte de la página elige un importe (p. ej. una barra de donación), se aplica aquí.
  useEffect(() => { if (importeInicial) setImporte(String(importeInicial)); }, [importeInicial]);
  const [pin, setPin] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string; login?: boolean } | null>(null);

  const n = Number(importe);
  const valido = Number.isInteger(n) && n >= MIN && n <= MAX;
  const alPartido = valido ? Math.floor(n / 2) : 0;
  const alEstado = valido ? n - alPartido : 0;
  const volver = typeof window !== "undefined" ? window.location.pathname : "/";

  async function donar(e: React.FormEvent) {
    e.preventDefault();
    if (!valido || !/^\d{4,6}$/.test(pin)) return;
    setOcupado(true); setAviso(null);
    try {
      const r = await fetch("/api/citizen/aire/partidos/donar", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siglas, importe: n, pin }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 401 && !/PIN/i.test(d.error || "")) {
        setAviso({ ok: false, texto: "Inicia sesión con Discord para donar.", login: true });
      } else if (!r.ok) {
        setAviso({ ok: false, texto: d.error || "No se pudo hacer la donación." });
      } else {
        setAviso({ ok: true, texto: `¡Gracias! Has donado ${pd(n)}: ${pd(d.donacion?.al_partido ?? alPartido)} al ${siglas} y ${pd(d.donacion?.al_estado ?? alEstado)} al Estado.` });
        setPin("");
        onDonado?.();
      }
    } catch {
      setAviso({ ok: false, texto: "Sin conexión. Vuelve a intentarlo." });
    } finally { setOcupado(false); }
  }

  return (
    <form onSubmit={donar} className="w-full space-y-4" aria-label={`Donar al ${siglas}`}>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Importes rápidos">
        {RAPIDOS.map(v => (
          <button key={v} type="button" onClick={() => setImporte(String(v))} aria-pressed={n === v}
            className="rounded-full border-2 px-4 py-2 text-sm font-bold transition-colors"
            style={n === v ? { backgroundColor: color, borderColor: color, color: "#fff" } : { borderColor: `${color}55`, color }}>
            {pd(v)}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-semibold text-slate-700">
          Importe (Ᵽ)
          <input type="number" inputMode="numeric" min={MIN} max={MAX} step={1} value={importe} onChange={e => setImporte(e.target.value)} required
            className="mt-1 w-full rounded-xl border border-slate-300 px-4 py-3 text-lg font-bold text-slate-900 focus:outline-none focus:ring-2" style={{ ["--tw-ring-color" as string]: color }} />
        </label>
        <label className="block text-sm font-semibold text-slate-700">
          PIN del banco
          <input type="password" inputMode="numeric" autoComplete="off" pattern="\d{4,6}" maxLength={6} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ""))} required
            placeholder="••••" className="mt-1 w-full rounded-xl border border-slate-300 px-4 py-3 text-lg tracking-[0.4em] text-slate-900 focus:outline-none focus:ring-2" style={{ ["--tw-ring-color" as string]: color }} />
        </label>
      </div>
      <p className="text-sm text-slate-600" aria-live="polite">
        {valido
          ? <>Al {siglas}: <strong style={{ color }}>{pd(alPartido)}</strong> · Al Estado: <strong className="text-slate-800">{pd(alEstado)}</strong></>
          : `Entre ${pd(MIN)} y ${pd(MAX)}.`}
      </p>
      <button type="submit" disabled={ocupado || !valido || !/^\d{4,6}$/.test(pin)}
        className="w-full rounded-full py-3.5 font-bold text-white shadow-md transition hover:brightness-110 disabled:opacity-50" style={{ backgroundColor: color }}>
        {ocupado ? "Donando…" : valido ? `Donar ${pd(n)}` : "Donar"}
      </button>
      {aviso && (
        <p role="status" className={`text-sm font-medium ${aviso.ok ? "text-emerald-700" : "text-red-700"}`}>
          {aviso.texto}{" "}
          {aviso.login && <a className="underline font-bold" href={`/auth/discord?next=${encodeURIComponent(volver)}`}>Iniciar sesión</a>}
        </p>
      )}
      <p className="text-xs text-slate-500">
        Se paga desde tu cuenta del banco con tu PIN de Aiяǝ. La mitad de cada donación va al partido y la otra mitad al Estado.
      </p>
    </form>
  );
}
