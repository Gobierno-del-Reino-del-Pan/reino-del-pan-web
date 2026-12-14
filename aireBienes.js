/**
 * Aiяǝ · fase V (c): vehículos (IVTM anual) y viviendas (IBI trimestral).
 *
 *   GET    /aire/bienes                 Vehículos, viviendas, recibos y municipios.
 *   POST   /aire/vehiculos              Matricula un vehículo y cobra el IVTM del año (prorrateado).
 *   DELETE /aire/vehiculos/:id          Lo da de baja (deja de pagar IVTM desde el año siguiente).
 *   POST   /aire/viviendas              Inscribe una vivienda (IBI desde el trimestre siguiente).
 *   DELETE /aire/viviendas/:id          La da de baja.
 *   POST   /aire/recibos/:id/pagar      Paga ahora un recibo pendiente.
 *
 * Los importes y el cobro diario viven en SQL (sql/028): aire_ivtm_anual,
 * aire_ibi_trimestral, aire_recibo_cobrar y aire_tributos_diario (pg_cron).
 */
import { randomInt } from 'node:crypto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const TIPOS_VEHICULO = {
  ciclomotor: { nombre: 'Ciclomotor', min: 100, max: 10000 },
  moto: { nombre: 'Moto', min: 500, max: 200000 },
  turismo: { nombre: 'Turismo', min: 1000, max: 2000000 },
  furgoneta: { nombre: 'Furgoneta', min: 1000, max: 500000 },
  camion: { nombre: 'Camión', min: 5000, max: 5000000 },
  autobus: { nombre: 'Autobús', min: 5000, max: 5000000 },
};
export const TIPOS_VIVIENDA = { piso: 'Piso', casa: 'Casa', chalet: 'Chalet', atico: 'Ático', local: 'Local' };
export const REGIONES = ['BAGUETTE', 'PIMBO', 'PRETZEL', 'CROISSANT', 'SIN GLUTEN', 'PAN PLANO'];
const COD_REGION = { BAGUETTE: 'BG', PIMBO: 'PM', PRETZEL: 'PR', CROISSANT: 'CR', 'SIN GLUTEN': 'SG', 'PAN PLANO': 'PP' };
export const COEF_PUEBLO = 0.6;
const MAX_VEHICULOS = 5, MAX_VIVIENDAS = 3;

// Mismos cálculos que en SQL, para enseñar el importe antes de confirmar.
export const ivtmAnual = (tipo, valor) => tipo === 'ciclomotor' ? 30 : Math.min(5000, Math.max(30, Math.round(valor * 0.015)));
export const ibiTrimestral = valor => Math.max(1, Math.round(valor * 0.005 / 4));
/** Parte del IVTM del año de alta: trimestres que quedan, contando el actual. */
export function ivtmProrrateado(tipo, valor, hoy = new Date()) {
  const trimestres = 4 - Math.floor(hoy.getUTCMonth() / 3);
  return Math.max(1, Math.round(ivtmAnual(tipo, valor) * trimestres / 4));
}

const CONSONANTES = 'BCDFGHJKLMNPRSTVWXYZ';
const nuevaMatricula = () => `${String(randomInt(10000)).padStart(4, '0')} ${Array.from({ length: 3 }, () => CONSONANTES[randomInt(CONSONANTES.length)]).join('')}`;
const nuevaReferencia = region => `PAN-${COD_REGION[region] || 'XX'}-${Array.from({ length: 8 }, () => '0123456789ABCDEFGHJKLMNPRSTUVWXYZ'[randomInt(33)]).join('')}`;
const texto = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const hoyMadrid = () => new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Madrid' }));

export function montarAireBienes(router, { supabaseAdmin: db, appError, requireResult }) {
  async function regionDe(id) {
    const v = requireResult(await db.from('verificados').select('dpi').eq('discord_id', id).limit(1))?.[0];
    if (!v?.dpi) throw appError(403, 'No tienes un DPI vinculado.');
    const d = requireResult(await db.from('dpis').select('region').eq('dpi_number', v.dpi).limit(1))?.[0];
    const r = String(d?.region || '').toUpperCase();
    return REGIONES.includes(r) ? r : null;
  }
  const municipios = async () => requireResult(await db.from('aire_municipios').select('id,nombre,region,precio_m2').order('nombre')) || [];

  router.get('/aire/bienes', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const [vehiculos, viviendas, recibos, munis, region] = await Promise.all([
        db.from('aire_vehiculos').select('id,matricula,tipo,marca,modelo,color,valor,alta').eq('discord_id', id).is('baja', null).order('alta').then(requireResult),
        db.from('aire_viviendas').select('id,referencia,tipo,municipio,pueblo,region,direccion,m2,valor,habitual,alta').eq('discord_id', id).is('baja', null).order('alta').then(requireResult),
        db.from('aire_recibos').select('id,impuesto,vehiculo,vivienda,periodo,concepto,importe,estado,emitido_at,pagado_at').eq('discord_id', id)
          .order('emitido_at', { ascending: false }).limit(40).then(requireResult),
        municipios(), regionDe(id).catch(() => null),
      ]);
      const nombreMuni = new Map(munis.map(m => [m.id, m.nombre]));
      res.set('Cache-Control', 'private, no-store');
      res.json({
        region,
        municipios: munis.map(m => ({ id: m.id, nombre: m.nombre, region: m.region, precioM2: m.precio_m2 })),
        tipos: { vehiculo: TIPOS_VEHICULO, vivienda: TIPOS_VIVIENDA },
        vehiculos: (vehiculos || []).map(v => ({ ...v, valor: Number(v.valor), ivtm: ivtmAnual(v.tipo, Number(v.valor)) })),
        viviendas: (viviendas || []).map(h => ({ ...h, valor: Number(h.valor), lugar: h.municipio ? nombreMuni.get(h.municipio) || h.municipio : h.pueblo, ibi: ibiTrimestral(Number(h.valor)) })),
        recibos: (recibos || []).map(r => ({ id: r.id, impuesto: r.impuesto, bien: r.vehiculo || r.vivienda, periodo: r.periodo, concepto: r.concepto,
          importe: Number(r.importe), estado: r.estado, emitido: r.emitido_at, pagado: r.pagado_at })),
      });
    } catch (e) { next(e); }
  });

  async function cobrar(recibo, id) {
    const { data, error } = await db.rpc('aire_recibo_cobrar', { p_recibo: recibo, p_usuario: id });
    if (error) throw appError(400, 'No se ha podido cobrar el recibo.');
    return data === true;
  }

  router.post('/aire/vehiculos', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const tipo = String(req.body?.tipo || '');
      const t = TIPOS_VEHICULO[tipo];
      if (!t) throw appError(400, 'Elige el tipo de vehículo.');
      const marca = texto(req.body?.marca, 40), modelo = texto(req.body?.modelo, 40), color = texto(req.body?.color, 24) || null;
      if (!marca || !modelo) throw appError(400, 'Escribe la marca y el modelo.');
      const valor = Math.round(Number(req.body?.valor));
      if (!Number.isFinite(valor) || valor < t.min || valor > t.max) throw appError(400, `El valor de un ${t.nombre.toLowerCase()} va de ${t.min.toLocaleString('es-ES')} a ${t.max.toLocaleString('es-ES')} Ᵽ.`);
      await regionDe(id);
      const activos = requireResult(await db.from('aire_vehiculos').select('id').eq('discord_id', id).is('baja', null)) || [];
      if (activos.length >= MAX_VEHICULOS) throw appError(409, `Puedes tener ${MAX_VEHICULOS} vehículos como máximo. Da de baja alguno.`);
      let vehiculo = null;
      for (let i = 0; i < 6 && !vehiculo; i++) {
        const { data, error } = await db.from('aire_vehiculos').insert({ discord_id: id, matricula: nuevaMatricula(), tipo, marca, modelo, color, valor })
          .select('id,matricula,tipo,marca,modelo,color,valor,alta');
        if (!error) vehiculo = data[0]; else if (error.code !== '23505') throw error;
      }
      if (!vehiculo) throw appError(503, 'No se ha podido asignar matrícula. Inténtalo otra vez.');
      const anio = String(hoyMadrid().getFullYear());
      const importe = ivtmProrrateado(tipo, valor, hoyMadrid());
      const recibo = requireResult(await db.from('aire_recibos').insert({
        discord_id: id, impuesto: 'ivtm', vehiculo: vehiculo.id, periodo: anio, concepto: `IVTM ${anio} · ${vehiculo.matricula}`, importe,
      }).select('id'))?.[0];
      const pagado = recibo ? await cobrar(recibo.id, id).catch(() => false) : false;
      res.status(201).json({ vehiculo: { ...vehiculo, valor: Number(vehiculo.valor), ivtm: ivtmAnual(tipo, valor) }, recibo: { importe, pagado } });
    } catch (e) { next(e); }
  });

  router.delete('/aire/vehiculos/:id', async (req, res, next) => {
    try {
      if (!UUID.test(req.params.id)) throw appError(404, 'No existe.');
      const r = requireResult(await db.from('aire_vehiculos').update({ baja: new Date().toISOString().slice(0, 10) })
        .eq('id', req.params.id).eq('discord_id', req.citizenId).is('baja', null).select('id'));
      if (!r?.length) throw appError(404, 'Ese vehículo no está a tu nombre.');
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  router.post('/aire/viviendas', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const tipo = String(req.body?.tipo || '');
      if (!TIPOS_VIVIENDA[tipo]) throw appError(400, 'Elige el tipo de vivienda.');
      const direccion = texto(req.body?.direccion, 80);
      if (direccion.length < 3) throw appError(400, 'Escribe la dirección.');
      const m2 = Math.round(Number(req.body?.m2));
      if (!Number.isFinite(m2) || m2 < 15 || m2 > 2000) throw appError(400, 'Los metros cuadrados van de 15 a 2.000.');
      const munis = await municipios();
      let municipio = null, pueblo = null, region, precio;
      if (req.body?.municipio) {
        const m = munis.find(x => x.id === req.body.municipio);
        if (!m) throw appError(400, 'Ese municipio no existe.');
        municipio = m.id; region = m.region; precio = m.precio_m2;
      } else {
        pueblo = texto(req.body?.pueblo, 40);
        if (pueblo.length < 2) throw appError(400, 'Escribe el nombre del pueblo.');
        region = String(req.body?.region || '').toUpperCase();
        const capital = munis.find(x => x.region === region);
        if (!capital) throw appError(400, 'Elige la región del pueblo.');
        precio = capital.precio_m2 * COEF_PUEBLO;
      }
      await regionDe(id);
      const activas = requireResult(await db.from('aire_viviendas').select('id').eq('discord_id', id).is('baja', null)) || [];
      if (activas.length >= MAX_VIVIENDAS) throw appError(409, `Puedes tener ${MAX_VIVIENDAS} viviendas como máximo. Da de baja alguna.`);
      const habitual = req.body?.habitual === true || activas.length === 0;
      if (habitual && activas.length) requireResult(await db.from('aire_viviendas').update({ habitual: false }).eq('discord_id', id).is('baja', null));
      const valor = Math.round(m2 * precio);
      let vivienda = null;
      for (let i = 0; i < 6 && !vivienda; i++) {
        const { data, error } = await db.from('aire_viviendas').insert({ discord_id: id, referencia: nuevaReferencia(region), tipo, municipio, pueblo, region, direccion, m2, valor, habitual })
          .select('id,referencia,tipo,municipio,pueblo,region,direccion,m2,valor,habitual,alta');
        if (!error) vivienda = data[0]; else if (error.code !== '23505') throw error;
      }
      if (!vivienda) throw appError(503, 'No se ha podido asignar referencia. Inténtalo otra vez.');
      const lugar = municipio ? munis.find(x => x.id === municipio)?.nombre : pueblo;
      res.status(201).json({ vivienda: { ...vivienda, valor, lugar, ibi: ibiTrimestral(valor) } });
    } catch (e) { next(e); }
  });

  router.delete('/aire/viviendas/:id', async (req, res, next) => {
    try {
      if (!UUID.test(req.params.id)) throw appError(404, 'No existe.');
      const r = requireResult(await db.from('aire_viviendas').update({ baja: new Date().toISOString().slice(0, 10), habitual: false })
        .eq('id', req.params.id).eq('discord_id', req.citizenId).is('baja', null).select('id'));
      if (!r?.length) throw appError(404, 'Esa vivienda no está a tu nombre.');
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  router.post('/aire/recibos/:id/pagar', async (req, res, next) => {
    try {
      if (!UUID.test(req.params.id)) throw appError(404, 'No existe.');
      const ok = await cobrar(req.params.id, req.citizenId);
      if (!ok) throw appError(402, 'No tienes saldo suficiente en el banco.');
      res.json({ ok: true });
    } catch (e) { next(e); }
  });
}
