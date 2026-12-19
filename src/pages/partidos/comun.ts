import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import type { Partido } from "../Partido";

// Datos que comparten las webs de los partidos: caras de afiliados, noticias
// de TVP y utilidades de formato.

export interface Noticia { id: string; title: string; summary?: string; img_url?: string; created_at: string; category?: string }
export interface Persona { id: string; avatar: string | null }

/** Ids de Discord de los afiliados del partido. */
export function idsAfiliados(partido: Partido) {
  return (Array.isArray(partido.afiliaciones) ? partido.afiliaciones : [])
    .map(a => String((a as { user_id?: string })?.user_id || "")).filter(id => /^\d{15,22}$/.test(id));
}

/** Comprueba que una imagen carga de verdad (los avatares de Discord caducan). */
function carga(url: string, ms = 5000) {
  return new Promise<boolean>(ok => {
    const img = new Image();
    const t = setTimeout(() => ok(false), ms);
    img.onload = () => { clearTimeout(t); ok(img.naturalWidth > 0); };
    img.onerror = () => { clearTimeout(t); ok(false); };
    img.src = url;
  });
}

/** Avatar del líder y caras de afiliados: solo las que cargan, sin los avatares por defecto de Discord. */
export function useGente(partido: Partido, maximo = 32) {
  const [lider, setLider] = useState<string | null>(null);
  const [caras, setCaras] = useState<Persona[]>([]);
  useEffect(() => {
    if (!supabase) return;
    let vivo = true;
    const ids = idsAfiliados(partido);
    const todos = Array.from(new Set([partido.lider_id, ...ids].filter(Boolean) as string[])).slice(0, 150);
    if (!todos.length) return;
    supabase.from("usuarios").select("discord_id, avatar_url").in("discord_id", todos).then(async ({ data }) => {
      const m = new Map((data || []).map((u: { discord_id: string; avatar_url?: string }) => [String(u.discord_id), u.avatar_url || null]));
      const urlLider = m.get(String(partido.lider_id));
      if (urlLider) carga(urlLider).then(bien => { if (vivo && bien) setLider(urlLider); });
      const candidatos = ids.filter(id => id !== partido.lider_id && m.get(id) && !/\/embed\/avatars\//.test(String(m.get(id))))
        .map(id => ({ id, avatar: m.get(id) || null })).slice(0, maximo * 2);
      const buenos = await Promise.all(candidatos.map(p => carga(String(p.avatar))));
      if (vivo) setCaras(candidatos.filter((_, i) => buenos[i]).slice(0, maximo));
    });
    return () => { vivo = false; };
  }, [partido.lider_id, partido.afiliaciones, maximo]);
  return { lider, caras };
}

/** Últimas noticias de TVP (sin las de prueba). */
export function useNoticias(cuantas = 3) {
  const [noticias, setNoticias] = useState<Noticia[] | null>(null);
  useEffect(() => {
    if (!supabase) return setNoticias([]);
    supabase.from("tvp_news").select("id, title, summary, img_url, created_at, category")
      .not("title", "ilike", "%prueba%").order("created_at", { ascending: false }).limit(cuantas)
      .then(({ data }) => setNoticias((data as Noticia[]) || []));
  }, [cuantas]);
  return noticias;
}

/** Marca qué sección está a la vista (para el menú). «inicio» cuenta como ninguna. */
export function useSeccionActiva(ids: string[]) {
  const [activa, setActiva] = useState<string | null>(null);
  const clave = ids.join(",");
  useEffect(() => {
    const obs = new IntersectionObserver(entradas => {
      const vis = entradas.filter(e => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (vis) setActiva(vis.target.id === "inicio" ? null : vis.target.id);
    }, { rootMargin: "-40% 0px -50% 0px", threshold: [0, 0.25, 0.5] });
    ["inicio", ...clave.split(",")].forEach(id => { const el = document.getElementById(id); if (el) obs.observe(el); });
    return () => obs.disconnect();
  }, [clave]);
  return activa;
}

export const fechaCorta = (iso: string) => new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "numeric", year: "numeric" });
export const fechaLarga = (iso: string) => new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
/** Avatar de Discord en más resolución; cualquier otra URL se deja igual. */
export function grande(url: string | null | undefined, tam = 1024) {
  if (!url) return "";
  try {
    const u = new URL(url);
    if (!/(^|\.)discordapp\.(com|net)$/.test(u.hostname)) return url;
    u.searchParams.set("size", String(tam));
    return u.toString();
  } catch { return url; }
}
export const limpiar = (s?: string) => (s || "").replace(/[\r\n]+/g, " ").trim();

/** @font-face de las fuentes propias (OFL, servidas desde /fonts). */
export function fuentes(familia: string, archivo: string, pesos: number[]) {
  const latin = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
  const ext = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";
  return pesos.map(w => [["latin", latin], ["latin-ext", ext]].map(([sub, rango]) =>
    `@font-face{font-family:'${familia}';font-style:normal;font-weight:${w};font-display:swap;src:url(/fonts/${archivo}-${sub}-${w}-normal.woff2) format('woff2');unicode-range:${rango}}`).join("")).join("");
}

/** Nombre de usuario de Discord (para cuando el partido no tiene guardado el del líder). */
export function useNombre(discordId?: string, guardado?: string) {
  const limpio = limpiar(guardado);
  const [nombre, setNombre] = useState(limpio);
  useEffect(() => {
    if (limpio || !discordId || !supabase) return;
    supabase.from("usuarios").select("username").eq("discord_id", discordId).limit(1)
      .then(({ data }) => { const u = limpiar((data?.[0] as { username?: string } | undefined)?.username); if (u) setNombre(u); });
  }, [discordId, limpio]);
  return nombre;
}
