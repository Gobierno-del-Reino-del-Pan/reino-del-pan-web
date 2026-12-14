// Examen teórico del permiso B (Aiяǝ). 20 preguntas muy fáciles: salen 5 al azar
// y se aprueba con 3. La respuesta correcta (c) nunca sale del servidor.
export const PREGUNTAS_CARNET = [
  { texto: '¿Qué significa un semáforo en rojo?', opciones: ['Acelerar', 'Detenerse', 'Tocar el claxon'], c: 1 },
  { texto: '¿Qué debes ponerte nada más subir al coche?', opciones: ['El cinturón de seguridad', 'Las gafas de sol', 'La radio'], c: 0 },
  { texto: 'Ante un paso de peatones con gente cruzando…', opciones: ['Pito para que se den prisa', 'Paso rápido antes que ellos', 'Me detengo y les dejo pasar'], c: 2 },
  { texto: '¿Se puede conducir después de beber mucho alcohol?', opciones: ['No', 'Sí, si voy despacio', 'Solo de noche'], c: 0 },
  { texto: '¿Qué indica una señal de STOP?', opciones: ['Que puedo seguir sin mirar', 'Detención obligatoria', 'Aparcamiento'], c: 1 },
  { texto: '¿Por qué lado se circula en el Estado Paniense?', opciones: ['Por la derecha', 'Por el centro', 'Por donde quiera'], c: 0 },
  { texto: '¿Se puede usar el móvil en la mano mientras conduces?', opciones: ['Sí, para mensajes cortos', 'Solo en atascos', 'No'], c: 2 },
  { texto: 'El semáforo está en ámbar (amarillo) y puedes parar con seguridad…', opciones: ['Acelero', 'Me detengo', 'Doy marcha atrás'], c: 1 },
  { texto: '¿Qué hay que hacer antes de girar?', opciones: ['Poner el intermitente', 'Encender la luz interior', 'Apagar el motor'], c: 0 },
  { texto: 'Oyes la sirena de una ambulancia detrás de ti…', opciones: ['La ignoro', 'Freno en seco en medio del carril', 'Le dejo paso con cuidado'], c: 2 },
  { texto: '¿Qué permiso hace falta para conducir un turismo?', opciones: ['El B', 'El de pesca', 'Ninguno'], c: 0 },
  { texto: 'Si tienes mucho sueño al volante…', opciones: ['Subo la música y sigo', 'Paro a descansar', 'Abro la ventanilla y acelero'], c: 1 },
  { texto: '¿Dónde deben ir los niños pequeños en el coche?', opciones: ['En brazos del copiloto', 'De pie entre los asientos', 'Atrás, en su silla infantil'], c: 2 },
  { texto: 'Por la noche, ¿qué hay que encender?', opciones: ['Las luces', 'El aire acondicionado', 'Nada'], c: 0 },
  { texto: '¿Qué significa una línea continua en el centro de la calzada?', opciones: ['Que se puede adelantar', 'Que no se puede pisar ni cruzar', 'Que es zona de aparcamiento'], c: 1 },
  { texto: 'Si llueve mucho, ¿cómo conduces?', opciones: ['Más rápido para llegar antes', 'Igual que siempre', 'Más despacio y con más distancia'], c: 2 },
  { texto: '¿Qué se respeta en una señal de velocidad máxima de 50?', opciones: ['No pasar de 50 km/h', 'Ir siempre a 50 exactos', 'Ir a 50 como mínimo'], c: 0 },
  { texto: '¿Qué documentos debes llevar al conducir?', opciones: ['Ninguno', 'El permiso de conducir y los del coche', 'Solo la tarjeta de transporte'], c: 1 },
  { texto: '¿Para qué sirven los retrovisores?', opciones: ['Para peinarme', 'Para decorar', 'Para ver lo que viene detrás'], c: 2 },
  { texto: 'Tienes un pequeño golpe sin heridos. ¿Qué haces?', opciones: ['Paro en lugar seguro y doy mis datos', 'Me voy corriendo', 'Discuto en medio de la carretera'], c: 0 },
];
export const PREGUNTAS_POR_EXAMEN = 5;
export const ACIERTOS_PARA_APROBAR = 3;
export const AÑOS_VALIDEZ_CARNET = 10;
