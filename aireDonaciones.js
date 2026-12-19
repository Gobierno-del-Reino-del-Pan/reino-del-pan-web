/**
 * Donaciones a los partidos en panedas (Ᵽ).
 *
 *   POST /aire/partidos/donar {siglas, importe, pin|passkey}
 *
 * Se paga desde el banco con el PIN o la passkey (como cualquier pago de
 * Aiяǝ). La mitad va a la cuenta del partido y la otra mitad al Estado
 * (sql/032_partidos_donaciones.sql). Lo recaudado se lee en público desde
 * electa_partido_cuentas.
 */
export const DONACION_MIN = 10;
export const DONACION_MAX = 1000000;

const ERRORES = {
  IMPORTE: [400, `Puedes donar entre ${DONACION_MIN} Ᵽ y ${DONACION_MAX.toLocaleString('es-ES')} Ᵽ.`],
  NO_EXISTE: [404, 'Ese partido no existe o no está activo.'],
  SALDO_INSUFICIENTE: [409, 'No tienes saldo suficiente en el banco.'],
  SIN_CUENTA: [409, 'Aún no tienes cuenta en la economía del Estado. Usa el bot primero.'],
};

export function montarDonaciones(router, { db, appError, exigirCuenta, autorizar, guildId }) {
  const guild = String(guildId || process.env.GUILD_ID || '1559527103420965016');

  router.post('/aire/partidos/donar', async (req, res, next) => {
    try {
      const siglas = String(req.body?.siglas || '').toUpperCase();
      if (!/^[A-Z0-9-]{2,10}$/.test(siglas)) throw appError(400, 'Elige un partido.');
      const importe = Number(req.body?.importe);
      if (!Number.isInteger(importe) || importe < DONACION_MIN || importe > DONACION_MAX) throw appError(...ERRORES.IMPORTE);
      const cuenta = await exigirCuenta(req.citizenId);
      await autorizar(req, cuenta);
      const { data, error } = await db.rpc('aire_partido_donar', { p_usuario: req.citizenId, p_siglas: siglas, p_guild: guild, p_importe: importe });
      if (error) {
        const k = Object.keys(ERRORES).find(x => String(error.message || '').includes(x));
        throw k ? appError(...ERRORES[k]) : error;
      }
      res.status(201).json({ donacion: data });
    } catch (e) { next(e); }
  });
}
