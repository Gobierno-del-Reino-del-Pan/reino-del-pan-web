import { Receipt, FileText, Inbox, Users, Sparkles, Award, Settings, Globe, BookOpen, TrainFront, Trophy, PenLine, HelpCircle, Car, Landmark } from "lucide-react";
import { type Yo, useDatos } from "../datos";
import { Pantalla, Fila, Avatar } from "../componentes";
import { useFotos, avatarDe } from "../fase3";
import { FilaStaff } from "./Multas";

export default function Mas({ yo }: { yo: Yo }) {
  const miFoto = avatarDe(yo, useFotos().datos, "perfil", 256);
  const wu = useDatos<{ chats: { sinLeer: number; silenciado: boolean }[] }>("/api/citizen/aire/whatup");
  const sinLeer = (wu.datos?.chats ?? []).reduce((s, c) => s + (c.silenciado ? 0 : c.sinLeer), 0);
  return (
    <Pantalla titulo="Más">
      <div className="g ap-lista">
        <Fila icono={<Avatar id={yo.id} avatar={miFoto} tam={32} />} color="transparent" titulo={yo.dpi ? `${yo.dpi.nombre} ${yo.dpi.apellidos}` : yo.username} sub={`@${yo.username} · Ajustes y sesión`} href="/ajustes" />
      </div>

      <div className="g ap-lista" style={{ marginTop: 12 }}>
        <Fila icono={<img src="/app/whatup.png" alt="" width={32} height={32} style={{ borderRadius: "50%" }} />} color="transparent" titulo="WhatUP" sub="Chats y grupos con otros ciudadanos" href="/whatup"
          derecha={sinLeer ? <span style={{ minWidth: 22, height: 22, padding: "0 7px", borderRadius: 99, fontSize: 12.5, fontWeight: 700, display: "grid", placeItems: "center", color: "#fff", background: "#22aed6" }}>{sinLeer > 99 ? "99+" : sinLeer}</span> : undefined} />
      </div>
      <FilaStaff />

      <div className="ap-seccion">Carpeta Ciudadana</div>
      <div className="g ap-lista">
        <Fila icono={<FileText size={18} />} color="#5856d6" titulo="Trámites" sub="Partidos, certificados y renovaciones" href="/tramites" />
        <Fila icono={<Inbox size={18} />} color="#ff9500" titulo="Notificaciones" sub="Avisos y notificaciones oficiales" href="/notificaciones" />
        <Fila icono={<Car size={18} />} color="#0a84ff" titulo="Carnet de conducir" sub="Permiso B: examen y carnet" href="/carnet" />
        <Fila icono={<Receipt size={18} />} color="#ff3b30" titulo="Multas" sub="Multas y puntos del carnet" href="/multas" />
        <Fila icono={<Landmark size={18} />} color="#7c3aed" titulo="Vehículos y vivienda" sub="Matrícula, IVTM e IBI" href="/bienes" />
        <Fila icono={<Users size={18} />} color="#ff2d55" titulo="Familia" sub="Registro Civil: bodas y adopciones" href="/familia" />
        <Fila icono={<Sparkles size={18} />} color="#af52de" titulo="Rotomi" sub="Tu PC Pokémon" href="/rotomi" />
        <Fila icono={<Award size={18} />} color="#34c759" titulo="Roles" sub="Tus distintivos" href="/roles" />
        <Fila icono={<PenLine size={18} />} color="#007aff" titulo="Registro General" sub="Presentar escritos" href="/tramites/nuevo" />
      </div>

      <div className="ap-seccion">Servicios</div>
      <div className="g ap-lista">
        <Fila icono={<Trophy size={18} />} color="#ffcc00" titulo="Nivel y clasificación" href="/nivel" />
        <Fila icono={<TrainFront size={18} />} color="#118a7e" titulo="Consorcio de Transportes" sub="Tarjeta, pase y renovación" href="/consorcio" />
        <Fila icono={<BookOpen size={18} />} color="#8e8e93" titulo="BORP" sub="Boletín Oficial" href="/borp" />
      </div>

      <div className="ap-seccion">App</div>
      <div className="g ap-lista">
        <Fila icono={<Settings size={18} />} color="#8e8e93" titulo="Ajustes" href="/ajustes" />
        <Fila icono={<Globe size={18} />} color="#007aff" titulo="Abrir la web completa" href="/" externo />
        <Fila icono={<HelpCircle size={18} />} color="#30b0c7" titulo="Ayuda" sub="Pregunta en el Discord del Estado" href="/acceso" externo />
      </div>
    </Pantalla>
  );
}
