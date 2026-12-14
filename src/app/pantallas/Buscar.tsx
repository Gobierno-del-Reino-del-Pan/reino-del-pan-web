import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { Search } from "lucide-react";
import { Hoja, Fila } from "../componentes";

type Entrada = { t: string; d: string; ruta: string; web?: boolean; claves: string };
const INDICE: Entrada[] = [
  { t: "Mi DPI", d: "Ver y enseñar tu documento", ruta: "/dpi", claves: "dni documento identidad qr mostrar edad" },
  { t: "Cartera", d: "DPI y tarjeta de transporte", ruta: "/cartera", claves: "wallet tarjeta transporte consorcio abono" },
  { t: "Banco", d: "Saldo, IBAN y BuckMe", ruta: "/banco", claves: "dinero saldo panedas paneda lpb laboral buckme enviar bizum iban transferencia pedir" },
  { t: "Pagar con QR", d: "Escanea un cobro de BuckMe", ruta: "/banco?accion=pagar", claves: "pagar qr escanear tarjeta debito" },
  { t: "Cobrar con QR", d: "Crea un QR para que te paguen", ruta: "/banco?accion=cobrar", claves: "cobrar qr recibir dinero" },
  { t: "Carnet de conducir", d: "Examen del permiso B", ruta: "/carnet", claves: "carnet conducir permiso b coche examen autoescuela" },
  { t: "Vehículos y vivienda", d: "Matricular, inscribir y pagar IVTM e IBI", ruta: "/bienes", claves: "vehiculo vehículo coche moto matricula matrícula ivtm impuesto circulacion vivienda casa piso ibi catastro hacienda recibo" },
  { t: "Tarjeta sanitaria", d: "NSS, CIP y tu sistema de salud", ruta: "/sanitaria", claves: "sanitaria salud medico médico seguridad social nss cip salut sabag sps insalud hospital farmacia" },
  { t: "Multas", d: "Tus multas, pagarlas y los puntos del carnet", ruta: "/multas", claves: "multa multas sancion sanción puntos carnet pagar policia policía guardia" },
  { t: "Panel de staff", d: "Poner y firmar multas, denuncias de WhatUP", ruta: "/staff", claves: "staff admin administracion administración policia policía guardia multar firmar denuncias moderar" },
  { t: "Huchas", d: "Ahorra y gana un 0,5 % al mes pagado por el Estado", ruta: "/huchas", claves: "hucha huchas ahorro ahorrar ahorros intereses interes interés objetivo guardar dinero" },
  { t: "Transferencias programadas", d: "Envía dinero cada semana o cada mes", ruta: "/banco/programadas", claves: "programada programadas periodica periódica automatica automática mensual semanal alquiler paga recurrente" },
  { t: "WhatUP", d: "Chats, grupos y fotos con otros ciudadanos", ruta: "/whatup", claves: "whatup whatsapp mensajes chat chatear grupo grupos escribir hablar conversacion conversación foto" },
  { t: "Rotomi", d: "Tu PC Pokémon y número de entrenador", ruta: "/rotomi", claves: "rotomi pc pokemon pokémon capturas shiny transferir caja entrenador" },
  { t: "Entrenador Pokémon", d: "Examen y número de entrenador", ruta: "/entrenador", claves: "pokemon pokémon entrenador tarjeta examen rotomi mdp ministerio" },
  { t: "Certificado digital", d: "Identifícate y firma documentos", ruta: "/certificado", claves: "certificado digital firma firmar electronica electrónica clave documento pdf" },
  { t: "Cambiar foto", d: "Perfil y documentos", ruta: "/ajustes", claves: "foto avatar imagen perfil dpi" },
  { t: "Colores de la app", d: "Tema y color", ruta: "/ajustes", claves: "tema color oscuro claro apariencia" },
  { t: "Votaciones", d: "Electa", ruta: "/electa", claves: "votar elecciones referendum electa" },
  { t: "Ajustes", d: "Tema, privacidad y sesión", ruta: "/ajustes", claves: "configuracion tema oscuro claro saldo notificaciones cerrar sesion" },
  { t: "Trámites", d: "Solicitudes y expedientes", ruta: "/tramites", claves: "tramite solicitud expediente registro escrito instancia" },
  { t: "Certificado de antecedentes", d: "Buena conducta", ruta: "/tramites", claves: "antecedentes penales buena conducta certificado sanciones" },
  { t: "Partidos políticos", d: "Afíliate o date de baja al momento", ruta: "/tramites?partidos=1", claves: "partido afiliacion afiliarse baja politica logo" },
  { t: "Registro Civil", d: "Bodas, adopciones y actas", ruta: "/tramites?civil=1", claves: "registro civil acta nacimiento matrimonio adopcion certificado" },
  { t: "Casarse", d: "Proponer matrimonio · Sí, quiero", ruta: "/tramites?civil=1", claves: "casarse boda matrimonio si quiero pedida anillo" },
  { t: "Divorcio", d: "Registro Civil", ruta: "/tramites?civil=1", claves: "divorcio divorciarse separacion" },
  { t: "Renovar el DPI", d: "10 años más, al momento", ruta: "/dpi", claves: "renovar dpi caducado documento identidad" },
  { t: "Renovar el carnet", d: "10 años más, al momento", ruta: "/carnet", claves: "renovar carnet conducir caducado" },
  { t: "Notificaciones", d: "Avisos y notificaciones oficiales", ruta: "/notificaciones", claves: "notificaciones avisos bandeja oficiales" },
  { t: "Familia", d: "Matrimonio, hijos y actas", ruta: "/familia", claves: "registro civil matrimonio hijos familia" },
  { t: "Mis datos", d: "Perfil y datos personales", ruta: "/carpeta?tab=datos", web: true, claves: "perfil datos pokemon" },
  { t: "Roles", d: "Tus roles del servidor", ruta: "/roles", claves: "roles insignias distintivos equipos" },
  { t: "Registro General", d: "Presentar escritos", ruta: "/tramites/nuevo", claves: "registro escrito instancia sede general" },
  { t: "Nivel", d: "Experiencia y clasificación", ruta: "/nivel", claves: "nivel xp experiencia ranking temporada" },
  { t: "BORP", d: "Boletín Oficial", ruta: "/borp", claves: "boletin oficial borp leyes" },
  { t: "Consorcio de Transportes", d: "Tarjeta y renovación", ruta: "/consorcio", claves: "transporte tarjeta consorcio renovar" },
  { t: "Laboral Panian Bank", d: "Web del banco", ruta: "/lpb", web: true, claves: "lpb banco laboral" },
  { t: "Alertas", d: "Avisos públicos", ruta: "/alertas", web: true, claves: "alertas emergencia" },
];
const normal = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export default function Buscar({ abierta, cerrar }: { abierta: boolean; cerrar: () => void }) {
  const [q, setQ] = useState("");
  const [, ir] = useLocation();
  const res = useMemo(() => {
    const n = normal(q.trim());
    return n ? INDICE.filter(e => normal(`${e.t} ${e.d} ${e.claves}`).includes(n)) : INDICE;
  }, [q]);
  const abrir = (e: Entrada) => { cerrar(); setQ(""); if (e.web) location.href = e.ruta; else ir(e.ruta); };
  return (
    <Hoja abierta={abierta} cerrar={cerrar} titulo="Buscar">
      <label className="g" style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 14px", height: 46, borderRadius: 14, marginBottom: 14 }}>
        <Search size={18} style={{ color: "var(--tinta-3)" }} />
        <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="DPI, votar, BuckMe, trámites…" aria-label="Buscar"
          style={{ flex: 1, border: 0, outline: 0, background: "transparent", fontSize: 16 }}
          onKeyDown={e => { if (e.key === "Enter" && res[0]) abrir(res[0]); }} />
      </label>
      <div className="g ap-lista">
        {res.map(e => <Fila key={e.t} titulo={e.t} sub={e.d} onClick={() => abrir(e)} derecha={e.web ? <small>web</small> : undefined} />)}
        {!res.length && <div className="ap-vacio">Nada encontrado para «{q}».</div>}
      </div>
    </Hoja>
  );
}
