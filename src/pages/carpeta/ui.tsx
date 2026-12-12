// Piezas compartidas por las pestañas de la Carpeta.
import type { ReactNode } from "react";

export function fmtDate(input?: string | null) {
  if (!input) return "No consta";
  const date = new Date(input);
  return Number.isNaN(date.getTime()) ? input : new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "long", year: "numeric" }).format(date);
}
export function fmtNum(value?: number | null) { return new Intl.NumberFormat("es-ES").format(value || 0); }
export async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...options, credentials: "same-origin", headers: { ...(options?.body ? { "Content-Type": "application/json" } : {}), ...options?.headers }, cache: "no-store" });
  const json = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof json?.error === "string" ? json.error : `Error HTTP ${response.status}`);
  return json as T;
}
export function Panel({ title, eyebrow, children, action, className = "" }: { title: string; eyebrow?: string; children: ReactNode; action?: React.ReactNode; className?: string; }) {
  return <section className={`cp-glass cp-panel ${className}`}>
    <header className="cp-panel-header">
      <div className="cp-panel-heading">
        {eyebrow && <p className="cp-eyebrow cp-panel-eyebrow">{eyebrow}</p>}
        <div className="cp-panel-title" role="heading" aria-level={2}>{title}</div>
      </div>
      {action && <div className="cp-panel-action">{action}</div>}
    </header>
    {children}
  </section>;
}
