/**
 * Mensajes de contingencia (plan de datos › IA y contingencias).
 * Reglas: primero qué pasó, después qué puedes hacer; dicen que no perdiste nada cuando es verdad;
 * sin códigos ni nombres de modelos; Chispa solo en fallos leves.
 */
export const MSG = {
  offlineOpen: 'Estás sin conexión. Puedes seguir con la lección; las frases que escribas las reviso cuando vuelva la señal.',
  cutDuringCorrection: 'Se cortó la conexión justo ahora. Guardé tu frase y te la corrijo en cuanto vuelva.',
  serverDown: 'No logro llegar al servidor. Sigue con la lección; lo intento de nuevo en un rato.',
  thinking: 'Chispa está pensando…',
  tooSlow: 'Esto está tardando demasiado. Guardé tu frase para revisarla después.',
  courseStale: 'Hay lecciones nuevas, pero no pude descargarlas. Sigues con las que ya tenías.',
  newVersion: 'Hay una versión nueva de Triolingo. Se instala cuando termines esta lección.',
  quotaShort: 'Hoy ya gasté todas mis correcciones a fondo. Te muestro la respuesta esperada y mañana temprano reviso tu frase con más detalle.',
  quotaDeep: 'Las revisiones largas de hoy se acabaron. ¿La dejo para mañana o prefieres una revisión rápida ahora?',
  badOutput: 'Me llegó una respuesta rara y no me fío de ella. Te muestro la respuesta esperada y la reviso más tarde.',
  blocked: 'No pude revisar esta frase. Aquí tienes la respuesta esperada para comparar.',
  aiOff: 'La corrección inteligente está apagada por un problema de configuración. Todo lo demás funciona normal.',
  audioFailed: 'Este audio no quiso cargar. Te dejo el texto, o puedes saltar el ejercicio sin perder nada.',
  tapForSound: 'Toca aquí para activar el sonido.',
  saveFailed: 'No pude guardar tu progreso en este dispositivo. Descarga una copia ahora para no perder nada.',
  mayLoseData: 'Este navegador podría borrar tu progreso. Te recomiendo descargar una copia de vez en cuando.',
  syncStuck: 'Hace un día que no logro guardar tu progreso en la nube. Aquí sigue a salvo y lo intento de nuevo solo.',
  badBackup: 'Este archivo no parece una copia de Triolingo, o está dañado. No cambié nada.',
  crashed: 'Algo se rompió por aquí. Te llevé de vuelta y no perdiste nada.',
  signedOutHere: 'La sesión de este aparato se cerró. Tu progreso sigue aquí; entra con tu código para volver a guardarlo en la nube.',
  privacyOnce: 'Ojo: lo que escribes se revisa con la IA gratis de Google, que puede usarlo para mejorar sus productos. Mejor no pongas datos personales reales.',
} as const;
