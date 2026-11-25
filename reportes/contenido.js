// Qué se guarda en el Laboratorio y en Ideas. Las pantallas se arman con esta lista.

const OBJETIVOS = {
  conocer: ['Que nos conozcan', 'alcance y compartidos'],
  servir: ['Que les sirva', 'guardados'],
  conversar: ['Que conversen', 'comentarios'],
  actuar: ['Que actúen', 'clics en su enlace rastreable'],
  comprar: ['Que compren', 'registro del cliente, por periodo'],
};
const FORMATOS = ['Reel / video', 'Carrusel', 'Imagen', 'Historia', 'Texto', 'Otro'];
const ESTADOS = { suelta: 'Suelta', desarrollada: 'Desarrollada', aprobada: 'Aprobada', descartada: 'Descartada' };
// Pasar a estos estados, o cambiar una idea que ya está en ellos, le toca a estrategas.
const SOLO_ESTRATEGA = ['aprobada', 'descartada'];

const t = (clave, etiqueta, ayuda = '', max = 120) => ({ clave, etiqueta, ayuda, max, tipo: 'texto' });
const p = (clave, etiqueta, ayuda = '', max = 4000) => ({ clave, etiqueta, ayuda, max, tipo: 'parrafo' });
const foto = (etiqueta) => ({ clave: 'foto', etiqueta, tipo: 'foto' });
const enlace = (etiqueta) => ({ clave: 'enlace', etiqueta, max: 1000, tipo: 'enlace' });

const TIPOS = {
  marca: {
    nombre: 'Marca',
    unico: true,
    campos: [
      p('que', '¿Qué hace y qué la hace distinta?'),
      p('oferta', 'Productos o servicios que más interesa mover'),
      p('contexto', 'Contexto', 'Competencia, ciudad, momento del negocio, temporadas.'),
      p('fechas', 'Fechas clave del año'),
      p('voz', 'Cómo habla', 'Ej. de tú, cercana, con humor ligero.'),
      p('dice', 'Lo que sí dice'),
      p('nodice', 'Lo que nunca dice'),
    ],
  },
  estrategia: {
    nombre: 'Estrategia',
    unico: true,
    campos: [
      p('resumen', 'La estrategia en dos o tres frases', 'Es lo que se ve en el Laboratorio.', 600),
      p('objetivo', 'Objetivo de negocio'),
      p('mensaje', 'Mensaje central'),
      p('detalle', 'Detalle'),
    ],
  },
  segmento: {
    nombre: 'Segmento',
    campos: [
      { ...t('nombre', 'Nombre del segmento', 'Ej. Oficinistas de la zona'), requerido: true },
      foto('Foto que lo represente'),
      p('datos', 'Datos', 'Edad, ciudad, ocupación, hábitos.'),
      p('dolores', 'Dolores'),
      p('deseos', 'Deseos'),
      p('objeciones', 'Objeciones', 'Por qué no compra.'),
      p('frases', 'Frases textuales', 'Cómo lo dice con sus palabras. No pongas nombres ni datos personales.'),
    ],
  },
  pilar: {
    nombre: 'Pilar',
    campos: [
      { ...t('nombre', 'Nombre del pilar', 'Usa el mismo nombre como etiqueta en Postiz: así se mide en los reportes.', 60), requerido: true },
      p('descripcion', 'De qué trata', '', 1000),
      { clave: 'objetivo', etiqueta: 'Objetivo', tipo: 'objetivo' },
      { clave: 'proporcion', etiqueta: 'Proporción meta del contenido (%)', tipo: 'numero', min: 0, max: 100 },
    ],
  },
  referencia: {
    nombre: 'Marca de referencia',
    campos: [
      { ...t('nombre', 'Marca'), requerido: true },
      foto('Imagen o captura'),
      enlace('Enlace'),
      p('tomar', 'Qué tomar de ella', '', 1000),
      p('evitar', 'Qué evitar', '', 1000),
    ],
  },
  idea: {
    nombre: 'Idea',
    campos: [
      { ...t('titulo', 'Idea', '', 160), requerido: true },
      p('descripcion', 'Desarrollo'),
      { clave: 'pilar', etiqueta: 'Pilar', tipo: 'ref', de: 'pilar' },
      { clave: 'segmento', etiqueta: 'A quién le habla', tipo: 'ref', de: 'segmento' },
      { clave: 'objetivo', etiqueta: 'Objetivo', tipo: 'objetivo', hereda: true },
      { clave: 'etapa', etiqueta: 'Etapa del embudo', tipo: 'ref', de: 'etapa' },
      { clave: 'formato', etiqueta: 'Formato', tipo: 'opciones', opciones: FORMATOS },
      p('gancho', 'Gancho', 'La primera frase o los primeros 3 segundos.', 500),
      t('cta', 'Llamado a la acción', '', 200),
      enlace('Referencia (enlace)'),
      foto('Imagen de referencia'),
    ],
  },
};

function httpValido(u) {
  try {
    return ['http:', 'https:'].includes(new URL(u).protocol);
  } catch {
    return false;
  }
}

// Limpia lo enviado. `listas` = { pilar: [ids], segmento: [ids], etapa: [ids] } del mismo
// cliente; `fotosValidas` = nombres que este documento puede usar.
function limpiar(tipo, f, listas = {}, previo = {}, fotosValidas = []) {
  const d = {};
  for (const c of TIPOS[tipo].campos) {
    const v = String(f[c.clave] ?? '').replace(/\r\n/g, '\n').trim();
    const sigueIgual = v !== '' && v === previo[c.clave];
    if (c.tipo === 'texto' || c.tipo === 'parrafo') d[c.clave] = v.slice(0, c.max);
    else if (c.tipo === 'enlace') {
      if (v && (!httpValido(v) || v.length > c.max)) throw new Error('El enlace debe empezar con https:// o http://');
      d[c.clave] = v;
    } else if (c.tipo === 'numero') {
      if (v !== '' && (!/^\d{1,3}$/.test(v) || Number(v) < c.min || Number(v) > c.max)) throw new Error(`"${c.etiqueta}" va de ${c.min} a ${c.max}.`);
      d[c.clave] = v === '' ? null : Number(v);
    } else if (c.tipo === 'objetivo') d[c.clave] = Object.hasOwn(OBJETIVOS, v) ? v : '';
    else if (c.tipo === 'opciones') d[c.clave] = c.opciones.includes(v) ? v : '';
    // Una referencia a algo ya quitado se conserva si no se tocó; una inventada no entra.
    else if (c.tipo === 'ref') d[c.clave] = (listas[c.de] || []).includes(v) || sigueIgual ? v : '';
    else if (c.tipo === 'foto') d[c.clave] = sigueIgual || fotosValidas.includes(v) ? v : '';
    if (c.requerido && !d[c.clave]) throw new Error(`Falta "${c.etiqueta}".`);
  }
  return d;
}

// Objetivo propio de la idea o, si no tiene, el de su pilar.
const objetivoDe = (idea, pilares) => idea.objetivo || pilares.find((x) => x.id === idea.pilar)?.datos.objetivo || '';

module.exports = { OBJETIVOS, FORMATOS, ESTADOS, SOLO_ESTRATEGA, TIPOS, limpiar, objetivoDe, httpValido };
