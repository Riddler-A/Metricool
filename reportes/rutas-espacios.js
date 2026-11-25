// Rutas de Clientes (/marcas), Laboratorio (/lab), Ideas (/ideas) y Equipo (/equipo).
// Cada ruta revisa el permiso aquí, en el servidor; esconder un botón no es seguridad.

const embudos = require('./embudos');
const imagenes = require('./imagenes');
const v = require('./vistas-espacios');
const { TIPOS, ESTADOS, SOLO_ESTRATEGA, limpiar } = require('./contenido');

const R = '/reportes';
const DE_LAB = ['marca', 'estrategia', 'segmento', 'pilar', 'referencia'];

async function listasDe(h, cli) {
  const pares = (tipo) => h.bd.docs(cli.id, tipo).map((d) => [d.id, d.datos.nombre]);
  const embudo = embudos.deCliente(await embudos.todos(h.DATOS), cli.nombre);
  return { pilar: pares('pilar'), segmento: pares('segmento'), etapa: (embudo?.etapas || []).map((e) => [e.id, e.nombre]) };
}

// Devuelve true si atendió la petición. `h` trae bd, u (persona), responder, redirigir…
async function atender(req, res, url, ruta, h) {
  const { bd, u } = h;
  const ok = (html, estado = 200) => (h.responder(res, estado, html), true);
  const ir = (destino, msj, k = 'm') => (h.redirigir(res, `${R}${destino}${msj ? `?${k}=${encodeURIComponent(msj)}` : ''}`), true);
  const no = () => (h.noEncontrado(res), true);
  const avisos = { mensaje: url.searchParams.get('m'), error: url.searchParams.get('e') };
  const post = req.method === 'POST';
  const leer = async (max = 64 * 1024) => new URLSearchParams(await h.leerCuerpo(req, max));

  // ----- Clientes -----
  if (/^\/marcas\/?$/.test(ruta) && !post) {
    const lista = u.clientes().map((c) => ({ ...c, ideas: bd.docs(c.id, 'idea').length, pilares: bd.docs(c.id, 'pilar').length }));
    return ok(v.marcas({ lista, esAdmin: u.esAdmin, ...avisos }));
  }
  if (ruta === '/marcas/nuevo' && post) {
    if (!u.esAdmin) return no();
    const c = bd.asegurarCliente((await leer()).get('nombre'));
    return c ? ir(`/lab/${c.id}`, 'Cliente listo. Empieza por a quién le habla.') : ir('/marcas/', 'Escribe el nombre.', 'e');
  }

  // ----- Equipo -----
  if (/^\/equipo(\/|$)/.test(ruta)) {
    if (!u.esAdmin) return no();
    if (!post) return ok(v.equipoVista({ miembros: bd.miembros(), clientes: bd.clientes(), historial: bd.historial(), yo: u.email, ...avisos }));
    const f = await leer();
    const email = String(f.get('email') || '').trim().toLowerCase();
    try {
      if (ruta === '/equipo/guardar') {
        if (email === u.email && f.get('rol') !== 'admin') throw new Error('No puedes quitarte a ti el rol de administrador.');
        bd.guardarMiembro({ email, nombre: f.get('nombre'), rol: f.get('rol'), clientes: f.getAll('clientes') });
        bd.anotar(u.email, 'dio acceso', 'persona', email, null, `${email} (${f.get('rol')})`);
        return ir('/equipo', 'Guardado.');
      }
      if (ruta === '/equipo/quitar') {
        if (email === u.email) throw new Error('No puedes quitarte a ti.');
        bd.quitarMiembro(email);
        bd.anotar(u.email, 'quitó acceso', 'persona', email, null, email);
        return ir('/equipo', 'Acceso quitado.');
      }
    } catch (e) {
      return ir('/equipo', e.message, 'e');
    }
    return no();
  }

  const m = /^\/(lab|ideas)\/([a-f0-9]{16})(?:\/(.*))?$/.exec(ruta);
  if (!m) return false;
  const [, espacio, cid, resto = ''] = m;
  const cli = bd.cliente(cid);
  if (!cli || !u.ve(cid)) return no(); // igual si no existe que si no es suyo

  if (espacio === 'lab' && resto === '' && !post) {
    return ok(v.laboratorio({
      cliente: cli, u, marca: bd.docs(cid, 'marca')[0], estrategia: bd.docs(cid, 'estrategia')[0], segmentos: bd.docs(cid, 'segmento'),
      pilares: bd.docs(cid, 'pilar'), referencias: bd.docs(cid, 'referencia'), sueltas: bd.docs(cid, 'idea').filter((i) => i.datos.estado === 'suelta'), ...avisos,
    }));
  }
  if (espacio === 'ideas' && resto === '' && !post) {
    const filtro = { pilar: url.searchParams.get('pilar') || '', segmento: url.searchParams.get('segmento') || '' };
    const todas = bd.docs(cid, 'idea');
    const lista = todas.filter((i) => (!filtro.pilar || i.datos.pilar === filtro.pilar) && (!filtro.segmento || i.datos.segmento === filtro.segmento));
    return ok(v.ideas({ cliente: cli, lista, total: todas.length, pilares: bd.docs(cid, 'pilar'), segmentos: bd.docs(cid, 'segmento'), filtro, ...avisos }));
  }
  if (espacio === 'ideas' && resto === 'rapida' && post) {
    const f = await leer();
    const destino = f.get('volver') === 'lab' ? `/lab/${cid}` : `/ideas/${cid}`;
    try {
      bd.crear('idea', cid, { ...limpiar('idea', { titulo: f.get('titulo') }), estado: 'suelta' }, u.email);
      return ir(destino, 'Idea guardada.');
    } catch (e) {
      return ir(destino, e.message, 'e');
    }
  }

  // ----- Un documento: ver, guardar, cambiar de estado o quitar -----
  let tipo, id, accion;
  const partes = resto.split('/');
  if (espacio === 'ideas') [tipo, id, accion] = ['idea', partes[0], partes[1]];
  else [tipo, id, accion] = partes;
  if (partes.length > (espacio === 'ideas' ? 2 : 3)) return no();
  if (espacio === 'lab' && !DE_LAB.includes(tipo)) return no();
  const esNuevo = id === (espacio === 'ideas' ? 'nueva' : 'nuevo');
  let doc = esNuevo ? null : bd.doc(id);
  if (!esNuevo && (!doc || doc.cliente !== cid || doc.tipo !== tipo)) return no();
  if (esNuevo && TIPOS[tipo].unico) doc = bd.docs(cid, tipo)[0] || null;

  const puede = tipo === 'idea' ? u.estratega || !SOLO_ESTRATEGA.includes(doc?.datos.estado) : u.estratega;
  if (esNuevo && !puede) return no();
  const listas = await listasDe(h, cli);
  const extraDe = (d) => (tipo === 'idea' && d ? `<p><span class="etiqueta">${ESTADOS[d.datos.estado]}</span></p>${v.botonesEstado({ cliente: cli, idea: d, u })}` : '');
  const pantalla = (mas, estado = 200) => ok(v.editor({ cliente: cli, tipo, doc, listas, puede, extra: mas.choque ? '' : extraDe(doc), ...mas }), estado);

  if (!post) return accion ? no() : pantalla(avisos);
  if (!puede) return no();

  if (accion === 'borrar') {
    if (!doc) return no();
    const f = await leer();
    return bd.borrar(doc.id, f.get('version'), u.email)
      ? ir(espacio === 'ideas' ? `/ideas/${cid}` : `/lab/${cid}`, 'Se quitó.')
      : pantalla({ error: 'Alguien lo cambió mientras lo veías. Revísalo antes de quitarlo.' }, 409);
  }
  if (accion === 'estado' && tipo === 'idea' && doc) {
    const f = await leer();
    const e = f.get('estado');
    if (!Object.hasOwn(ESTADOS, e) || (SOLO_ESTRATEGA.includes(e) && !u.estratega)) return no();
    return bd.cambiar(doc.id, f.get('version'), { ...doc.datos, estado: e }, u.email, `pasó a ${ESTADOS[e].toLowerCase()}`)
      ? ir(`/ideas/${cid}/${doc.id}`, `Ahora está: ${ESTADOS[e].toLowerCase()}.`)
      : pantalla({ error: 'Alguien cambió la idea mientras la veías. Revísala antes de cambiar su estado.' }, 409);
  }
  if (accion) return no();

  const f = Object.fromEntries(await leer(3 * 1024 * 1024));
  const version = f.version;
  try {
    if (f['foto.imagenNueva']) f.foto = await imagenes.guardar(h.DATOS, f['foto.imagenNueva']);
    const ids = Object.fromEntries(Object.entries(listas).map(([k, l]) => [k, l.map(([x]) => x)]));
    const datos = limpiar(tipo, f, ids, doc?.datos, imagenes.valida(f.foto) ? [f.foto] : []);
    if (tipo === 'idea') datos.estado = doc?.datos.estado || 'suelta';
    if (!doc) {
      const creado = bd.crear(tipo, cid, datos, u.email);
      return ir(espacio === 'ideas' ? `/ideas/${cid}/${creado.id}` : `/lab/${cid}`, 'Guardado.');
    }
    if (bd.cambiar(doc.id, version, datos, u.email)) return ir(espacio === 'ideas' ? `/ideas/${cid}/${doc.id}` : `/lab/${cid}`, 'Guardado.');
    doc = bd.doc(doc.id);
    if (!doc) return no();
    return pantalla({ datos, version: doc.version, choque: doc }, 409);
  } catch (e) {
    // Dos personas llenando a la vez algo que solo existe una vez (marca, estrategia).
    if (TIPOS[tipo].unico && /UNIQUE/.test(e.message)) {
      doc = bd.docs(cid, tipo)[0];
      return pantalla({ datos: f, version: doc.version, choque: doc }, 409);
    }
    if (e.code) throw e; // fallas del sistema: no se muestran al usuario
    return pantalla({ datos: f, version, error: e.message }, 400);
  }
}

module.exports = { atender };
