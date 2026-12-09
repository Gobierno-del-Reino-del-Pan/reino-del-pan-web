import { useEffect, useMemo, useState } from "react";
import Header from "../components/Header";
import Footer from "../components/Footer";

// Página de entrada al servidor de Discord. Enlace para TikTok: /acceso?ref=tiktok

type Estado =
  | "unido"
  | "ya_miembro"
  | "cancelado"
  | "caducado"
  | "sin_permiso"
  | "baneado"
  | "limite_servidores"
  | "no_disponible"
  | "error";

const MENSAJES: Record<Estado, { titulo: string; texto: string; tono: "ok" | "info" | "error" }> = {
  unido: {
    titulo: "¡Bienvenido al Estado Paniense!",
    texto: "Ya estás dentro del servidor con tu VISA EMERALD. Abre Discord para empezar.",
    tono: "ok",
  },
  ya_miembro: {
    titulo: "Ya formas parte del Estado Paniense",
    texto: "Tu cuenta de Discord ya estaba en el servidor, así que no hacía falta nada más.",
    tono: "info",
  },
  cancelado: {
    titulo: "Has cancelado la autorización",
    texto: "No pasa nada. Cuando quieras, vuelve a pulsar el botón para entrar.",
    tono: "info",
  },
  caducado: {
    titulo: "La solicitud ha caducado",
    texto: "Han pasado demasiados minutos o se ha abierto en otro navegador. Inténtalo de nuevo.",
    tono: "error",
  },
  sin_permiso: {
    titulo: "Falta un permiso",
    texto: "Para entrar hay que aceptar «Unirse a servidores por ti» en la pantalla de Discord.",
    tono: "error",
  },
  baneado: {
    titulo: "No puedes entrar",
    texto: "Esta cuenta tiene restringido el acceso al servidor.",
    tono: "error",
  },
  limite_servidores: {
    titulo: "Estás en demasiados servidores",
    texto: "Discord no deja unirse a más. Sal de alguno y vuelve a intentarlo.",
    tono: "error",
  },
  no_disponible: {
    titulo: "Acceso no disponible ahora mismo",
    texto: "Estamos ajustando el sistema. Prueba de nuevo en un rato.",
    tono: "error",
  },
  error: {
    titulo: "Algo ha fallado",
    texto: "No hemos podido completar la entrada. Inténtalo de nuevo en unos minutos.",
    tono: "error",
  },
};

const TONOS = {
  ok: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  info: "border-sky-400/30 bg-sky-400/10 text-sky-200",
  error: "border-rose-500/30 bg-rose-500/10 text-rose-200",
} as const;

function DiscordIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
      <path d="M20.32 4.37a19.8 19.8 0 0 0-4.89-1.52.07.07 0 0 0-.08.04c-.21.38-.45.87-.61 1.25a18.3 18.3 0 0 0-5.49 0 12.6 12.6 0 0 0-.62-1.25.08.08 0 0 0-.08-.04A19.7 19.7 0 0 0 3.68 4.37a.07.07 0 0 0-.03.03C.53 9.05-.32 13.58.1 18.06a.08.08 0 0 0 .03.06 19.9 19.9 0 0 0 5.99 3.03.08.08 0 0 0 .08-.03c.46-.63.87-1.3 1.23-1.99a.08.08 0 0 0-.04-.11 13.1 13.1 0 0 1-1.87-.89.08.08 0 0 1-.01-.13l.37-.29a.07.07 0 0 1 .08-.01c3.93 1.79 8.18 1.79 12.06 0a.07.07 0 0 1 .08.01l.37.29a.08.08 0 0 1-.01.13c-.6.35-1.22.65-1.87.89a.08.08 0 0 0-.04.11c.36.7.77 1.36 1.23 1.99a.08.08 0 0 0 .08.03 19.8 19.8 0 0 0 6-3.03.08.08 0 0 0 .03-.06c.5-5.18-.84-9.67-3.55-13.66a.06.06 0 0 0-.03-.03ZM8.02 15.33c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.96 2.42-2.16 2.42Zm7.97 0c-1.18 0-2.15-1.08-2.15-2.42 0-1.33.95-2.42 2.15-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.95 2.42-2.16 2.42Z" />
    </svg>
  );
}

export default function Acceso() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const estadoParam = params.get("estado");
  const estado = estadoParam && estadoParam in MENSAJES ? (estadoParam as Estado) : null;
  const ref = params.get("ref") ?? "";
  const [guildId, setGuildId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/acceso/info")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setGuildId(d?.guildId ?? null))
      .catch(() => setGuildId(null));
  }, []);

  const entrarHref = `/auth/discord/acceso${ref ? `?ref=${encodeURIComponent(ref)}` : ""}`;
  const mensaje = estado ? MENSAJES[estado] : null;
  const dentro = estado === "unido" || estado === "ya_miembro";

  return (
    <div className="min-h-screen flex flex-col bg-[#07080c] text-white antialiased">
      <Header />

      <main className="flex-1 flex items-center justify-center px-4 py-16">
        <div className="w-full max-w-lg text-center">
          <span className="inline-block text-[10px] uppercase tracking-[0.35em] font-bold text-emerald-300 border border-emerald-300/20 bg-emerald-300/5 rounded-full px-4 py-2">
            Estado Paniense · Acceso
          </span>

          <h1 className="mt-6 text-4xl sm:text-5xl font-black tracking-tight">
            Entra al <span className="text-emerald-300">Estado Paniense</span>
          </h1>

          <p className="mt-4 text-white/60">
            Inicia sesión con Discord y te llevamos directamente al servidor con tu{" "}
            <strong className="text-emerald-300">VISA EMERALD</strong>. Sin códigos ni esperas.
          </p>

          {mensaje && (
            <div role="status" className={`mt-8 rounded-2xl border px-5 py-4 text-left ${TONOS[mensaje.tono]}`}>
              <p className="font-bold">{mensaje.titulo}</p>
              <p className="mt-1 text-sm opacity-90">{mensaje.texto}</p>
            </div>
          )}

          <div className="mt-8 rounded-3xl border border-white/10 bg-[#0e1017] p-6 sm:p-8">
            {dentro ? (
              <a
                href={guildId ? `https://discord.com/channels/${guildId}` : "https://discord.com/app"}
                className="flex w-full items-center justify-center gap-3 rounded-2xl bg-[#5865F2] px-4 py-3 font-black text-white transition hover:brightness-110"
              >
                <DiscordIcon /> Abrir el servidor en Discord
              </a>
            ) : (
              <a
                href={entrarHref}
                className="flex w-full items-center justify-center gap-3 rounded-2xl bg-[#5865F2] px-4 py-3 font-black text-white transition hover:brightness-110"
              >
                <DiscordIcon /> {estado ? "Intentarlo de nuevo" : "Entrar con Discord"}
              </a>
            )}

            <ol className="mt-6 space-y-2 text-left text-sm text-white/50">
              <li>1. Pulsa el botón e inicia sesión en Discord.</li>
              <li>2. Acepta que el Estado Paniense te añada al servidor.</li>
              <li>3. Listo: entras con el rol VISA EMERALD.</li>
            </ol>
          </div>

          <p className="mt-6 text-xs text-white/30">
            Solo usamos tu ID y nombre de Discord para añadirte al servidor y llevar un registro de entradas.
          </p>
        </div>
      </main>

      <Footer />
    </div>
  );
}
