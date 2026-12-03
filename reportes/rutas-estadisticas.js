// Rutas de Conexiones (/conexiones) y Estadísticas (/estadisticas).
// Solo estrategas. Cada quien ve únicamente las cuentas de los clientes que tiene asignados.

const crypto = require('node:crypto');
const { pagina, encabezado, esc } = require('./vistas');
const api = require('./redes-api');
const postiz = require('./postiz');

const R = '/reportes';
const RED = { facebook: 'Facebook', instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok', meta_ads: 'Meta Ads', ga4: 'Google Analytics 4' };
const NOMBRE_RED = { meta: 'Facebook e Instagram', google: 'YouTube', tiktok: 'TikTok', anuncios: 'Meta Ads (campañas)', ga4: 'Google Analytics 4' };
// Cada tipo de conexión: cómo empieza y a qué dirección de regreso vuelve.
const INICIOS = {
  meta: { url: (e) => api.urlMeta(e), vuelta: 'meta', cuentas: (c) => api.cuentasMeta(c) },
  anuncios: { url: (e) => api.urlAnuncios(e), vuelta: 'meta', cuentas: (c) => api.cuentasAnuncios(c) },
  google: { url: (e) => api.urlGoogle(e), vuelta: 'google', cuentas: (c) => api.cuentasGoogle(c) },
  ga4: { url: (e) => api.urlGa4(e), vuelta: 'google', cuentas: (c) => api.cuentasGa4(c) },
  tiktok: { url: (e) => api.urlTiktok(e), vuelta: 'tiktok', cuentas: (c) => api.cuentasTiktok(c) },
};
const detalleCuenta = (c) => (c.red === 'meta_ads' ? `moneda ${c.usuario || 'MXN'}` : c.red === 'ga4' ? c.usuario : c.usuario ? `@${c.usuario.replace(/^@/, '')}` : '');
const pendientes = new Map(); // estado de inicio de sesión y cuentas por elegir (10 min)

function guardarPendiente(datos) {
  const id = crypto.randomBytes(16).toString('hex');
  pendientes.set(id, { ...datos, vence: Date.now() + 10 * 60000 });
  for (const [k, v] of pendientes) if (v.vence < Date.now()) pendientes.delete(k);
  return id;
}
function tomarPendiente(id, email) {
  const p = pendientes.get(String(id || ''));
  if (!p || p.vence < Date.now() || p.email !== email) return null;
  return p;
}

const fechaHora = (iso) => (iso ? new Date(iso).toLocaleString('es-MX', { timeZone: 'America/Mexico_City', dateStyle: 'medium', timeStyle: 'short' }) : 'nunca');

function marco(titulo, cuerpo, { css = 'formulario.css', script = '', clase = '' } = {}) {
  return pagina({
    titulo,
    css,
    clase,
    cuerpo: `${encabezado()}${cuerpo}${script ? `<script src="${R}/estatico/${script}" defer></script>` : ''}`,
  });
}

function vistaConexiones({ cuentas, clientes, u, mensaje, error, faltan }) {
  const opciones = (sel) => `<option value="">Sin cliente (solo administradores)</option>${clientes.map((c) => `<option value="${esc(c.id)}"${c.id === sel ? ' selected' : ''}>${esc(c.nombre)}</option>`).join('')}`;
  const fila = (c) => `<tr>
  <td><div class="cuenta-celda">${c.foto ? `<img src="${esc(c.foto)}" alt="" width="36" height="36" loading="lazy" referrerpolicy="no-referrer">` : '<span class="sin-foto-red"></span>'}
    <div><strong>${esc(c.nombre)}</strong><small>${RED[c.red] || c.red}${detalleCuenta(c) ? ` · ${esc(detalleCuenta(c))}` : ''}</small></div></div></td>
  <td><form method="post" action="${R}/conexiones/cliente" class="form-linea"><input type="hidden" name="id" value="${esc(c.id)}">
    <select name="cliente" aria-label="Cliente de ${esc(c.nombre)}" data-enviar-al-cambiar>${opciones(c.cliente)}</select><noscript><button class="boton terciario">Guardar</button></noscript></form></td>
  <td>${c.sincronizando ? '<span class="estado-sinc">Actualizando…</span>' : c.error ? `<span class="estado-error">${esc(c.error)}</span>` : `<small>${esc(fechaHora(c.sincronizado))}</small>`}</td>
  <td class="acciones-celda">
    <form method="post" action="${R}/conexiones/actualizar" class="form-linea"><input type="hidden" name="id" value="${esc(c.id)}"><button class="boton terciario">Actualizar</button></form>
    <details class="desconectar"><summary class="boton terciario">Desconectar</summary>
      <form method="post" action="${R}/conexiones/desconectar"><input type="hidden" name="id" value="${esc(c.id)}">
      <label class="check"><input type="checkbox" name="borrar" value="1"> Borrar también sus publicaciones y estadísticas guardadas</label>
      <button class="boton peligro">Desconectar ${esc(c.nombre)}</button></form></details>
  </td></tr>`;

  // Agrupadas por cliente (las sin cliente al final).
  const grupos = [...clientes.map((cl) => ({ nombre: cl.nombre, lista: cuentas.filter((c) => c.cliente === cl.id) })), { nombre: 'Sin cliente asignado', lista: cuentas.filter((c) => !c.cliente || !clientes.some((cl) => cl.id === c.cliente)) }].filter((g) => g.lista.length);
  const tablas = grupos.map((g) => `<h3 class="grupo-cliente">${esc(g.nombre)} <small>${g.lista.length} ${g.lista.length === 1 ? 'cuenta' : 'cuentas'}</small></h3>
<div class="tabla-desliza"><table class="tabla-cuentas"><thead><tr><th>Cuenta</th><th>Cliente</th><th>Última actualización</th><th></th></tr></thead><tbody>${g.lista.map(fila).join('')}</tbody></table></div>`).join('');
  return marco('Conexiones', `<main class="contenedor ancho">
<div class="titular"><div><h1>Conexiones</h1><p class="nota">Conecta cada cuenta directo con la red para traer <strong>todas</strong> sus publicaciones, también las que no salieron de Postiz (las que subes desde el celular, Meta Business Suite u otra herramienta).</p></div></div>
${mensaje ? `<p class="aviso exito">${esc(mensaje)}</p>` : ''}${error ? `<p class="aviso" role="alert">${esc(error)}</p>` : ''}
${faltan.length ? `<p class="aviso">Falta configurar en el servidor: ${faltan.map(esc).join(', ')}.</p>` : ''}
<div class="conectar-redes">
  <a class="tarjeta-red facebook" href="${R}/conexiones/meta"><strong>Facebook e Instagram</strong><span>Páginas de Facebook y sus cuentas de Instagram profesionales</span></a>
  <a class="tarjeta-red youtube" href="${R}/conexiones/google"><strong>YouTube</strong><span>Canales de YouTube y sus estadísticas</span></a>
  <a class="tarjeta-red tiktok" href="${R}/conexiones/tiktok"><strong>TikTok</strong><span>Cuentas de TikTok: videos, vistas y seguidores</span></a>
  <a class="tarjeta-red anuncios" href="${R}/conexiones/anuncios"><strong>Meta Ads</strong><span>Campañas de Facebook e Instagram: inversión, clics y resultados</span></a>
  <a class="tarjeta-red ga4" href="${R}/conexiones/ga4"><strong>Google Analytics 4</strong><span>Visitas al sitio web y de qué redes llegan</span></a>
</div>
<p class="nota">¿No aparece alguna página o cuenta? Al conectar, en la ventana de Facebook elige <strong>«Editar acceso»</strong> (o «Elegir lo que permites») y marca <strong>todas</strong> las páginas, cuentas de Instagram y cuentas publicitarias que quieras medir. Si ya estaba conectada, conectarla otra vez no duplica nada.</p>
<section class="bloque"><h2>Cuentas conectadas por cliente</h2>
${cuentas.length ? `${tablas}
<form method="post" action="${R}/conexiones/actualizar"><input type="hidden" name="id" value="todas"><button class="boton secundario">Actualizar todas ahora</button></form>
<p class="nota">Se actualizan solas cada 6 horas. La primera vez se traen los últimos 6 meses.</p>` : '<p>Todavía no hay cuentas conectadas.</p>'}
</section>
${u.esAdmin ? '' : '<p class="nota">Solo ves las cuentas de tus clientes.</p>'}
</main>`, { script: 'formulario.js' });
}

function vistaElegir({ id, lista, clientes, red }) {
  const opciones = `<option value="">Sin cliente</option>${clientes.map((c) => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('')}`;
  return marco('Elegir cuentas', `<main class="contenedor angosto">
<h1>¿Qué cuentas conectamos?</h1>
<p class="nota">Estas son las cuentas de ${esc(red)} a las que diste acceso. Marca las que quieras medir y elige de qué cliente es cada una.</p>
<form method="post" action="${R}/conexiones/elegir" class="bloque"><input type="hidden" name="pendiente" value="${esc(id)}">
${lista.length ? lista.map((c, i) => `<div class="elegir-cuenta">
  <label class="check"><input type="checkbox" name="cuenta" value="${i}" checked>
  ${c.foto ? `<img src="${esc(c.foto)}" alt="" width="32" height="32" referrerpolicy="no-referrer">` : ''}<span><strong>${esc(c.nombre)}</strong><small>${RED[c.red]}${detalleCuenta(c) ? ` · ${esc(detalleCuenta(c))}` : ''}</small></span></label>
  <select name="cliente.${i}" aria-label="Cliente de ${esc(c.nombre)}">${opciones}</select></div>`).join('') : '<p>No encontramos cuentas. Revisa que hayas marcado las páginas al dar acceso.</p>'}
<div class="acciones"><button class="boton">Conectar las marcadas</button> <a class="boton secundario" href="${R}/conexiones/">Cancelar</a></div>
</form></main>`);
}

function vistaEstadisticas(pestana) {
  return marco('Estadísticas', `<main class="estadisticas" id="estadisticas" data-pestana="${esc(pestana)}" data-base="${R}">
<noscript><p class="aviso">Las estadísticas necesitan JavaScript activado.</p></noscript>
<p class="cargando">Cargando estadísticas…</p>
</main>`, { css: 'estadisticas.css', script: 'estadisticas.js', clase: 'pagina-estadisticas' });
}

function json(res, estado, datos) {
  res.writeHead(estado, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(datos));
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

// Busca, para cada publicación traída de la red, si salió de Postiz (y con qué pilar).
function marcarPostiz(pubs, dePostiz) {
  const llaves = dePostiz.map((p) => ({ url: String(p.releaseURL || ''), pilar: p.tags?.map((t) => t.tag?.name).filter(Boolean)[0] || '' }));
  for (const p of pubs) {
    const corto = String(p.id).split('_').pop();
    const hit = llaves.find((k) => k.url && ((p.enlace && (k.url === p.enlace || p.enlace.startsWith(k.url.replace(/\/$/, '')))) || k.url.includes(corto)));
    p.origen = hit ? 'postiz' : 'fuera';
    p.pilar = hit?.pilar || '';
  }
}

async function atender(req, res, url, ruta, h) {
  const { u, redes } = h;
  const post = req.method === 'POST';
  const ok = (html) => (h.responder(res, 200, html), true);
  const ir = (destino, msj, k = 'm') => (h.redirigir(res, `${R}${destino}${msj ? `?${k}=${encodeURIComponent(msj)}` : ''}`), true);
  const leer = async () => new URLSearchParams(await h.leerCuerpo(req, 64 * 1024));
  const visible = (c) => c && (u.esAdmin || (c.cliente && u.ve(c.cliente)));
  const misCuentas = () => redes.cuentas().filter(visible);
  const clientes = u.clientes();

  // ----- Conexiones -----
  if (/^\/conexiones\/?$/.test(ruta) && !post) {
    const cfg = api.config();
    const faltan = [
      !cfg.publica && 'URL_PUBLICA',
      !redes.cifradoListo && 'LLAVE_CONEXIONES',
      (!cfg.metaId || !cfg.metaSecreto) && 'FACEBOOK_APP_ID / FACEBOOK_APP_SECRET',
      (!cfg.googleId || !cfg.googleSecreto) && 'YOUTUBE_CLIENT_ID / YOUTUBE_CLIENT_SECRET',
      (!cfg.tiktokId || !cfg.tiktokSecreto) && 'TIKTOK_CLIENT_ID / TIKTOK_CLIENT_SECRET',
    ].filter(Boolean);
    const cuentas = misCuentas().map((c) => ({ ...c, sincronizando: api.sincronizando(c.id) }));
    return ok(vistaConexiones({ cuentas, clientes, u, faltan, mensaje: url.searchParams.get('m'), error: url.searchParams.get('e') }));
  }
  const inicio = /^\/conexiones\/(meta|google|tiktok|anuncios|ga4)$/.exec(ruta);
  if (inicio && !post) {
    if (!redes.cifradoListo) return ir('/conexiones/', 'Falta LLAVE_CONEXIONES en el servidor.', 'e');
    try {
      const estado = guardarPendiente({ email: u.email, red: inicio[1] });
      res.writeHead(302, { location: INICIOS[inicio[1]].url(estado), 'cache-control': 'no-store' });
      res.end();
      return true;
    } catch (e) {
      return ir('/conexiones/', e.message, 'e');
    }
  }
  const regreso = /^\/conexiones\/(meta|google|tiktok)\/vuelta$/.exec(ruta);
  if (regreso && !post) {
    const estado = tomarPendiente(url.searchParams.get('state'), u.email);
    pendientes.delete(String(url.searchParams.get('state')));
    if (!estado || INICIOS[estado.red]?.vuelta !== regreso[1]) return ir('/conexiones/', 'La conexión tardó demasiado o no empezó aquí. Inténtalo de nuevo.', 'e');
    if (!url.searchParams.get('code')) return ir('/conexiones/', 'No se dio acceso. Si fue un error, inténtalo de nuevo.', 'e');
    try {
      const lista = await INICIOS[estado.red].cuentas(url.searchParams.get('code'));
      const id = guardarPendiente({ email: u.email, lista });
      return ok(vistaElegir({ id, lista, clientes, red: NOMBRE_RED[estado.red] }));
    } catch (e) {
      return ir('/conexiones/', `No se pudo conectar: ${e.message}`, 'e');
    }
  }
  if (ruta === '/conexiones/elegir' && post) {
    const f = await leer();
    const p = tomarPendiente(f.get('pendiente'), u.email);
    if (!p?.lista) return ir('/conexiones/', 'La conexión venció. Inténtalo de nuevo.', 'e');
    pendientes.delete(f.get('pendiente'));
    const nuevas = [];
    for (const i of f.getAll('cuenta')) {
      const c = p.lista[Number(i)];
      if (!c) continue;
      let cliente = f.get(`cliente.${i}`) || null;
      if (cliente && !u.ve(cliente)) cliente = null;
      if (!cliente && !u.esAdmin) return ir('/conexiones/', 'Elige un cliente para cada cuenta.', 'e');
      nuevas.push(redes.guardarCuenta({ ...c, cliente, autor: u.email }));
    }
    for (const id of nuevas) api.sincronizar(redes, id);
    return ir('/conexiones/', nuevas.length ? `Listo: ${nuevas.length === 1 ? 'se conectó 1 cuenta' : `se conectaron ${nuevas.length} cuentas`}. Estamos trayendo sus publicaciones; tarda unos minutos.` : 'No marcaste ninguna cuenta.');
  }
  if (ruta === '/conexiones/cliente' && post) {
    const f = await leer();
    const c = redes.cuenta(f.get('id'));
    const cliente = f.get('cliente') || null;
    if (!visible(c) || (cliente && !u.ve(cliente)) || (!cliente && !u.esAdmin)) return ir('/conexiones/', 'No tienes permiso para ese cambio.', 'e');
    redes.asignarCliente(c.id, cliente);
    return ir('/conexiones/', 'Cliente actualizado.');
  }
  if (ruta === '/conexiones/actualizar' && post) {
    const id = (await leer()).get('id');
    const lista = id === 'todas' ? misCuentas() : [redes.cuenta(id)].filter(visible);
    (async () => { for (const c of lista) await api.sincronizar(redes, c.id); })();
    const volver = req.headers.referer && /\/estadisticas/.test(req.headers.referer) ? null : '/conexiones/';
    if (!volver) return (json(res, 202, { ok: true }), true);
    return ir(volver, 'Actualizando. Recarga en unos minutos para ver lo nuevo.');
  }
  if (ruta === '/conexiones/desconectar' && post) {
    const f = await leer();
    const c = redes.cuenta(f.get('id'));
    if (!visible(c)) return ir('/conexiones/', 'No encontramos esa cuenta.', 'e');
    if (f.get('borrar') === '1') redes.borrarTodo(c.id);
    else redes.desconectar(c.id);
    return ir('/conexiones/', `${c.nombre} quedó desconectada${f.get('borrar') === '1' ? ' y sus datos se borraron' : ''}.`);
  }

  // ----- Estadísticas -----
  if (/^\/estadisticas\/?$/.test(ruta) && !post) return ok(vistaEstadisticas('resumen'));
  if (/^\/estadisticas\/publicaciones\/?$/.test(ruta) && !post) return ok(vistaEstadisticas('publicaciones'));

  if (ruta === '/estadisticas/datos' && !post) {
    const desde = url.searchParams.get('desde');
    const hasta = url.searchParams.get('hasta');
    if (!FECHA.test(desde || '') || !FECHA.test(hasta || '') || desde > hasta) return (json(res, 400, { error: 'Fechas no válidas' }), true);
    const todas = misCuentas();
    const pedidas = (url.searchParams.get('cuentas') || '').split(',').filter(Boolean);
    const ids = (pedidas.length ? todas.filter((c) => pedidas.includes(c.id)) : todas).map((c) => c.id);
    const pubs = redes.publicaciones(ids, `${desde}T00:00:00.000Z`, hasta).map((p) => ({
      c: p.cuenta, id: p.id, f: p.fecha, fo: p.formato, t: String(p.texto || '').slice(0, 600), e: p.enlace, mi: p.miniatura, m: p.metricas,
      enlace: p.enlace,
    }));
    let avisoPostiz = '';
    try {
      marcarPostiz(pubs, await postiz.publicadas(req.headers.cookie || '', desde, hasta));
    } catch (e) {
      avisoPostiz = 'No se pudo consultar Postiz para saber qué publicaciones salieron de ahí.';
      for (const p of pubs) p.origen = 'fuera';
    }
    for (const p of pubs) {
      p.o = p.origen;
      p.pi = p.pilar;
      delete p.origen; delete p.pilar; delete p.enlace;
    }
    const nombres = Object.fromEntries(clientes.map((c) => [c.id, c.nombre]));
    return (json(res, 200, {
      cuentas: todas.map((c) => ({ id: c.id, red: c.red, nombre: c.nombre, usuario: c.usuario, foto: c.foto, cliente: c.cliente, clienteNombre: nombres[c.cliente] || '', sincronizado: c.sincronizado, error: c.error, actualizando: api.sincronizando(c.id) })),
      publicaciones: pubs,
      diario: redes.diario(ids, desde, hasta).map((d) => [d.cuenta, d.fecha, d.metrica, d.valor]),
      campanas: redes.campanas(ids).map((c) => ({ c: c.cuenta, id: c.id, nombre: c.nombre, objetivo: c.objetivo, estado: c.estado, presupuesto: c.presupuesto })),
      anuncios: redes.campanasDia(ids, desde, hasta).map((d) => [d.cuenta, d.campana, d.fecha, d.metricas]),
      web: redes.fuentes(ids, desde, hasta).map((d) => [d.cuenta, d.fecha, d.canal, d.fuente, d.sesiones, d.usuarios, d.eventos]),
      aviso: avisoPostiz,
    }), true);
  }
  if (ruta === '/estadisticas/evolucion' && !post) {
    const c = redes.cuenta(url.searchParams.get('cuenta'));
    if (!visible(c)) return (json(res, 404, { error: 'No encontrada' }), true);
    return (json(res, 200, { puntos: redes.evolucion(c.id, url.searchParams.get('id')) }), true);
  }
  return false;
}

module.exports = { atender, marcarPostiz };
