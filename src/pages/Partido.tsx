import { useEffect, useState } from "react";
import { Link } from "wouter";
import { motion } from "framer-motion";
import { supabase } from "../lib/supabaseClient";

// Web propia de cada partido: /partidos/<siglas>.
// De momento todas muestran una portada «en construcción» con la identidad del partido.

const GUILD_ID = "1559527103420965016";

interface Partido {
  id: string;
  nombre: string;
  siglas: string;
  ideologia?: string;
  logo_url?: string;
  color_hex?: string;
}

export function slugPartido(siglas: string) {
  return siglas.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function colorPartido(hex?: string) {
  const limpio = (hex || "").trim().replace(/^#/, "");
  return /^[0-9a-fA-F]{6}$/.test(limpio) ? `#${limpio}` : "#8b8b8b";
}

// Texto blanco o negro según la luminosidad del color del partido.
function tinta(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map(v => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.35 ? "#111111" : "#ffffff";
}

export default function PartidoPage({ params }: { params: { siglas: string } }) {
  const [partido, setPartido] = useState<Partido | null>(null);
  const [estado, setEstado] = useState<"cargando" | "ok" | "no">("cargando");

  useEffect(() => {
    let vivo = true;
    (async () => {
      if (!supabase) { setEstado("no"); return; }
      const { data } = await supabase
        .from("electa_partidos")
        .select("id, nombre, siglas, ideologia, logo_url, color_hex")
        .eq("guild_id", GUILD_ID)
        .eq("activo", true);
      if (!vivo) return;
      const buscado = slugPartido(decodeURIComponent(params.siglas || ""));
      const p = (data || []).find((x: Partido) => slugPartido(x.siglas) === buscado);
      setPartido(p || null);
      setEstado(p ? "ok" : "no");
    })();
    return () => { vivo = false; };
  }, [params.siglas]);

  useEffect(() => {
    if (partido) document.title = `${partido.nombre} (${partido.siglas}) · En construcción`;
  }, [partido]);

  if (estado === "cargando") {
    return <div className="min-h-screen bg-neutral-950" role="status" aria-label="Cargando" />;
  }

  if (estado === "no" || !partido) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-6 bg-neutral-950 text-white px-6 text-center">
        <h1 className="text-3xl font-bold">Partido no encontrado</h1>
        <p className="text-white/60 max-w-md">No hay ningún partido activo con esas siglas en el registro de Electa.</p>
        <Link href="/Politics" className="rounded-full border border-white/20 px-5 py-2 text-sm hover:bg-white/10">
          Ver el hemiciclo
        </Link>
      </main>
    );
  }

  const color = colorPartido(partido.color_hex);
  const texto = tinta(color);

  return (
    <main
      className="relative min-h-screen overflow-hidden flex flex-col"
      style={{ background: `radial-gradient(120% 90% at 50% 0%, ${color} 0%, ${color}cc 35%, #0b0b0b 100%)`, color: texto }}
    >
      {/* Franjas de obra */}
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-3 opacity-80"
        style={{ background: "repeating-linear-gradient(-45deg,#f5c400 0 18px,#111 18px 36px)" }}
      />

      <div className="flex-1 flex flex-col items-center justify-center px-6 py-20 text-center gap-8">
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="rounded-3xl p-4 shadow-2xl"
          style={{ backgroundColor: color, border: `1px solid ${texto}33` }}
        >
          {partido.logo_url ? (
            <img src={partido.logo_url} alt={`Logo de ${partido.siglas}`} className="w-32 h-32 md:w-40 md:h-40 object-contain" />
          ) : (
            <div className="w-32 h-32 md:w-40 md:h-40 flex items-center justify-center text-4xl font-black">{partido.siglas}</div>
          )}
        </motion.div>

        <motion.div
          initial={{ y: 16, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.15, duration: 0.45 }}
          className="space-y-3"
        >
          <p className="text-xs font-mono uppercase tracking-[0.3em] opacity-70">{partido.siglas}</p>
          <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight max-w-3xl leading-[1.45] md:leading-[1.45]">{partido.nombre}</h1>
          {partido.ideologia && <p className="text-sm md:text-base opacity-75">{partido.ideologia}</p>}
        </motion.div>

        <motion.div
          initial={{ y: 16, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.3, duration: 0.45 }}
          className="rounded-2xl px-6 py-5 max-w-md backdrop-blur-sm"
          style={{ backgroundColor: "rgba(0,0,0,0.35)", color: "#fff" }}
        >
          <p className="text-lg font-bold flex items-center justify-center gap-2">
            <span aria-hidden>🚧</span> Web en construcción
          </p>
          <p className="text-sm text-white/70 mt-1">
            Estamos preparando la web oficial del partido. Vuelve pronto.
          </p>
        </motion.div>

        <Link
          href="/Politics"
          className="text-sm font-medium rounded-full px-5 py-2 text-white/85 hover:text-white"
          style={{ backgroundColor: "rgba(0,0,0,0.35)" }}
        >
          ← Volver al hemiciclo
        </Link>
      </div>

      <div
        aria-hidden
        className="h-3 opacity-80"
        style={{ background: "repeating-linear-gradient(-45deg,#f5c400 0 18px,#111 18px 36px)" }}
      />
    </main>
  );
}
