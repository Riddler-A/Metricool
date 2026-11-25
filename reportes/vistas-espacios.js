// Pantallas de Clientes, Laboratorio, Ideas y Equipo.

const { pagina, encabezado, esc, fechaLarga, diaMexico } = require('./vistas');
const { OBJETIVOS, ESTADOS, SOLO_ESTRATEGA, TIPOS, objetivoDe, httpValido } = require('./contenido');
const { ROLES } = require('./equipo');

const R = '/reportes';
const FOTO = /^[a-f0-9]{16}\.(jpg|png)$/;
const texto = (v) => esc(v).replace(/\n/g, '<br>');
const corto = (v, n) => (String(v || '').length > n ? `${String(v).slice(0, n - 1)}…` : String(v || ''));
const img = (f, clase = '') => (FOTO.test(f || '') ? `<img class="${clase}" src="${R}/imagenes/${esc(f)}" alt="">` : `<span class="${clase} sin-foto" aria-hidden="true"></span>`);

function marco({ titulo, migas, cliente, activo, cuerpo, mensaje, error }) {
  const pestanas = cliente
    ? `<nav class="pestanas" aria-label="Espacios del cliente"><strong>${esc(cliente.nombre)}</strong>
  <a href="${R}/lab/${cliente.id}"${activo === 'lab' ? ' aria-current="page"' : ''}>Laboratorio</a>
  <a href="${R}/ideas/${cliente.id}"${activo === 'ideas' ? ' aria-current="page"' : ''}>Ideas</a>
  <a class="cambiar" href="${R}/marcas/">Cambiar de cliente</a></nav>`
    : '';
  return pagina({
    titulo,
    css: 'formulario.css',
    cuerpo: `${encabezado(migas)}<main class="contenedor ancho">${pestanas}
${mensaje ? `<p class="aviso exito">${esc(mensaje)}</p>` : ''}${error ? `<p class="aviso" role="alert">${esc(error)}</p>` : ''}
${cuerpo}</main><script src="${R}/estatico/formulario.js" defer></script>`,
  });
}

function sinAcceso(hayAdmin) {
  return pagina({
    titulo: 'Sin acceso',
    css: 'formulario.css',
    cuerpo: `<main class="contenedor angosto"><h1>Todavía no tienes acceso</h1>
<p>${hayAdmin ? 'Pide a quien administra Prisma CN que te agregue en Equipo con el correo con el que iniciaste sesión.' : 'Falta definir al administrador: en el archivo .env del servidor, pon su correo en REPORTES_ADMIN y reinicia el servicio de reportes.'}</p>
<p><a class="boton secundario" href="/launches">Volver a Postiz</a></p></main>`,
  });
}

// ---------- Clientes ----------

function marcas({ lista, esAdmin, mensaje, error }) {
  const tarjetas = lista.map((c) => `<li class="tarjeta"><div><h3>${esc(c.nombre)}</h3><p>${c.ideas} ideas · ${c.pilares} pilares</p></div>
<div class="acciones"><a class="boton secundario" href="${R}/lab/${c.id}">Laboratorio</a><a class="boton secundario" href="${R}/ideas/${c.id}">Ideas</a></div></li>`).join('');
  return marco({
    titulo: 'Clientes', mensaje, error,
    cuerpo: `<h1>Clientes</h1>
${esAdmin ? `<form method="post" action="${R}/marcas/nuevo" class="bloque en-linea"><label class="campo"><span>Cliente nuevo</span><input type="text" name="nombre" maxlength="80" required></label><button class="boton" type="submit">Agregar cliente</button></form>` : ''}
<ul class="lista">${tarjetas || `<li class="vacio">${esAdmin ? 'Agrega el primer cliente.' : 'Todavía no te han asignado clientes.'}</li>`}</ul>`,
  });
}

// ---------- Laboratorio ----------

function laboratorio({ cliente, u, marca, estrategia, segmentos, pilares, referencias, sueltas, mensaje, error }) {
  const edita = u.estratega;
  const ruta = (tipo, id) => `${R}/lab/${cliente.id}/${tipo}/${id}`;
  const abrir = (d, etiqueta) => `<a class="boton terciario" href="${ruta(d.tipo, d.id)}">${etiqueta || (edita ? 'Editar' : 'Ver')}</a>`;
  const mas = (tipo, etiqueta) => (edita ? `<a class="boton terciario" href="${ruta(tipo, 'nuevo')}">+ ${etiqueta}</a>` : '');
  const unico = (d, tipo) => (d ? abrir(d, '+ Detalle') : edita ? `<a class="boton terciario" href="${ruta(tipo, 'nuevo')}">Llenar</a>` : '');
  const suma = pilares.reduce((s, x) => s + (x.datos.proporcion || 0), 0);
  const vacio = (t) => `<p class="nota">${t}</p>`;
  return marco({
    titulo: `Laboratorio de ${cliente.nombre}`, cliente, activo: 'lab', mensaje, error,
    cuerpo: `<h1>Laboratorio de contenido</h1>
<div class="lab">
<section class="bloque lab-seg"><h2>A quién le habla</h2>${segmentos.map((s) => `<article class="ficha">${img(s.datos.foto, 'foto-seg')}<h3>${esc(s.datos.nombre)}</h3><p>${texto(corto(s.datos.datos, 140))}</p>${abrir(s)}</article>`).join('') || vacio('Sin segmentos todavía.')}${mas('segmento', 'Segmento')}</section>
<section class="bloque lab-pil"><h2>Pilares de contenido</h2>${pilares.map((x) => `<article class="ficha pilar"><h3>${esc(x.datos.nombre)}${x.datos.proporcion !== null ? ` <span class="etiqueta">${x.datos.proporcion}%</span>` : ''}</h3><p>${x.datos.objetivo ? esc(OBJETIVOS[x.datos.objetivo][0]) : 'Sin objetivo'}</p>${abrir(x)}</article>`).join('') || vacio('Sin pilares todavía.')}
${suma && suma !== 100 ? `<p class="aviso">Las proporciones suman ${suma}%; deberían sumar 100%.</p>` : ''}${mas('pilar', 'Pilar')}</section>
<section class="bloque lab-ideas"><h2>Ideas sueltas</h2>
<form method="post" action="${R}/ideas/${cliente.id}/rapida"><input type="hidden" name="volver" value="lab"><label class="campo"><span>Anota una idea</span><textarea name="titulo" rows="2" maxlength="160" required></textarea></label><button class="boton" type="submit">Guardar idea</button></form>
<ul class="simple">${sueltas.slice(-8).reverse().map((i) => `<li><a href="${R}/ideas/${cliente.id}/${i.id}">${esc(i.datos.titulo)}</a></li>`).join('')}</ul>
<a href="${R}/ideas/${cliente.id}">Ver todas las ideas</a></section>
<section class="bloque lab-ref"><h2>Marcas de referencia</h2><div class="tira">${referencias.map((x) => `<article class="ficha">${img(x.datos.foto, 'foto-ref')}<h3>${esc(x.datos.nombre)}</h3><p>${texto(corto(x.datos.tomar, 90))}</p>${abrir(x)}</article>`).join('') || vacio('Sin referencias todavía.')}</div>${mas('referencia', 'Referencia')}</section>
<section class="bloque lab-est"><h2>Estrategia</h2>${estrategia?.datos.resumen ? `<p>${texto(estrategia.datos.resumen)}</p>` : vacio('Sin estrategia escrita.')}${unico(estrategia, 'estrategia')}</section>
<section class="bloque lab-mar"><h2>La marca</h2>${marca ? `<p>${texto(corto(marca.datos.que, 260))}</p>${marca.datos.voz ? `<p><strong>Cómo habla:</strong> ${texto(corto(marca.datos.voz, 160))}</p>` : ''}` : vacio('Sin información de la marca.')}${unico(marca, 'marca')}</section>
</div>`,
  });
}

// ---------- Formulario genérico ----------

function control(c, d, listas) {
  const v = d[c.clave] ?? '';
  const ayuda = c.ayuda ? `<small>${esc(c.ayuda)}</small>` : '';
  const req = c.requerido ? ' required' : '';
  const caja = (dentro) => `<label class="campo"><span>${esc(c.etiqueta)}</span>${ayuda}${dentro}</label>`;
  const select = (ops) => caja(`<select name="${c.clave}">${ops.map(([k, e]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(e)}</option>`).join('')}</select>`);
  if (c.tipo === 'parrafo') return caja(`<textarea name="${c.clave}" rows="3" maxlength="${c.max}"${req}>${esc(v)}</textarea>`);
  if (c.tipo === 'numero') return caja(`<input type="number" name="${c.clave}" min="${c.min}" max="${c.max}" value="${esc(v)}">`);
  if (c.tipo === 'opciones') return select([['', '—'], ...c.opciones.map((o) => [o, o])]);
  if (c.tipo === 'objetivo') return select([['', c.hereda ? 'El de su pilar' : '—'], ...Object.entries(OBJETIVOS).map(([k, [n, m]]) => [k, `${n} (se mide con ${m})`])]);
  if (c.tipo === 'ref') {
    const ops = listas[c.de] || [];
    const perdida = v && !ops.some(([k]) => k === v) ? [[v, 'Ya no existe']] : [];
    return select([['', '—'], ...ops, ...perdida]);
  }
  if (c.tipo === 'foto') {
    const actual = FOTO.test(v) ? v : '';
    return `<div class="campo celda-imagen" data-imagen><span>${esc(c.etiqueta)}</span><input type="hidden" name="foto" value="${esc(actual)}"><input type="hidden" name="foto.imagenNueva" value="">
<img class="vista-previa" alt=""${actual ? ` src="${R}/imagenes/${esc(actual)}"` : ' hidden'}><label class="boton terciario">Elegir foto<input type="file" accept="image/jpeg,image/png,image/webp" hidden></label><button type="button" class="boton terciario" data-quitar-imagen${actual ? '' : ' hidden'}>Quitar</button></div>`;
  }
  return caja(`<input type="${c.tipo === 'enlace' ? 'url' : 'text'}" name="${c.clave}" maxlength="${c.max}" value="${esc(v)}"${req}>`);
}

function lectura(c, d, listas) {
  const v = d[c.clave];
  if (v === '' || v === null || v === undefined) return '';
  let html = texto(v);
  if (c.tipo === 'foto') html = img(v, 'foto-ref');
  if (c.tipo === 'objetivo') html = esc(OBJETIVOS[v]?.[0] || '');
  if (c.tipo === 'ref') html = esc((listas[c.de] || []).find(([k]) => k === v)?.[1] || 'Ya no existe');
  if (c.tipo === 'enlace') html = httpValido(v) ? `<a href="${esc(v)}" target="_blank" rel="noopener noreferrer">${esc(v)}</a>` : '';
  return `<div class="campo"><span>${esc(c.etiqueta)}</span><div>${html}</div></div>`;
}

// `choque` = versión actual de otra persona cuando alguien guardó antes.
function editor({ cliente, tipo, doc, datos, version, listas, puede, choque, mensaje, error, extra = '' }) {
  const def = TIPOS[tipo];
  const esIdea = tipo === 'idea';
  const base = esIdea ? `${R}/ideas/${cliente.id}/${doc?.id || 'nueva'}` : `${R}/lab/${cliente.id}/${tipo}/${doc?.id || 'nuevo'}`;
  const d = datos || doc?.datos || {};
  const titulo = d.nombre || d.titulo || (doc || def.unico ? def.nombre : `Crear ${def.nombre.toLowerCase()}`);
  const avisoChoque = choque
    ? `<div class="aviso" role="alert"><strong>${esc(choque.autor)} guardó cambios mientras editabas.</strong> No se perdió nada: abajo está lo que tú escribiste y aquí lo que se guardó. Combínalos y vuelve a guardar; lo que dejes abajo será lo que quede.
<details open><summary>Versión guardada por ${esc(choque.autor)}</summary>${def.campos.map((c) => lectura(c, choque.datos, listas)).join('') || '<p>(vacía)</p>'}</details></div>`
    : '';
  const cuerpo = puede
    ? `<form method="post" action="${base}" class="bloque" id="formulario"><input type="hidden" name="version" value="${esc(version ?? doc?.version ?? 0)}">
${def.campos.map((c) => control(c, d, listas)).join('')}
<button class="boton" type="submit">Guardar</button></form>
${doc ? `<form method="post" action="${base}/borrar" class="zona-peligro" data-confirmar="¿Quitar esto? Queda en el historial."><input type="hidden" name="version" value="${doc.version}"><button class="boton peligro" type="submit">Quitar</button></form>` : ''}`
    : `<section class="bloque">${def.campos.map((c) => lectura(c, d, listas)).join('') || '<p class="nota">Sin información.</p>'}</section>`;
  return marco({
    titulo, cliente, activo: esIdea ? 'ideas' : 'lab', mensaje, error,
    cuerpo: `<h1>${esc(titulo)}</h1>${avisoChoque}${doc ? `<p class="nota">Último cambio: ${esc(doc.autor)}, ${esc(fechaLarga(diaMexico(doc.actualizado)))}.</p>` : ''}${extra}${cuerpo}`,
  });
}

// ---------- Ideas ----------

function botonesEstado({ cliente, idea, u }) {
  const actual = idea.datos.estado;
  if (!u.estratega && SOLO_ESTRATEGA.includes(actual)) return '';
  const ops = Object.keys(ESTADOS).filter((e) => e !== actual && (u.estratega || !SOLO_ESTRATEGA.includes(e)));
  const verbo = { suelta: 'Regresar a suelta', desarrollada: 'Marcar desarrollada', aprobada: 'Aprobar', descartada: 'Descartar' };
  return `<form method="post" action="${R}/ideas/${cliente.id}/${idea.id}/estado" class="estados"><input type="hidden" name="version" value="${idea.version}">${ops.map((e) => `<button class="boton secundario" type="submit" name="estado" value="${e}">${verbo[e]}</button>`).join('')}</form>`;
}

function ideas({ cliente, lista, total, pilares, segmentos, filtro, mensaje, error }) {
  const nombre = (l, id) => l.find((x) => x.id === id)?.datos.nombre || '';
  const tarjeta = (i) => {
    const obj = objetivoDe(i.datos, pilares);
    const marcas = [nombre(pilares, i.datos.pilar), i.datos.formato, obj && OBJETIVOS[obj][0]].filter(Boolean);
    return `<li><a class="idea" href="${R}/ideas/${cliente.id}/${i.id}">${FOTO.test(i.datos.foto || '') ? img(i.datos.foto, 'foto-idea') : ''}<strong>${esc(i.datos.titulo)}</strong><span>${marcas.map((x) => `<em class="etiqueta">${esc(x)}</em>`).join(' ')}</span><small>${esc(nombre(segmentos, i.datos.segmento))}</small></a></li>`;
  };
  const columnas = Object.entries(ESTADOS).map(([e, n]) => {
    const suyas = lista.filter((i) => i.datos.estado === e);
    return `<section class="columna"><h2>${n} <span class="etiqueta">${suyas.length}</span></h2><ul>${suyas.reverse().map(tarjeta).join('')}</ul></section>`;
  }).join('');
  const sel = (clave, et, l) => `<label class="campo"><span>${et}</span><select name="${clave}"><option value="">Todos</option>${l.map((x) => `<option value="${x.id}"${filtro[clave] === x.id ? ' selected' : ''}>${esc(x.datos.nombre)}</option>`).join('')}</select></label>`;
  return marco({
    titulo: `Ideas de ${cliente.nombre}`, cliente, activo: 'ideas', mensaje, error,
    cuerpo: `<div class="titular"><h1>Ideas</h1><a class="boton" href="${R}/ideas/${cliente.id}/nueva">Crear idea</a></div>
<form method="post" action="${R}/ideas/${cliente.id}/rapida" class="bloque en-linea"><label class="campo"><span>Anotar rápido</span><input type="text" name="titulo" maxlength="160" required></label><button class="boton secundario" type="submit">Guardar</button></form>
<form method="get" class="filtros">${sel('pilar', 'Pilar', pilares)}${sel('segmento', 'Segmento', segmentos)}<button class="boton secundario" type="submit">Filtrar</button>${filtro.pilar || filtro.segmento ? `<a href="${R}/ideas/${cliente.id}">Quitar filtros</a> <span class="nota">${lista.length} de ${total}</span>` : ''}</form>
<div class="tablero">${columnas}</div>`,
  });
}

// ---------- Equipo ----------

function equipoVista({ miembros, clientes, historial, yo, mensaje, error }) {
  const formulario = (m) => `<form method="post" action="${R}/equipo/guardar" class="bloque">
<div class="rejilla"><label class="campo"><span>Nombre</span><input type="text" name="nombre" maxlength="80" value="${esc(m.nombre)}"></label>
<label class="campo"><span>Correo con el que entra a Postiz</span><input type="email" name="email" maxlength="200" value="${esc(m.email)}" required${m.email ? ' readonly' : ''}></label>
<label class="campo"><span>Rol</span>${m.fijo ? '<input type="hidden" name="rol" value="admin"><p class="calculado">Administrador principal</p>' : `<select name="rol">${Object.entries(ROLES).map(([k, n]) => `<option value="${k}"${m.rol === k ? ' selected' : ''}>${n}</option>`).join('')}</select>`}</label></div>
<fieldset class="campo"><legend>Clientes que puede ver (el administrador ve todos)</legend><div class="opciones">${clientes.map((c) => `<label class="opcion"><input type="checkbox" name="clientes" value="${c.id}"${m.clientes?.includes(c.id) ? ' checked' : ''}> ${esc(c.nombre)}</label>`).join('') || '<p class="nota">Todavía no hay clientes.</p>'}</div></fieldset>
${m.email ? `<p class="nota">${m.postiz_id ? 'Ya entró al menos una vez.' : 'Todavía no ha entrado.'}</p>` : ''}
<button class="boton" type="submit">${m.email ? 'Guardar' : 'Agregar persona'}</button></form>
${m.email && !m.fijo && m.email !== yo ? `<form method="post" action="${R}/equipo/quitar" data-confirmar="¿Quitar el acceso de ${esc(m.email)}?"><input type="hidden" name="email" value="${esc(m.email)}"><button class="boton terciario" type="submit">Quitar acceso</button></form>` : ''}`;
  return marco({
    titulo: 'Equipo', mensaje, error,
    cuerpo: `<h1>Equipo</h1>
<p class="nota"><strong>Creativo:</strong> ve el Laboratorio y trabaja ideas de sus clientes. <strong>Estratega:</strong> además edita el Laboratorio, aprueba ideas y usa reportes, embudos, enlaces y registros de sus clientes. <strong>Administrador:</strong> todo. Agrega a cada persona cuando ya tenga su cuenta en Postiz.</p>
<h2>Agregar persona</h2>${formulario({ rol: 'creativo' })}
<h2>Personas</h2>${miembros.map((m) => `<details class="bloque"><summary>${esc(m.nombre || m.email)} · ${ROLES[m.rol]}</summary>${formulario(m)}</details>`).join('')}
<h2>Historial</h2><div class="tabla-campo"><table><thead><tr><th>Fecha</th><th>Quién</th><th>Qué</th><th>Cliente</th></tr></thead><tbody>${historial.map((h) => `<tr><td>${esc(new Date(h.fecha).toLocaleString('es-MX', { timeZone: 'America/Mexico_City', dateStyle: 'short', timeStyle: 'short' }))}</td><td>${esc(h.autor)}</td><td>${esc(h.accion)} ${esc((TIPOS[h.tipo]?.nombre || h.tipo).toLowerCase())}${h.resumen ? `: ${esc(h.resumen)}` : ''}</td><td>${esc(h.cliente || '')}</td></tr>`).join('') || '<tr><td colspan="4">Sin movimientos todavía.</td></tr>'}</tbody></table></div>`,
  });
}

module.exports = { sinAcceso, marcas, laboratorio, editor, ideas, botonesEstado, equipoVista };
