// QR temporal del DPI (app Carpeta Paniense), al estilo MiDNI.
//
// El titular elige qué enseña ("edad", "simple" o "completo") y la app muestra un
// QR que caduca a los 60 segundos. El QR lleva un código corto firmado con HMAC:
//   <id>.<modo>.<expira>.<firma>   (firma = HMAC-SHA256 truncado, base64url)
// Al escanearlo se abre /api/dpi/qr/<código>, que comprueba la firma y la hora y
// muestra solo los datos del modo elegido. No se guarda nada en la base de datos.
import { createHmac, timingSafeEqual } from 'node:crypto';

export const MODOS_QR = ['edad', 'simple', 'completo'];
export const DURACION_QR = 60; // segundos

const secreto = () => {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error('Falta JWT_SECRET');
  return `dpi-qr:${s}`;
};
const b64 = buf => Buffer.from(buf).toString('base64url');
const firma = cuerpo => b64(createHmac('sha256', secreto()).update(cuerpo).digest().subarray(0, 18));

export function crearCodigoQr(discordId, modo, ahora = Date.now()) {
  if (!/^\d{5,25}$/.test(String(discordId))) throw new Error('ID no válido');
  if (!MODOS_QR.includes(modo)) throw new Error('Modo no válido');
  const expira = Math.floor(ahora / 1000) + DURACION_QR;
  const cuerpo = `${discordId}.${modo[0]}.${expira.toString(36)}`;
  return { codigo: `${cuerpo}.${firma(cuerpo)}`, expira: expira * 1000 };
}

/** Devuelve { discordId, modo, expira, caducado } o null si el código no es auténtico. */
export function leerCodigoQr(codigo, ahora = Date.now()) {
  const m = /^(\d{5,25})\.([esc])\.([0-9a-z]{1,10})\.([A-Za-z0-9_-]{20,30})$/.exec(String(codigo || ''));
  if (!m) return null;
  const cuerpo = `${m[1]}.${m[2]}.${m[3]}`;
  const esperada = Buffer.from(firma(cuerpo));
  const recibida = Buffer.from(m[4]);
  if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) return null;
  const expira = parseInt(m[3], 36) * 1000;
  const modo = { e: 'edad', s: 'simple', c: 'completo' }[m[2]];
  return { discordId: m[1], modo, expira, caducado: ahora > expira };
}

/** Fecha del DPI: admite "dd/mm/aaaa" (como se guardan la emisión y la validez) o ISO. */
export function fechaDocumento(texto) {
  if (!texto) return null;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(texto).trim());
  const d = m ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1])) : new Date(texto);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function edad(fechaNac, ahora = new Date()) {
  const n = fechaDocumento(fechaNac);
  if (!n) return null;
  let a = ahora.getUTCFullYear() - n.getUTCFullYear();
  const antes = ahora.getUTCMonth() < n.getUTCMonth()
    || (ahora.getUTCMonth() === n.getUTCMonth() && ahora.getUTCDate() < n.getUTCDate());
  if (antes) a -= 1;
  return a;
}

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = d => { const f = fechaDocumento(d); return f ? f.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }) : '—'; };

/**
 * Página que ve quien escanea el QR.
 * estado: 'ok' | 'caducado' | 'invalido' | 'sin-dpi'
 */
export function paginaQr({ estado, modo, dpi, avatar, expira }) {
  const titulos = {
    ok: ['DPI verificado', '#1f7a3f', '✓'],
    caducado: ['QR caducado', '#9b5b00', '⏱'],
    invalido: ['QR no válido', '#9b1c31', '✕'],
    'sin-dpi': ['DPI no encontrado', '#9b1c31', '✕'],
  };
  const [titulo, color, icono] = titulos[estado] || titulos.invalido;
  let cuerpo = '';
  if (estado === 'ok' && dpi) {
    const anos = edad(dpi.fecha_nac);
    const vigente = (() => { const v = fechaDocumento(dpi.valid_until); return !v || v.getTime() > Date.now(); })();
    const filas = modo === 'edad'
      ? [['Nombre', dpi.nombre], ['Mayor de edad', anos == null ? 'No consta' : anos >= 18 ? 'Sí' : 'No']]
      : [
        ['DPI', dpi.dpi_number], ['Nombre', dpi.nombre], ['Apellidos', dpi.apellidos],
        ['Fecha de nacimiento', fmt(dpi.fecha_nac)], ['Sexo', dpi.genero || '—'], ['Validez', fmt(dpi.valid_until)],
        ...(modo === 'completo' ? [['Región', dpi.region || '—'], ['Emisión', fmt(dpi.issued_at)]] : []),
      ];
    const etiqueta = { edad: 'DPI edad', simple: 'DPI simple', completo: 'DPI completo' }[modo];
    cuerpo = `<div class="foto">${avatar ? `<img src="${esc(avatar)}" alt="" referrerpolicy="no-referrer">` : ''}</div>
<p class="modo">${esc(etiqueta)}${vigente ? '' : ' · <b class="mal">documento caducado</b>'}</p>
<dl>${filas.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
<p class="nota">Datos compartidos por su titular con un QR que caducaba a las ${esc(new Date(expira).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', second: '2-digit' }))}.</p>`;
  } else if (estado === 'caducado') {
    cuerpo = '<p class="txt">Por seguridad, el QR del DPI solo vale 60 segundos. Pide a su titular que genere uno nuevo en la app Carpeta Paniense.</p>';
  } else {
    cuerpo = '<p class="txt">Este código no lo ha emitido el Estado Paniense o está dañado. No aceptes el documento.</p>';
  }
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(titulo)} · Estado Paniense</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f2eef6;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text",system-ui,sans-serif;color:#1c1420;padding:18px;box-sizing:border-box}
.c{width:min(100%,420px);background:#fff;border-radius:28px;box-shadow:0 20px 60px rgba(50,20,60,.14);overflow:hidden}
.h{display:flex;align-items:center;gap:12px;padding:18px 20px;border-bottom:1px solid #eee6f2}.h img{width:42px;height:42px}
.h small{display:block;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#7b6582}.h strong{font-size:15px}
.e{text-align:center;padding:22px 20px 6px}.i{width:58px;height:58px;border-radius:50%;display:grid;place-items:center;margin:0 auto 10px;color:#fff;font-size:28px;font-weight:800;background:${color}}
.e h1{margin:0;font-size:22px;color:${color}}
.foto{display:flex;justify-content:center;margin:14px 0 4px}.foto img{width:96px;height:96px;border-radius:24px;object-fit:cover;border:3px solid #fff;box-shadow:0 6px 20px rgba(0,0,0,.15)}
.modo{text-align:center;margin:6px 0 0;font-size:12.5px;letter-spacing:.08em;text-transform:uppercase;color:#7b6582;font-weight:700}.mal{color:#9b1c31}
dl{margin:14px 20px 8px;display:grid;grid-template-columns:auto 1fr;gap:9px 14px;font-size:14.5px}dt{color:#7b6582}dd{margin:0;font-weight:650;text-align:right;overflow-wrap:anywhere}
.nota,.txt{margin:10px 20px 18px;font-size:13px;color:#6d5a72;line-height:1.5;text-align:center}
.f{padding:12px 20px 16px;font-size:11.5px;color:#8a7790;text-align:center;border-top:1px solid #eee6f2}</style></head>
<body><main class="c"><div class="h"><img src="/logo.png" alt=""><div><small>Estado Paniense</small><strong>Verificación del DPI</strong></div></div>
<div class="e"><div class="i">${icono}</div><h1>${esc(titulo)}</h1></div>${cuerpo}
<div class="f">Documento del Estado Paniense (comunidad de Discord). Sin validez fuera de ella.</div></main></body></html>`;
}
