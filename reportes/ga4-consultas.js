// Consultas en vivo a Google Analytics 4 para el conector de Claude. Solo lectura: lo único
// que hace es pedir informes (runReport). Reutiliza la conexión de Conexiones.
//
// Se pregunta a Google por el periodo completo (no se suman los días guardados), para que
// "usuarios" sean personas distintas en todo el periodo.

const api = require('./redes-api');

const ZONA = 'America/Mexico_City';
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const PERIODOS = ['semana_pasada', 'ultimos_7_dias', 'ultimos_28_dias', 'mes_pasado'];
const MAX_DIAS = 400;

class ErrorConsulta extends Error {} // mensajes que sí se pueden enseñar

const sumar = (f, n) => new Date(Date.parse(`${f}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const diasEntre = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5) + 1;
const fechaReal = (f) => FECHA.test(f || '') && !Number.isNaN(Date.parse(`${f}T12:00:00Z`)) && sumar(f, 0) === f;

// Periodo pedido y el inmediato anterior, del mismo largo (para el mes, el mes anterior).
function rangos({ periodo, inicio, fin } = {}, ahora = new Date()) {
  const hoy = ahora.toLocaleDateString('en-CA', { timeZone: ZONA });
  if (inicio || fin) {
    if (!fechaReal(inicio) || !fechaReal(fin)) throw new ErrorConsulta('Para fechas propias manda inicio y fin como AAAA-MM-DD.');
    if (inicio > fin) throw new ErrorConsulta('La fecha de inicio es posterior a la de fin.');
    if (fin > hoy) throw new ErrorConsulta('La fecha de fin todavía no llega.');
    const n = diasEntre(inicio, fin);
    if (n > MAX_DIAS) throw new ErrorConsulta(`El periodo máximo es de ${MAX_DIAS} días.`);
    return { actual: { inicio, fin }, anterior: { inicio: sumar(inicio, -n), fin: sumar(inicio, -1) } };
  }
  const p = periodo || 'semana_pasada';
  if (p === 'semana_pasada') {
    const dow = (new Date(`${hoy}T12:00:00Z`).getUTCDay() + 6) % 7; // lunes = 0
    const lunes = sumar(hoy, -dow - 7);
    return { actual: { inicio: lunes, fin: sumar(lunes, 6) }, anterior: { inicio: sumar(lunes, -7), fin: sumar(lunes, -1) } };
  }
  if (p === 'mes_pasado') {
    const ultimo = sumar(`${hoy.slice(0, 8)}01`, -1);
    const previo = sumar(`${ultimo.slice(0, 8)}01`, -1);
    return { actual: { inicio: `${ultimo.slice(0, 8)}01`, fin: ultimo }, anterior: { inicio: `${previo.slice(0, 8)}01`, fin: previo } };
  }
  const n = { ultimos_7_dias: 7, ultimos_28_dias: 28 }[p];
  if (!n) throw new ErrorConsulta(`Periodo no válido. Usa: ${PERIODOS.join(', ')}; o inicio y fin.`);
  return { actual: { inicio: sumar(hoy, -n), fin: sumar(hoy, -1) }, anterior: { inicio: sumar(hoy, -2 * n), fin: sumar(hoy, -n - 1) } };
}

// Rutas, fuentes y nombres de eventos los puede inventar cualquier visitante (spam de
// Analytics): se quitan caracteres raros, correos y parámetros, y se acortan.
function limpio(v, max = 120) {
  const s = String(v ?? '')
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/[^\s/@?&=]+(@|%40)[^\s/?&=]+\.[^\s/?&=]+/gi, '[correo]')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}
const sinParametros = (ruta) => String(ruta ?? '').split(/[?#]/)[0];

const red = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const cambio = (a, b) => (b ? red(((a - b) / b) * 100, 1) : null);

// ---------- Permiso de Google (dura una hora; se guarda solo en memoria) ----------

const accesos = new Map();
async function accesoGoogle(cuenta) {
  const ya = accesos.get(cuenta.id);
  if (ya && ya.refresco === cuenta.refresco && ya.vence > Date.now()) return ya.token;
  const t = await api.tokenGoogle({ refresh_token: cuenta.refresco, grant_type: 'refresh_token' });
  accesos.set(cuenta.id, { token: t.access_token, refresco: cuenta.refresco, vence: Date.now() + Math.max(60, (t.expires_in || 3600) - 300) * 1000 });
  return t.access_token;
}

// Devuelve filas [{ dims: [...], actual: [números], anterior: [números] }].
async function informe(cuenta, r, { dims = [], metricas, orden, limite = 10, filtro }) {
  let datos;
  try {
    const token = await accesoGoogle(cuenta);
    const pedir = (rango, extra) => api.informeGa4(token, encodeURIComponent(cuenta.externo), {
      dateRanges: [{ startDate: rango.inicio, endDate: rango.fin }],
      dimensions: dims.map((name) => ({ name })),
      metrics: metricas.map((name) => ({ name })),
      ...(orden ? { orderBys: [{ metric: { metricName: orden }, desc: true }] } : {}),
      ...(filtro ? { metricFilter: filtro } : {}),
      ...extra,
    });
    const actual = await pedir(r.actual, { limit: String(limite) });
    const claves = (actual.rows || []).map((f) => (f.dimensionValues || []).map((d) => d.value));
    // Del periodo anterior solo interesan las mismas filas.
    const soloEsas = dims.length && claves.length
      ? { dimensionFilter: { filter: { fieldName: dims[0], inListFilter: { values: [...new Set(claves.map((c) => c[0]))], caseSensitive: true } } }, limit: '1000' }
      : {};
    const anterior = dims.length && !claves.length ? { rows: [] } : await pedir(r.anterior, soloEsas);
    datos = { actual, anterior };
  } catch (e) {
    accesos.delete(cuenta.id);
    if (/invalid_grant/i.test(e.message)) throw new ErrorConsulta('El permiso de Google Analytics venció. Hay que volver a conectar la cuenta en Prisma → Conexiones → Google Analytics 4.');
    console.error(new Date().toISOString(), 'conector GA4:', cuenta.id, e.estado || '', String(e.message).slice(0, 200));
    if (e.estado === 429) throw new ErrorConsulta('Google Analytics pidió bajar el ritmo. Intenta de nuevo en unos minutos.');
    if (e.estado === 401 || e.estado === 403) throw new ErrorConsulta('Google no permite leer esta propiedad. Revisa la conexión en Prisma → Conexiones.');
    throw new ErrorConsulta('Google Analytics no respondió bien. Intenta de nuevo en unos minutos.');
  }
  const numeros = (f) => metricas.map((_, i) => Number(f?.metricValues?.[i]?.value || 0));
  const clave = (f) => JSON.stringify((f.dimensionValues || []).map((d) => d.value));
  const antes = new Map((datos.anterior.rows || []).map((f) => [clave(f), f]));
  const filas = (datos.actual.rows || []).map((f) => ({ dims: (f.dimensionValues || []).map((d) => d.value), actual: numeros(f), anterior: numeros(antes.get(clave(f))) }));
  if (!dims.length && !filas.length) filas.push({ dims: [], actual: numeros(null), anterior: numeros(datos.anterior.rows?.[0]) });
  return filas;
}

const comparar = (a, b) => ({ actual: a, anterior: b, cambio_pct: cambio(a, b) });

// ---------- Las consultas que ofrece el conector ----------

async function resumen(cuenta, r) {
  const [f] = await informe(cuenta, r, { metricas: ['activeUsers', 'newUsers', 'sessions', 'screenPageViews', 'engagementRate', 'averageSessionDuration', 'keyEvents'] });
  const par = (i, fn = (x) => x) => comparar(fn(f.actual[i]), fn(f.anterior[i]));
  const tasa = par(4, (x) => red(x * 100, 1));
  return {
    usuarios: par(0), usuarios_nuevos: par(1), sesiones: par(2), vistas_de_pagina: par(3),
    // En un porcentaje se comparan puntos, no "por ciento de un por ciento".
    tasa_de_interaccion_pct: { actual: tasa.actual, anterior: tasa.anterior, cambio_en_puntos: red(tasa.actual - tasa.anterior, 1) },
    duracion_promedio_segundos: par(5, (x) => Math.round(x)), eventos_clave: par(6),
  };
}

async function fuentes(cuenta, r, limite) {
  const [canales, detalle] = await Promise.all([
    informe(cuenta, r, { dims: ['sessionDefaultChannelGroup'], metricas: ['sessions', 'activeUsers', 'keyEvents'], orden: 'sessions', limite: 20 }),
    informe(cuenta, r, { dims: ['sessionSourceMedium'], metricas: ['sessions', 'activeUsers', 'keyEvents'], orden: 'sessions', limite }),
  ]);
  const fila = (nombre) => (f) => ({ [nombre]: limpio(f.dims[0]), sesiones: comparar(f.actual[0], f.anterior[0]), usuarios: f.actual[1], eventos_clave: f.actual[2] });
  return { canales: canales.map(fila('canal')), fuentes: detalle.map(fila('fuente_medio')) };
}

async function paginas(cuenta, r, limite) {
  const filas = await informe(cuenta, r, { dims: ['pagePath'], metricas: ['screenPageViews', 'activeUsers', 'userEngagementDuration', 'keyEvents'], orden: 'screenPageViews', limite });
  return {
    paginas: filas.map((f) => ({
      pagina: limpio(sinParametros(f.dims[0])), vistas: comparar(f.actual[0], f.anterior[0]), usuarios: f.actual[1],
      segundos_de_interaccion_por_usuario: f.actual[1] ? Math.round(f.actual[2] / f.actual[1]) : 0, eventos_clave: f.actual[3],
    })),
  };
}

async function eventosClave(cuenta, r, limite) {
  const filas = await informe(cuenta, r, {
    dims: ['eventName'], metricas: ['keyEvents', 'totalUsers'], orden: 'keyEvents', limite,
    filtro: { filter: { fieldName: 'keyEvents', numericFilter: { operation: 'GREATER_THAN', value: { int64Value: '0' } } } },
  });
  return {
    eventos: filas.map((f) => ({ evento: limpio(f.dims[0], 60), veces: comparar(f.actual[0], f.anterior[0]), usuarios: f.actual[1] })),
    ...(filas.length ? {} : { nota: 'No hubo eventos clave en el periodo, o no hay ninguno marcado como clave en GA4 (Administrar → Eventos).' }),
  };
}

async function dispositivosYCiudades(cuenta, r, limite) {
  const pedir = (dims, n) => informe(cuenta, r, { dims, metricas: ['activeUsers', 'sessions', 'engagementRate'], orden: 'activeUsers', limite: n });
  const [disp, ciud] = await Promise.all([pedir(['deviceCategory'], 5), pedir(['city', 'country'], limite)]);
  const fila = (f) => ({ usuarios: comparar(f.actual[0], f.anterior[0]), sesiones: f.actual[1], tasa_de_interaccion_pct: red(f.actual[2] * 100, 1) });
  return {
    dispositivos: disp.map((f) => ({ dispositivo: limpio(f.dims[0], 30), ...fila(f) })),
    ciudades: ciud.map((f) => ({ ciudad: limpio(f.dims[0], 60), pais: limpio(f.dims[1], 60), ...fila(f) })),
  };
}

module.exports = { rangos, resumen, fuentes, paginas, eventosClave, dispositivosYCiudades, limpio, ErrorConsulta, PERIODOS, MAX_DIAS };
