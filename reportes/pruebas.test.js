// Pruebas: node --test reportes/pruebas.test.js
// Usan un Postiz simulado, así que no necesitan redes conectadas.

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const calc = require('./calculos');

test('numero entiende cómo se escribe en México', () => {
  assert.equal(calc.numero('12,500'), 12500);
  assert.equal(calc.numero('4.5%'), 4.5);
  assert.equal(calc.numero('$1,200.50 MXN'), 1200.5);
  assert.equal(calc.numero(''), null);
  assert.equal(calc.numero('2 horas'), null);
});

test('variación y formato', () => {
  assert.equal(calc.variacion(118, 100), 18);
  assert.equal(calc.variacion(5, 0), null);
  assert.equal(calc.mostrarVariacion(-12.34), '−12.3%');
  assert.equal(calc.mostrar('12500', 'numero'), '12,500');
  assert.equal(calc.mostrar('4.25', 'porcentaje'), '4.3%');
  assert.equal(calc.mostrar('2 horas', 'numero'), '2 horas');
});

test('engagement con la fórmula de Prisma CN', () => {
  assert.equal(calc.tasaEngagement({ likes: 80, comentarios: 10, guardados: 6, compartidos: 4, alcance: 2000 }), 5);
  assert.equal(calc.tasaEngagement({ likes: 80, alcance: '' }), null);
});

test('completarCalculados llena el engagement sin pisar lo escrito', () => {
  const d = calc.completarCalculados({
    embudo: {
      visibilidad: { alcance: { actual: '2000', anterior: '1000' } },
      interaccion: {
        engagement: { actual: '', anterior: '9' },
        likes: { actual: '100', anterior: '50' },
      },
    },
  });
  assert.equal(d.embudo.interaccion.engagement.actual, '5');
  assert.equal(d.embudo.interaccion.engagement.anterior, '9');
});

test('periodo anterior de la misma duración', () => {
  assert.deepEqual(calc.periodoAnterior('2026-10-01', '2026-10-31'), { inicio: '2026-08-31', fin: '2026-09-30', dias: 31 });
  assert.equal(calc.periodoAnterior('2026-10-31', '2026-10-01'), null);
});

test('pauta: costo por resultado y totales', () => {
  const r = calc.resumenPauta([
    { campana: 'A', inversion: '1,000', resultados: '50' },
    { campana: 'B', inversion: '500', resultados: '0' },
  ]);
  assert.equal(r.filas[0].costo, 20);
  assert.equal(r.filas[1].costo, null);
  assert.equal(r.total.inversion, 1500);
  assert.equal(r.total.costo, 30);
});

// ---------- Postiz simulado ----------

function publicacion(id, dia, cuenta, red, etiqueta) {
  return {
    i: id,
    c: `<p>Publicación ${id} con un texto de ejemplo para el reporte</p>`,
    d: `2026-10-${dia}T15:00:00.000Z`,
    u: `https://instagram.com/p/${id}`,
    s: 'PUBLISHED',
    n: { i: cuenta, pi: red, n: 'Cuenta' },
    tg: etiqueta ? [{ t: { n: etiqueta } }] : [],
  };
}

const POSTS = [
  publicacion('a1', '03', 'ig1', 'instagram', 'Educativo'),
  publicacion('a2', '08', 'ig1', 'instagram', 'Testimonios'),
  publicacion('a3', '12', 'fb1', 'facebook', 'Educativo'),
  publicacion('a4', '20', 'ig1', 'instagram', 'Promocional'),
  publicacion('a5', '25', 'otra', 'instagram', ''), // cuenta no elegida
  { ...publicacion('a6', '28', 'ig1', 'instagram', ''), s: 'ERROR' }, // no publicada
];
const METRICAS = {
  a1: { Reach: 1000, Views: 1500, Likes: 50, Comments: 5, Saves: 10, Shares: 5 },
  a2: { Reach: 3000, Views: 4000, Likes: 200, Comments: 20, Saves: 30, Shares: 10 },
  a3: { Reach: 500, Views: 600, Likes: 10, Comments: 1, Saves: 0, Shares: 1 },
  a4: { Reach: 2000, Views: 2500, Likes: 40, Comments: 4, Saves: 2, Shares: 2 },
};
const MEDIOS = { a1: [{ path: 'x.mp4' }], a2: [{ path: '1.jpg' }, { path: '2.jpg' }], a3: [{ path: '1.jpg' }], a4: [{ path: '1.jpg' }] };

function simulador() {
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const json = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (!/auth=ok/.test(req.headers.cookie || '')) return json({ msg: 'no' }, 401);
    if (url.pathname === '/api/user/self') return json({ email: 'equipo@prisma.test' });
    if (url.pathname === '/api/integrations/list') return json({ integrations: [{ id: 'ig1', name: 'Cliente IG', identifier: 'instagram' }, { id: 'fb1', name: 'Cliente FB', identifier: 'facebook' }] });
    if (url.pathname === '/api/posts') {
      const desde = url.searchParams.get('startDate');
      const hasta = url.searchParams.get('endDate');
      return json({ p: POSTS.filter((p) => p.d >= desde && p.d <= hasta) });
    }
    let m = /^\/api\/posts\/(\w+)$/.exec(url.pathname);
    if (m) return json({ posts: [{ id: m[1], image: MEDIOS[m[1]] || [] }] });
    m = /^\/api\/analytics\/post\/(\w+)$/.exec(url.pathname);
    if (m) return json(Object.entries(METRICAS[m[1]] || {}).map(([label, total]) => ({ label, data: [{ total, date: '2026-10-31' }] })));
    m = /^\/api\/analytics\/(\w+)$/.exec(url.pathname);
    if (m) return json([{ label: 'Follower Count', data: [{ total: 7, date: '2026-10-05' }, { total: 3, date: '2026-10-20' }, { total: 9, date: '2026-09-10' }] }]);
    json({}, 404);
  });
}

test('traerDatos arma el reporte con datos de Postiz', async (t) => {
  const srv = simulador();
  await new Promise((ok) => srv.listen(0, ok));
  t.after(() => srv.close());
  process.env.POSTIZ_INTERNO = `http://127.0.0.1:${srv.address().port}/api`;
  delete require.cache[require.resolve('./postiz')];
  const postiz = require('./postiz');

  assert.equal(await postiz.sesion('otra=1'), null);
  assert.equal((await postiz.sesion('auth=ok')).email, 'equipo@prisma.test');

  const r = await postiz.traerDatos('auth=ok', { inicio: '2026-10-01', fin: '2026-10-31', cuentas: ['ig1', 'fb1'] });
  const v = r.datos.embudo.visibilidad;
  const i = r.datos.embudo.interaccion;
  assert.equal(v.alcance.actual, '6500');
  assert.equal(v.impresiones.actual, '8600');
  assert.equal(v.nuevos.actual, '20'); // 10 por cuenta × 2 cuentas
  assert.equal(v.nuevos.anterior, '18');
  assert.equal(i.likes.actual, '300');
  // (300 + 30 + 42 + 18) / 6500 × 100 = 6.0
  assert.equal(i.engagement.actual, '6');
  assert.equal(v.alcance.anterior, ''); // no hubo publicaciones en septiembre

  const c = r.datos.contenido;
  assert.equal(c.mejores[0].enlace, 'https://instagram.com/p/a2');
  assert.equal(c.mejores[0].formato, 'Carrusel');
  assert.equal(c.mejores.length, 3);
  assert.equal(c.peores.length, 1); // con 4 publicaciones solo queda 1 sin repetir
  assert.equal(c.peores[0].enlace, 'https://instagram.com/p/a3');
  assert.equal(c.formatos.video.publicaciones, '1');
  assert.equal(c.formatos.imagen.publicaciones, '2');
  assert.equal(c.pilares[0].pilar, 'Educativo');
  assert.equal(c.pilares[0].publicaciones, '2');
  assert.equal(r.datos.porRed.filas.length, 2);
  assert.deepEqual(r.avisos, []);
});

test('el formulario se vuelve objeto y la importación no borra lo escrito a mano', () => {
  const { armar, mezclar } = require('./datos');
  const obj = armar([
    ['meta.cliente', 'Café Norte'],
    ['meta.cuentas', 'ig1'],
    ['meta.cuentas', 'fb1'],
    ['datos.contenido.mejores.0.enlace', 'https://instagram.com/p/a2'],
    ['datos.contenido.mejores.0.porque', 'Gancho claro en el primer segundo'],
    ['datos.contenido.mejores.1.porque', ''],
    ['datos.embudo.visibilidad.visitas.actual', '320'],
    ['otra.cosa', 'x'],
    ['datos.__proto__.x', 'x'],
  ]);
  assert.deepEqual(obj.meta.cuentas, ['ig1', 'fb1']);
  assert.equal(obj.datos.contenido.mejores.length, 1);
  assert.equal(obj.otra, undefined);
  assert.equal({}.x, undefined);

  const m = mezclar(obj.datos, {
    contenido: { mejores: [{ enlace: 'https://instagram.com/p/a2', alcance: '3000' }] },
    embudo: { visibilidad: { alcance: { actual: '6500', anterior: '' } } },
  });
  assert.equal(m.contenido.mejores[0].porque, 'Gancho claro en el primer segundo');
  assert.equal(m.contenido.mejores[0].alcance, '3000');
  assert.equal(m.embudo.visibilidad.visitas.actual, '320');
  assert.equal(m.embudo.visibilidad.alcance.actual, '6500');
});

// ---------- Gráficas ----------

test('las gráficas se dibujan con datos y se omiten sin ellos', () => {
  const g = require('./graficas');
  assert.match(g.barras({ filas: [{ etiqueta: 'A', valor: 10 }, { etiqueta: 'B', valor: 5 }], etiqueta: 'x' }), /<svg/);
  assert.equal(g.barras({ filas: [{ etiqueta: 'A', valor: NaN }], etiqueta: 'x' }), '');
  const emb = g.embudo({ etapas: [{ etiqueta: 'Vieron', valor: 1000 }, { etiqueta: 'Escribieron', valor: 50 }] });
  assert.match(emb, /5% de la etapa anterior/);
  assert.equal(g.lineaDiaria({ puntos: [{ fecha: '2026-10-01', valor: 3 }] }), '');
  // Los textos van escapados: un nombre con < no rompe el SVG.
  assert.match(g.barras({ filas: [{ etiqueta: '<b>', valor: 1 }], etiqueta: 'x' }), /&lt;b&gt;/);
  assert.equal(g.techo === undefined, true); // detalle interno, no exportado
});

test('visuales: tarjetas, ranking e historial', () => {
  const v = require('./visuales');
  const d = { embudo: { visibilidad: { alcance: { actual: '6500', anterior: '5500' } }, interaccion: { likes: { actual: '300', anterior: '210' } } } };
  const t = v.tarjetasResumen(d);
  assert.match(t, /6,500/);
  assert.match(t, /\+18\.2%/);
  const rk = v.ranking({ ranking: [{ fecha: '2026-10-16', texto: 'Hola', enlace: 'javascript:alert(1)', miniatura: '', formato: 'Carrusel', red: 'Instagram', alcance: 10, engagement: 5 }] });
  assert.doesNotMatch(rk, /javascript:/); // solo enlaces http(s)
  const actual = { id: 'b', meta: { cliente: 'Café', inicio: '2026-10-01', fin: '2026-10-31' }, datos: d };
  const previo = { id: 'a', meta: { cliente: 'café ', inicio: '2026-09-01', fin: '2026-09-30' }, datos: { embudo: { visibilidad: { alcance: { actual: '5500' } } } } };
  assert.match(v.historial(actual, [previo, actual]), /Alcance de los últimos periodos/);
  assert.equal(v.historial(actual, [actual]), '');
});

test('traerDatos entrega la serie diaria y el ranking', async (t) => {
  const srv = simulador();
  await new Promise((ok) => srv.listen(0, ok));
  t.after(() => srv.close());
  process.env.POSTIZ_INTERNO = `http://127.0.0.1:${srv.address().port}/api`;
  delete require.cache[require.resolve('./postiz')];
  const r = await require('./postiz').traerDatos('auth=ok', { inicio: '2026-10-01', fin: '2026-10-31', cuentas: ['ig1', 'fb1'] });
  assert.equal(r.series.dias.length, 31);
  assert.equal(r.series.dias.find((x) => x.fecha === '2026-10-05').nuevos, 14); // 7 por cuenta × 2
  assert.equal(r.series.dias.find((x) => x.fecha === '2026-10-08').publicaciones, 1);
  assert.equal(r.series.ranking[0].alcance, 3000);
  assert.equal(r.series.ranking[0].formato, 'Carrusel');
  assert.equal(r.series.ranking.length, 4);
});

test('pauta: CPM, CPC y CTR', () => {
  const r = calc.resumenPauta([{ inversion: '315', impresiones: '53,390', clics: '239', resultados: '31' }]);
  assert.equal(r.total.cpm, 5.9);
  assert.equal(r.total.cpc, 1.32);
  assert.equal(r.total.ctr, 0.45);
});

// ---------- Pauta: CSV y fotos ----------

test('CSV de Meta en español con fila de totales', () => {
  const csv = require('./pauta-csv');
  const texto = '﻿"Nombre de la campaña","Objetivo","Alcance","Impresiones","Importe gastado (MXN)","Clics en el enlace","Resultados"\n' +
    '"Cold brew octubre","Mensajes","38,450","53,390","1,200.00","239","31"\n' +
    '"Pan de muerto","Alcance","14,100","18,200","315.00","61","9"\n' +
    '"","","52,550","71,590","1,515.00","300","40"\n';
  const { filas, avisos } = csv.leer(texto, 'Meta');
  assert.equal(filas.length, 2);
  assert.deepEqual(filas[0], { plataforma: 'Meta', campana: 'Cold brew octubre', objetivo: 'Mensajes', inversion: '1200.00', impresiones: '53390', alcance: '38450', clics: '239', resultados: '31' });
  assert.deepEqual(avisos, []);
});

test('CSV de Google Ads con títulos antes del encabezado y totales', () => {
  const csv = require('./pauta-csv');
  const texto = 'Informe de campañas\n"1 de octubre de 2026 - 31 de octubre de 2026"\nCampaña,Tipo de campaña,Impr.,Clics,Costo,Conversiones\n' +
    'Búsqueda cafetería,Búsqueda,"12,000",480,"2,100.50",22\nTotal: cuenta,,"12,000",480,"2,100.50",22\n';
  const { filas, avisos } = csv.leer(texto, 'Google Ads');
  assert.equal(filas.length, 1);
  assert.equal(filas[0].campana, 'Búsqueda cafetería');
  assert.equal(filas[0].inversion, '2100.50');
  assert.equal(filas[0].impresiones, '12000');
  assert.equal(filas[0].resultados, '22');
  assert.match(avisos.join(' '), /alcance/);
});

test('CSV de TikTok con punto y coma y cifras europeas', () => {
  const csv = require('./pauta-csv');
  const { filas } = csv.leer('Campaign name;Cost;Impressions;Reach;Clicks;Conversions\nReto latte;1.234,56;20.000;15.500;300;12\n', 'TikTok');
  assert.equal(filas[0].inversion, '1234.56');
  assert.equal(filas[0].impresiones, '20000');
});

test('CSV sin columnas reconocibles da un mensaje claro', () => {
  const csv = require('./pauta-csv');
  assert.throws(() => csv.leer('a,b\n1,2\n', 'Meta'), /nombre de campaña/);
  assert.throws(() => csv.leer('Campaign name,Cost\nX,1\n', 'Otra'), /plataforma/);
});

test('importar CSV conserva fotos y no toca otras plataformas', () => {
  const csv = require('./pauta-csv');
  const previas = [
    { plataforma: 'Meta', campana: 'Cold brew octubre', imagen: 'aaaaaaaaaaaaaaaa.jpg', objetivo: 'Mensajes' },
    { plataforma: 'TikTok', campana: 'Reto latte', imagen: 'bbbbbbbbbbbbbbbb.jpg' },
  ];
  const r = csv.combinar(previas, [{ plataforma: 'Meta', campana: 'cold brew OCTUBRE', inversion: '10' }], 'Meta');
  assert.equal(r.length, 2);
  assert.equal(r.find((c) => c.plataforma === 'TikTok').imagen, 'bbbbbbbbbbbbbbbb.jpg');
  assert.equal(r.find((c) => c.plataforma === 'Meta').imagen, 'aaaaaaaaaaaaaaaa.jpg');
});

test('fotos: solo JPG o PNG de verdad y nombres seguros', async (t) => {
  const os = require('node:os');
  const fs = require('node:fs');
  const path = require('node:path');
  const img = require('./imagenes');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prisma-img-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4a80000000049454e44ae426082', 'hex');
  const nombre = await img.guardar(dir, `data:image/png;base64,${png.toString('base64')}`);
  assert.match(nombre, /^[a-f0-9]{16}\.png$/);
  assert.ok(fs.existsSync(path.join(dir, 'imagenes', nombre)));
  // Un HTML disfrazado de imagen se rechaza.
  await assert.rejects(img.guardar(dir, `data:image/png;base64,${Buffer.from('<svg onload=alert(1)>').toString('base64')}`), /no es una imagen/);
  await assert.rejects(img.guardar(dir, 'data:image/svg+xml;base64,PHN2Zz4='), /JPG o PNG/);
  assert.equal(img.valida('../server.js'), false);
  assert.equal(img.valida('aaaaaaaaaaaaaaaa.jpg'), true);
});

test('tarjetas de campaña con foto y comparación de costos', () => {
  const v = require('./visuales');
  const html = v.campanasPauta([
    { plataforma: 'Meta', campana: 'Cold brew', inversion: '1200', resultados: '31', clics: '239', impresiones: '53390', imagen: 'aaaaaaaaaaaaaaaa.jpg' },
    { plataforma: 'TikTok', campana: 'Reto <latte>', inversion: '500', resultados: '10', imagen: '../malo.jpg' },
  ]);
  assert.match(html, /\/reportes\/imagenes\/aaaaaaaaaaaaaaaa\.jpg/);
  assert.doesNotMatch(html, /malo\.jpg/);
  assert.match(html, /Reto &lt;latte&gt;/);
  assert.match(html, /Por plataforma/);
  assert.match(html, /Costo por resultado por campaña/);
});

// ---------- Embudos ----------

test('embudo: cifras por etapa, fuga mayor y etapas a mano', () => {
  const e = require('./embudos');
  const embudo = e.desdePlantilla('servicios', 'Café');
  const [vieron, interactuaron, escribieron, agendaron, clientes] = embudo.etapas;
  assert.equal(agendaron.fuente, 'manual');
  const datos = {
    embudo: {
      visibilidad: { alcance: { actual: '10,000', anterior: '8000' } },
      interaccion: { likes: { actual: '500' }, comentarios: { actual: '100' } },
      conversion: { dm: { actual: '20' }, whatsapp: { actual: '40' }, ventas: { actual: '12', anterior: '9' } },
    },
    embudoEtapas: { [agendaron.id]: { actual: '30', anterior: '25' } },
  };
  const r = e.calcular(embudo, datos);
  assert.deepEqual(r.etapas.map((x) => x.actual), [10000, 600, 60, 30, 12]);
  assert.equal(r.etapas[1].pasa, 6);
  assert.equal(r.etapas[2].pasa, 10);
  assert.equal(r.fuga.desde, vieron.nombre); // 10,000 → 600 es donde menos pasa (6%)
  assert.equal(r.fuga.hasta, interactuaron.nombre);
  assert.equal(r.total, 0.12);
  assert.equal(r.etapas[0].anterior, 8000);
  assert.equal(r.etapas[1].anterior, null); // sin datos del periodo anterior
  assert.equal(escribieron.fuente, 'mensajes');
  assert.equal(clientes.fuente, 'ventas');
});

test('embudo: el diseñador no acepta fuentes inventadas ni etapas vacías', () => {
  const e = require('./embudos');
  const previo = e.desdePlantilla('vacio', 'X');
  const limpio = e.limpiar({
    nombre: 'Mi embudo',
    cliente: ' Café Norte ',
    etapas: [
      { id: 'e1234567', nombre: 'Nos vieron', fuente: 'alcance' },
      { id: '12345678', nombre: 'Agendaron', fuente: 'inventada' },
      { nombre: '   ', fuente: 'ventas' },
      ...Array.from({ length: 12 }, (_, i) => ({ nombre: `Extra ${i}`, fuente: 'manual' })),
    ],
  }, previo);
  assert.equal(limpio.cliente, 'Café Norte');
  assert.equal(limpio.etapas.length, 10);
  assert.equal(limpio.etapas[0].id, 'e1234567');
  assert.match(limpio.etapas[1].id, /^e[a-f0-9]{7}$/); // id solo de dígitos se reemplaza
  assert.equal(limpio.etapas[1].fuente, 'manual');
  assert.equal(limpio.id, previo.id);
});

test('embudo en el reporte: gráfica, tabla e ideas', () => {
  const e = require('./embudos');
  const v = require('./visuales');
  const embudo = e.desdePlantilla('tienda', 'Tienda <x>');
  const carrito = embudo.etapas.find((x) => x.fuente === 'manual');
  const html = v.embudoCliente(embudo, {
    embudo: { visibilidad: { alcance: { actual: '20000' } }, conversion: { clics: { actual: '400' }, ventas: { actual: '8' } } },
    embudoEtapas: { [carrito.id]: { actual: '60' } },
  });
  assert.match(html, /<svg/);
  assert.match(html, /De cada 1,000 personas/); // 0.04% → se cuenta por cada 1,000
  assert.match(html, /Donde más gente se pierde/);
  assert.match(html, /Pasa de la anterior/);
  const vacio = v.embudoCliente(embudo, {});
  assert.match(vacio, /Faltan cifras/);
});

// ---------- Enlaces rastreables ----------

test('enlaces: nombres, destinos y WhatsApp', () => {
  const e = require('./enlaces');
  assert.equal(e.aSlug('Café Norte · Menú de temporada'), 'cafe-norte-menu-de-temporada');
  assert.equal(e.slugValido('cafe-menu'), true);
  assert.equal(e.slugValido('Cafe'), false);
  assert.equal(e.slugValido('../etc'), false);
  assert.equal(e.destinoValido('https://alexisconsultor.com/menu'), true);
  assert.equal(e.destinoValido('javascript:alert(1)'), false);
  assert.equal(e.destinoValido('data:text/html,hola'), false);
  assert.equal(e.whatsapp('33 2846 7395', 'Hola, quiero informes'), 'https://wa.me/523328467395?text=Hola%2C%20quiero%20informes');
  assert.equal(e.whatsapp('+1 555 123 4567', ''), 'https://wa.me/15551234567');
  assert.equal(e.whatsapp('123', 'x'), null);
});

test('enlaces: cuenta clics de personas, no de robots ni vistas previas', async (t) => {
  const os = require('node:os');
  const fs = require('node:fs');
  const path = require('node:path');
  const e = require('./enlaces');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prisma-enl-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  await e.guardar(dir, { slug: 'cafe-menu', cliente: 'Café', nombre: 'Menú', tipo: 'web', destino: 'https://ejemplo.com/menu', clics: {}, unicos: {} });
  const req = (ua, ip = '1.1.1.1', extra = {}) => ({ method: 'GET', headers: { 'user-agent': ua, 'x-real-ip': ip, ...extra }, socket: {} });
  const chrome = 'Mozilla/5.0 (iPhone) AppleWebKit Safari';
  assert.equal(await e.registrarClic(dir, 'cafe-menu', req(chrome)), 'https://ejemplo.com/menu');
  await e.registrarClic(dir, 'cafe-menu', req(chrome)); // misma persona
  await e.registrarClic(dir, 'cafe-menu', req(chrome, '2.2.2.2')); // otra persona
  await e.registrarClic(dir, 'cafe-menu', req('facebookexternalhit/1.1')); // vista previa de Facebook
  await e.registrarClic(dir, 'cafe-menu', req(chrome, '3.3.3.3', { purpose: 'prefetch' }));
  await Promise.all([1, 2, 3].map(() => e.registrarClic(dir, 'cafe-menu', req(chrome, '4.4.4.4')))); // al mismo tiempo
  const enlace = await e.leer(dir, 'cafe-menu');
  const hoy = e.diaMexico();
  assert.equal(enlace.clics[hoy], 6);
  assert.equal(enlace.unicos[hoy], 3);
  assert.equal(e.clicsEntre(enlace, hoy, hoy), 6);
  assert.equal(await e.registrarClic(dir, 'no-existe', req(chrome)), null);
  await e.guardar(dir, { ...enlace, pausado: true });
  assert.equal(await e.registrarClic(dir, 'cafe-menu', req(chrome)), null);
});

// ---------- Registro del cliente ----------

test('registro del cliente: valida lo que envía y reparte por periodo', () => {
  const c = require('./clientes');
  const campos = c.campos({ etapas: [{ id: 'eabc1234', nombre: 'Reservaron mesa', fuente: 'manual' }, { id: 'e0000000', nombre: 'Nos vieron', fuente: 'alcance' }] });
  assert.deepEqual(campos.map((x) => x.id), ['ventas', 'eabc1234']);
  assert.throws(() => c.limpiarRegistro({ desde: '2026-10-10', hasta: '2026-10-01', ventas: '3' }, campos), /antes/);
  assert.throws(() => c.limpiarRegistro({ desde: '2026-10-01', hasta: '2026-10-07', ventas: '-2' }, campos), /número entero/);
  assert.throws(() => c.limpiarRegistro({ desde: '2026-10-01', hasta: '2026-10-07' }, campos), /al menos un número/);
  assert.throws(() => c.limpiarRegistro({ desde: '2026-01-01', hasta: '2026-06-30', ventas: '1' }, campos), /2 meses/);
  const r1 = c.limpiarRegistro({ desde: '2026-10-01', hasta: '2026-10-07', ventas: '7', eabc1234: '10', otro: '99', nota: 'Buena semana' }, campos);
  assert.deepEqual(r1.valores, { ventas: 7, eabc1234: 10 }); // ignora campos que no existen
  // Semana que cruza el fin de mes: 2 de 7 días caen en octubre.
  const r2 = c.limpiarRegistro({ desde: '2026-10-30', hasta: '2026-11-05', ventas: '14' }, campos);
  let cliente = c.agregarRegistro(c.nuevo('Café'), r1);
  cliente = c.agregarRegistro(cliente, r2);
  const oct = c.sumaEntre(cliente, '2026-10-01', '2026-10-31');
  assert.deepEqual(oct.total, { ventas: 11, eabc1234: 10 }); // 7 + 14 × 2/7
  assert.equal(oct.registros, 2);
  assert.match(cliente.llave, /^[a-f0-9]{32}$/);
  assert.notEqual(c.nuevaLlave(cliente).llave, cliente.llave);
});

test('Traer datos del cliente: clics de enlaces y registro al reporte', async (t) => {
  const os = require('node:os');
  const fs = require('node:fs');
  const path = require('node:path');
  const e = require('./enlaces');
  const c = require('./clientes');
  const { datosDelCliente } = require('./rutas-extra');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prisma-cli-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  await e.guardar(dir, { slug: 'cafe-menu', cliente: 'Café Norte', nombre: 'Menú', tipo: 'web', destino: 'https://x.com', clics: { '2026-10-05': 40, '2026-09-20': 25 }, unicos: { '2026-10-05': 30 } });
  await e.guardar(dir, { slug: 'cafe-wa', cliente: 'café norte ', nombre: 'WhatsApp bio', tipo: 'whatsapp', destino: 'https://wa.me/52331', clics: { '2026-10-10': 12 }, unicos: {} });
  await e.guardar(dir, { slug: 'otro', cliente: 'Otro', nombre: 'X', tipo: 'web', destino: 'https://y.com', clics: { '2026-10-05': 999 } });
  const reg = c.agregarRegistro(c.nuevo('Café Norte'), { id: 'a1', desde: '2026-10-01', hasta: '2026-10-31', valores: { ventas: 18, eabc1234: 30 } });
  await c.guardar(dir, reg);
  const r = await datosDelCliente(dir, 'Café Norte', '2026-10-01', '2026-10-31', { inicio: '2026-08-31', fin: '2026-09-30' });
  assert.deepEqual(r.datos.embudo.conversion.clics, { actual: '40', anterior: '25' });
  assert.deepEqual(r.datos.embudo.conversion.abrieronWhatsapp, { actual: '12', anterior: '0' });
  assert.deepEqual(r.datos.embudo.conversion.ventas, { actual: '18', anterior: '' });
  assert.deepEqual(r.datos.embudoEtapas, { eabc1234: { actual: '30', anterior: '' } });
  assert.equal(r.resumenEnlaces.length, 2);
  assert.equal(r.hayAlgo, true);
  const nada = await datosDelCliente(dir, 'Nadie', '2026-10-01', '2026-10-31', { inicio: '2026-08-31', fin: '2026-09-30' });
  assert.equal(nada.hayAlgo, false);
});

// ---------- Equipo, permisos, Laboratorio e Ideas (con el servidor de verdad) ----------

const fsE = require('node:fs');
const osE = require('node:os');
const pathE = require('node:path');
const { spawn } = require('node:child_process');

test('equipo: amarre de cuenta, roles y versiones', () => {
  const bd = require('./equipo').abrir(':memory:', 'Jefe@x.mx');
  assert.equal(bd.identificar({ id: '9', email: 'otro@x.mx' }), null);
  assert.equal(bd.identificar({ id: '1', email: 'jefe@x.mx' }).esAdmin, true);
  assert.equal(bd.identificar({ id: '2', email: 'jefe@x.mx' }), null, 'otra cuenta con el mismo correo no hereda');
  assert.throws(() => bd.quitarMiembro('jefe@x.mx'));
  assert.throws(() => bd.guardarMiembro({ email: 'a@x.mx', rol: 'constructor' }));
  const c = bd.asegurarCliente('Café');
  assert.equal(bd.asegurarCliente('  CAFÉ ').id, c.id);
  const d = bd.crear('pilar', c.id, { nombre: 'A' }, 'a');
  assert.equal(bd.cambiar(d.id, 1, { nombre: 'B' }, 'a').version, 2);
  assert.equal(bd.cambiar(d.id, 1, { nombre: 'C' }, 'b'), null);
  assert.equal(bd.borrar(d.id, 1, 'b'), false);
  bd.crear('marca', c.id, {}, 'a');
  assert.throws(() => bd.crear('marca', c.id, {}, 'a'), /UNIQUE/);
  bd.cerrar();
});

test('contenido: limpia referencias, enlaces y rangos', () => {
  const { limpiar } = require('./contenido');
  assert.equal(limpiar('idea', { titulo: 'x', pilar: 'ajeno' }, { pilar: ['mio'] }).pilar, '');
  assert.equal(limpiar('idea', { titulo: 'x', objetivo: 'constructor' }).objetivo, '');
  assert.throws(() => limpiar('idea', { titulo: 'x', enlace: 'javascript:alert(1)' }));
  assert.throws(() => limpiar('pilar', { nombre: 'x', proporcion: '101' }));
  assert.throws(() => limpiar('idea', { titulo: ' ' }));
});

test('servidor: permisos por cliente y aviso de choques', async (t) => {
  const USU = { jefe: 1, estra: 2, crea: 3, extra: 4 };
  const falso = http.createServer((req, res) => {
    const q = /auth=(\w+)/.exec(req.headers.cookie || '')?.[1];
    res.setHeader('content-type', 'application/json');
    if (req.url.endsWith('/user/self') && USU[q]) return res.end(JSON.stringify({ id: String(USU[q]), email: `${q}@x.mx`, role: 'SUPERADMIN' }));
    if (req.url.includes('/integrations/list')) return res.end('{"integrations":[]}');
    res.statusCode = 401;
    res.end('{}');
  });
  await new Promise((ok) => falso.listen(0, '127.0.0.1', ok));
  const dir = fsE.mkdtempSync(pathE.join(osE.tmpdir(), 'equipo-'));
  const puerto = 20000 + Math.floor(Math.random() * 20000);
  const hijo = spawn(process.execPath, [pathE.join(__dirname, 'server.js')], {
    env: { ...process.env, PORT: String(puerto), DATOS_REPORTES: dir, REPORTES_ADMIN: 'jefe@x.mx', POSTIZ_INTERNO: `http://127.0.0.1:${falso.address().port}` },
  });
  t.after(async () => {
    const fin = new Promise((ok) => hijo.once('exit', ok));
    hijo.kill('SIGKILL');
    await fin;
    falso.closeAllConnections();
    falso.close();
    fsE.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });
  await new Promise((ok, mal) => {
    hijo.stdout.on('data', (d) => String(d).includes('puerto') && ok());
    hijo.stderr.on('data', (d) => console.error(String(d)));
    hijo.once('exit', () => mal(new Error('el servidor no arrancó')));
  });
  const B = `http://127.0.0.1:${puerto}`;
  const ir = async (quien, ruta, cuerpo, origen = B) => {
    const r = await fetch(`${B}/reportes${ruta}`, {
      method: cuerpo ? 'POST' : 'GET', redirect: 'manual', headers: { cookie: `auth=${quien}`, ...(cuerpo ? { origin: origen } : {}) },
      body: cuerpo ? new URLSearchParams(cuerpo) : undefined,
    });
    return { s: r.status, l: decodeURIComponent(r.headers.get('location') || ''), t: await r.text() };
  };
  const idDe = (r) => /([a-f0-9]{16})/.exec(r.l)[1];
  const version = (h) => /name="version" value="([^"]*)"/.exec(h)[1];

  assert.match((await ir('nadie', '/')).l, /auth\/login/);
  assert.equal((await ir('extra', '/')).s, 403, 'SUPERADMIN de Postiz sin acceso dado no entra');
  assert.equal((await ir('jefe', '/marcas/nuevo', { nombre: 'X' }, 'https://malo.mx')).s, 403);

  const A = idDe(await ir('jefe', '/marcas/nuevo', { nombre: 'Café A' }));
  const C = idDe(await ir('jefe', '/marcas/nuevo', { nombre: 'Barbería B' }));
  await ir('jefe', '/equipo/guardar', { email: 'estra@x.mx', rol: 'estratega', clientes: A });
  await ir('jefe', '/equipo/guardar', { email: 'crea@x.mx', rol: 'creativo', clientes: A });

  // Cliente ajeno: nada, en ningún espacio.
  for (const q of ['estra', 'crea']) {
    for (const ruta of [`/lab/${C}`, `/ideas/${C}`, '/equipo']) assert.equal((await ir(q, ruta)).s, 404, `${q} ${ruta}`);
    assert.equal((await ir(q, `/ideas/${C}/rapida`, { titulo: 'x' })).s, 404);
    assert.equal((await ir(q, '/equipo/guardar', { email: `${q}@x.mx`, rol: 'admin' })).s, 404);
    assert.equal((await ir(q, '/marcas/nuevo', { nombre: 'Z' })).s, 404);
    assert.doesNotMatch((await ir(q, '/marcas/')).t, /Barbería/);
  }

  // Creativo: ideas sí; laboratorio solo lectura; reportes no.
  assert.match((await ir('crea', '/')).l, /marcas/);
  for (const ruta of ['/embudos/', '/enlaces/', '/clientes/']) assert.equal((await ir('crea', ruta)).s, 404);
  assert.equal((await ir('crea', '/nuevo', { a: 1 })).s, 404);
  assert.equal((await ir('crea', `/lab/${A}/pilar/nuevo`, { nombre: 'P' })).s, 404);
  const idea = /ideas\/[a-f0-9]{16}\/([a-f0-9]{16})/.exec((await ir('crea', `/ideas/${A}/nueva`, { titulo: '<b>Hola</b>' })).l)[1];
  const pag = (await ir('crea', `/ideas/${A}/${idea}`)).t;
  assert.ok(!pag.includes('<b>Hola</b>'));
  assert.equal((await ir('crea', `/ideas/${A}/${idea}/estado`, { estado: 'aprobada', version: 1 })).s, 404);
  assert.equal((await ir('jefe', `/ideas/${C}/${idea}`)).s, 404, 'la idea de un cliente no se abre desde otro');

  // Choque: quien guarda tarde no pisa y conserva lo suyo.
  assert.equal((await ir('estra', `/ideas/${A}/${idea}`, { titulo: 'De estra', version: 1 })).s, 303);
  const ch = await ir('crea', `/ideas/${A}/${idea}`, { titulo: 'De crea', version: 1 });
  assert.equal(ch.s, 409);
  assert.match(ch.t, /De estra/);
  assert.match(ch.t, /value="De crea"/);
  assert.match((await ir('estra', `/ideas/${A}/${idea}/estado`, { estado: 'aprobada', version: 2 })).l, /aprobada/);
  assert.equal((await ir('crea', `/ideas/${A}/${idea}`, { titulo: 'x', version: 3 })).s, 404);
  assert.match((await ir('estra', `/lab/${A}/pilar/nuevo`, { nombre: 'Educar', objetivo: 'servir', proporcion: 40 })).l, /Guardado/);
  assert.match((await ir('crea', `/lab/${A}`)).t, /suman 40%/);

  // Reportes y embudos: filtro por cliente y choque.
  const rep = idDe(await ir('jefe', '/nuevo', { a: 1 }));
  let v = version((await ir('jefe', `/${rep}/editar`)).t);
  assert.equal((await ir('estra', `/${rep}/editar`)).s, 404);
  const g = (q, cliente, ver) => ir(q, `/${rep}/guardar`, { 'meta.cliente': cliente, version: ver, accion: 'guardar' });
  assert.equal((await g('jefe', 'Café A', v)).s, 303);
  assert.equal((await g('estra', 'Café A', v)).s, 409);
  v = version((await ir('estra', `/${rep}/editar`)).t);
  const rech = await g('estra', 'Barbería B', v);
  assert.equal(rech.s, 403);
  assert.equal(version(rech.t), v);
  const dos = await Promise.all([g('jefe', 'Café A', v), g('estra', 'Café A', v)]);
  assert.deepEqual(dos.map((x) => x.s).sort(), [303, 409], 'al mismo tiempo solo pasa uno');
  v = version((await ir('jefe', `/${rep}/editar`)).t);
  await g('jefe', 'Barbería B', v);
  for (const a of ['editar', 'ver']) assert.equal((await ir('estra', `/${rep}/${a}`)).s, 404);
  assert.equal((await ir('estra', `/${rep}/borrar`, { a: 1 })).s, 404);
  assert.doesNotMatch((await ir('estra', '/')).t, /Barbería/);

  const emb = idDe(await ir('jefe', '/embudos/nuevo', { cliente: 'Barbería B', plantilla: 'local' }));
  assert.equal((await ir('estra', `/embudos/${emb}/editar`)).s, 404);
  assert.match((await ir('estra', '/embudos/nuevo', { cliente: 'Barbería B' })).l, /uno de tus clientes/);
  const ve = version((await ir('jefe', `/embudos/${emb}/editar`)).t);
  assert.equal((await ir('jefe', `/embudos/${emb}/guardar`, { cliente: 'Barbería B', nombre: 'n', version: ve })).s, 303);
  assert.equal((await ir('jefe', `/embudos/${emb}/guardar`, { cliente: 'Barbería B', nombre: 'n2', version: ve })).s, 409);

  // Enlaces y registros.
  await ir('jefe', '/enlaces/nuevo', { cliente: 'Barbería B', nombre: 'Web', slug: 'barb', destino: 'https://b.mx' });
  assert.match((await ir('estra', '/enlaces/nuevo', { cliente: 'Barbería B', nombre: 'W', slug: 'z', destino: 'https://b.mx' })).l, /no lo tienes/);
  assert.match((await ir('estra', '/enlaces/barb/borrar', { a: 1 })).l, /ya no existe/);
  const reg = idDe(await ir('jefe', '/clientes/nuevo', { cliente: 'Barbería B' }));
  assert.match((await ir('estra', `/clientes/${reg}`)).l, /ya no existe/);
  for (const ruta of ['/enlaces/', '/clientes/']) assert.doesNotMatch((await ir('estra', ruta)).t, /Barbería/);

  // Quitar el acceso surte efecto de inmediato.
  await ir('jefe', '/equipo/quitar', { email: 'crea@x.mx' });
  assert.equal((await ir('crea', '/marcas/')).s, 403);
});

// ---------- Estadísticas: cuentas conectadas directo a cada red ----------

test('redes-bd cifra los permisos, guarda publicaciones y desconecta', () => {
  const redesBd = require('./redes-bd');
  const bd = redesBd.abrir(':memory:', 'llave-de-prueba');
  const id = bd.guardarCuenta({ red: 'facebook', externo: '9', nombre: 'Página', token: 'secreto-123', cliente: 'c1', autor: 'a@x.mx' });
  assert.equal(id, 'facebook:9');
  assert.equal(bd.cuentaConToken(id).token, 'secreto-123');
  assert.equal(bd.cuenta(id).token, undefined, 'la vista pública no expone el permiso');
  bd.guardarPublicacion(id, { id: 'p1', fecha: '2026-11-10T15:00:00.000Z', formato: 'Imagen', metricas: { alcance: 10 } });
  bd.guardarPublicacion(id, { id: 'p1', fecha: '2026-11-10T15:00:00.000Z', formato: 'Imagen', metricas: { alcance: 25 } });
  assert.equal(bd.publicaciones([id], '2026-11-01', '2026-11-30')[0].metricas.alcance, 25);
  assert.equal(bd.evolucion(id, 'p1').length, 1, 'una foto por día');
  bd.desconectar(id);
  assert.equal(bd.cuentas().length, 0);
  assert.equal(bd.cuentaConToken(id), null);
  // Con otra llave no se puede leer.
  const c = redesBd.cifrador('otra').cifrar('hola');
  assert.throws(() => redesBd.cifrador('mala').descifrar(c));
});

test('sincroniza Facebook e Instagram aunque la red ya no acepte alguna métrica', async () => {
  const pedidos = [];
  const hoy = new Date().toISOString();
  const graph = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    pedidos.push(u.pathname + '?' + (u.searchParams.get('metric') || ''));
    const json = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    const metric = u.searchParams.get('metric') || '';
    if (u.pathname.endsWith('/insights') && metric.includes('post_impressions_unique')) return json({ error: { message: 'metric no válida', code: 100 } }, 400);
    if (u.pathname === '/pag1/published_posts') return json({ data: [{ id: 'pag1_77', message: 'Hola', created_time: hoy, permalink_url: 'https://facebook.com/pag1/posts/77', attachments: { data: [{ type: 'photo' }] }, reactions: { summary: { total_count: 5 } }, comments: { summary: { total_count: 2 } }, shares: { count: 1 } }] });
    if (u.pathname === '/pag1_77/insights') return json({ data: metric.split(',').map((m) => ({ name: m, values: [{ value: m === 'post_total_media_view_unique' ? 300 : 40 }] })) });
    if (u.pathname === '/ig1/media') return json({ data: [{ id: 'm1', caption: 'Reel', media_type: 'VIDEO', media_product_type: 'REELS', permalink: 'https://instagram.com/reel/abc', timestamp: hoy, like_count: 9, comments_count: 3 }] });
    if (u.pathname === '/m1/insights') return json({ data: metric.split(',').map((m) => ({ name: m, values: [{ value: m === 'reach' ? 500 : m === 'saved' ? 7 : 2 }] })) });
    if (u.pathname.endsWith('/insights')) return json({ data: [] });
    if (u.pathname === '/pag1' || u.pathname === '/ig1') return json({ followers_count: 1234 });
    json({ data: [] });
  });
  await new Promise((ok) => graph.listen(0, ok));
  process.env.GRAPH_BASE = `http://127.0.0.1:${graph.address().port}`;
  delete require.cache[require.resolve('./redes-api')];
  const api = require('./redes-api');
  const bd = require('./redes-bd').abrir(':memory:', 'k');
  try {
    const fb = bd.guardarCuenta({ red: 'facebook', externo: 'pag1', nombre: 'Página', token: 't' });
    const ig = bd.guardarCuenta({ red: 'instagram', externo: 'ig1', nombre: 'IG', token: 't' });
    assert.equal(await api.sincronizar(bd, fb), 1);
    assert.equal(await api.sincronizar(bd, ig), 1);
    assert.equal(bd.cuenta(fb).error, null);
    const [pf] = bd.publicaciones([fb], '2000-01-01', '2100-01-01');
    assert.equal(pf.formato, 'Imagen');
    assert.equal(pf.metricas.alcance, 300, 'usa la métrica nueva cuando la vieja ya no existe');
    assert.equal(pf.metricas.interacciones, 8, 'likes + comentarios + compartidos');
    const [pi] = bd.publicaciones([ig], '2000-01-01', '2100-01-01');
    assert.equal(pi.formato, 'Reel');
    assert.equal(pi.metricas.alcance, 500);
    assert.equal(pi.metricas.guardados, 7);
    assert.ok(api._retiradas.has('fbpost:post_impressions_unique'), 'recuerda la métrica retirada');
    const seguidores = bd.diario([fb], '2000-01-01', '2100-01-01').find((d) => d.metrica === 'seguidores');
    assert.equal(seguidores.valor, 1234);
  } finally {
    graph.close();
    delete process.env.GRAPH_BASE;
  }
});

test('marca qué publicaciones salieron de Postiz y con qué pilar', () => {
  const { marcarPostiz } = require('./rutas-estadisticas');
  const pubs = [
    { id: 'pag1_77', enlace: 'https://facebook.com/pag1/posts/77' },
    { id: 'm1', enlace: 'https://instagram.com/reel/abc/' },
    { id: 'm2', enlace: 'https://instagram.com/p/zzz/' },
  ];
  marcarPostiz(pubs, [
    { releaseURL: 'https://www.facebook.com/77', tags: [{ tag: { name: 'Educación' } }] },
    { releaseURL: 'https://instagram.com/reel/abc', tags: [] },
  ]);
  assert.deepEqual(pubs.map((p) => [p.origen, p.pilar]), [['postiz', 'Educación'], ['postiz', ''], ['fuera', '']]);
});

test('sincroniza TikTok y guarda el nuevo permiso de refresco', async () => {
  const ahoraSeg = Math.floor(Date.now() / 1000);
  const tt = http.createServer((req, res) => {
    const json = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url.startsWith('/oauth/token/')) return json({ access_token: 'acc', refresh_token: 'ref-nuevo', open_id: 'oid' });
    if (req.url.startsWith('/video/list/')) return json({ data: { videos: [{ id: 'v1', video_description: 'Hola TikTok', create_time: ahoraSeg - 3600, share_url: 'https://tiktok.com/@x/video/v1', view_count: 1000, like_count: 50, comment_count: 5, share_count: 3 }], has_more: false }, error: { code: 'ok', message: '' } });
    if (req.url.startsWith('/user/info/')) return json({ data: { user: { follower_count: 321 } }, error: { code: 'ok' } });
    json({ error: { code: 'not_found', message: 'no' } });
  });
  await new Promise((ok) => tt.listen(0, ok));
  process.env.TIKTOK_BASE = `http://127.0.0.1:${tt.address().port}`;
  delete require.cache[require.resolve('./redes-api')];
  const api = require('./redes-api');
  const bd = require('./redes-bd').abrir(':memory:', 'k');
  try {
    const id = bd.guardarCuenta({ red: 'tiktok', externo: 'oid', nombre: 'TT', token: 'viejo', refresco: 'ref-viejo' });
    assert.equal(await api.sincronizar(bd, id), 1);
    assert.equal(bd.cuenta(id).error, null);
    const [v] = bd.publicaciones([id], '2000-01-01', '2100-01-01');
    assert.equal(v.metricas.vistas, 1000);
    assert.equal(v.metricas.interacciones, 58);
    assert.equal(bd.cuentaConToken(id).refresco, 'ref-nuevo', 'TikTok cambia el permiso de refresco en cada uso');
    assert.equal(bd.diario([id], '2000-01-01', '2100-01-01')[0].valor, 321);
  } finally {
    tt.close();
    delete process.env.TIKTOK_BASE;
  }
});

test('Meta Ads: resultados según el objetivo de la campaña', () => {
  const api = require('./redes-api');
  const m = api.metricasAnuncio({ objective: 'OUTCOME_ENGAGEMENT', spend: '120.5', impressions: '5000', reach: '3000', clicks: '90',
    actions: [{ action_type: 'link_click', value: '60' }, { action_type: 'onsite_conversion.messaging_conversation_started_7d', value: '12' }] });
  assert.equal(m.inversion, 120.5);
  assert.equal(m.clics_enlace, 60);
  assert.equal(m.mensajes, 12);
  assert.equal(m.resultados, 12, 'en interacción con mensajes, el resultado son las conversaciones');
  assert.equal(api.metricasAnuncio({ objective: 'OUTCOME_TRAFFIC', actions: [{ action_type: 'link_click', value: '7' }] }).resultados, 7);
});

test('GA4: guarda totales por día y de dónde llegan las visitas', async () => {
  const srv = http.createServer((req, res) => {
    const json = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url.startsWith('/token')) return json({ access_token: 'a' });
    let cuerpo = '';
    req.on('data', (c) => (cuerpo += c));
    req.on('end', () => {
      const b = JSON.parse(cuerpo || '{}');
      if (b.dimensions?.length === 1) return json({ metricHeaders: [{ name: 'sessions' }, { name: 'keyEvents' }], rows: [{ dimensionValues: [{ value: '20261201' }], metricValues: [{ value: '40' }, { value: '3' }] }] });
      json({ rows: [{ dimensionValues: [{ value: '20261201' }, { value: 'Organic Social' }, { value: 'instagram' }], metricValues: [{ value: '15' }, { value: '12' }, { value: '2' }] }] });
    });
  });
  await new Promise((ok) => srv.listen(0, ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  Object.assign(process.env, { GA_DATA_BASE: base, GOOGLE_TOKEN_URL: `${base}/token` });
  delete require.cache[require.resolve('./redes-api')];
  const api = require('./redes-api');
  const bd = require('./redes-bd').abrir(':memory:', 'k');
  try {
    const id = bd.guardarCuenta({ red: 'ga4', externo: '123', nombre: 'sitio', token: 't', refresco: 'r' });
    assert.equal(await api.sincronizar(bd, id), 1);
    assert.equal(bd.cuenta(id).error, null);
    const d = bd.diario([id], '2026-12-01', '2026-12-01');
    assert.deepEqual(d.map((x) => [x.metrica, x.valor]).sort(), [['eventos_clave', 3], ['sesiones', 40]]);
    const [f] = bd.fuentes([id], '2026-12-01', '2026-12-01');
    assert.equal(f.canal, 'Organic Social');
    assert.equal(f.sesiones, 15);
  } finally {
    srv.close();
    delete process.env.GA_DATA_BASE;
    delete process.env.GOOGLE_TOKEN_URL;
    delete require.cache[require.resolve('./redes-api')];
  }
});

// ---------- Conector de Claude (MCP de solo lectura) ----------

test('conector: periodos y limpieza de textos ajenos', () => {
  const ga4 = require('./ga4-consultas');
  const martes = new Date('2026-12-15T15:00:00Z');
  assert.deepEqual(ga4.rangos({}, martes), { actual: { inicio: '2026-12-07', fin: '2026-12-13' }, anterior: { inicio: '2026-11-30', fin: '2026-12-06' } });
  assert.deepEqual(ga4.rangos({ periodo: 'ultimos_7_dias' }, martes).actual, { inicio: '2026-12-08', fin: '2026-12-14' });
  assert.deepEqual(ga4.rangos({ periodo: 'mes_pasado' }, martes), { actual: { inicio: '2026-11-01', fin: '2026-11-30' }, anterior: { inicio: '2026-10-01', fin: '2026-10-31' } });
  assert.deepEqual(ga4.rangos({ inicio: '2026-12-01', fin: '2026-12-10' }, martes).anterior, { inicio: '2026-11-21', fin: '2026-11-30' });
  // De noche en México ya es otro día en UTC: manda la fecha de México.
  assert.equal(ga4.rangos({ periodo: 'ultimos_7_dias' }, new Date('2026-12-15T03:00:00Z')).actual.fin, '2026-12-13');
  for (const malo of [{ periodo: 'x' }, { inicio: '2026-12-01' }, { inicio: '2026-02-30', fin: '2026-03-01' }, { inicio: '2026-12-10', fin: '2026-12-01' }, { inicio: '2020-01-01', fin: '2026-01-01' }, { inicio: '2026-12-01', fin: '2027-01-01' }]) {
    assert.throws(() => ga4.rangos(malo, martes), ga4.ErrorConsulta);
  }
  assert.equal(ga4.limpio('/a‮\n\u0000b/ana@correo.mx/fin'), '/a b/[correo]/fin');
  assert.equal(ga4.limpio('x'.repeat(500)).length, 120);
});

test('conector: las llaves rotan, vencen y una copia vieja cierra el acceso', () => {
  const c = require('./conector-bd').abrir(':memory:');
  const t = 1e12;
  const si = () => true;
  const a = c.crearPermiso('jefe@x.mx', ['ga4:1'], t);
  assert.deepEqual(c.porAcceso(a.acceso, t).cuentas, ['ga4:1']);
  assert.equal(c.porAcceso(a.refresco, t), null, 'la de renovación no sirve para consultar');
  assert.equal(c.renovar(a.acceso, si, t), null, 'ni al revés');
  assert.equal(c.porAcceso(a.acceso, t + 3600e3 + 1), null, 'vence en una hora');
  const b = c.renovar(a.refresco, si, t + 1000);
  assert.ok(c.renovar(a.refresco, si, t + 30e3), 'un reintento inmediato se perdona');
  assert.equal(c.renovar(a.refresco, si, t + 120e3), null);
  assert.equal(c.porAcceso(b.acceso, t + 120e3), null, 'reusar una vieja cierra todo');
  assert.equal(c.permisos(t).length, 0);
  const d = c.crearPermiso('jefe@x.mx', ['ga4:1'], t);
  assert.equal(c.renovar(d.refresco, () => false, t), null, 'quien ya no es administrador no renueva');
  assert.equal(c.porAcceso(d.acceso, t), null);
  c.cerrar();
});

test('conector: recorrido completo de Claude e intentos de abuso', async (t) => {
  const crypto = require('node:crypto');
  const pedidosGa = [];
  let googleVencido = false;
  const falso = http.createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    const q = { jefe: 1, estra: 2 }[/auth=(\w+)/.exec(req.headers.cookie || '')?.[1]];
    let cuerpo = '';
    req.on('data', (x) => (cuerpo += x));
    req.on('end', () => {
      if (req.url.endsWith('/user/self')) {
        if (!q) { res.statusCode = 401; return res.end('{}'); }
        return res.end(JSON.stringify({ id: String(q), email: q === 1 ? 'jefe@x.mx' : 'estra@x.mx' }));
      }
      if (req.url === '/token') {
        if (googleVencido) { res.statusCode = 400; return res.end('{"error":"invalid_grant","error_description":"Token has been expired or revoked."}'); }
        return res.end('{"access_token":"SECRETO-GOOGLE","expires_in":3600}');
      }
      const b = JSON.parse(cuerpo || '{}');
      pedidosGa.push(`${req.method} ${req.url}`);
      const n = b.metrics.length;
      const actual = b.dateRanges[0].startDate >= '2026-12-01';
      const dims = (b.dimensions || []).map((d) => ({ pagePath: '/inicio?correo=ana@x.mx', city: 'Guadalajara', country: 'Mexico' }[d.name] || `v-${d.name}`));
      res.end(JSON.stringify({ rows: [{ dimensionValues: dims.map((value) => ({ value })), metricValues: Array.from({ length: n }, () => ({ value: actual ? '20' : '10' })) }] }));
    });
  });
  await new Promise((ok) => falso.listen(0, '127.0.0.1', ok));
  const F = `http://127.0.0.1:${falso.address().port}`;
  const dir = fsE.mkdtempSync(pathE.join(osE.tmpdir(), 'conector-'));
  const bdr = require('./redes-bd').abrir(dir, 'llave');
  bdr.guardarCuenta({ red: 'ga4', externo: '111', nombre: 'Mi sitio', token: 'x', refresco: 'REFRESCO-GOOGLE' });
  bdr.guardarCuenta({ red: 'ga4', externo: '222', nombre: 'Sitio privado', token: 'x', refresco: 'r2' });
  bdr.guardarCuenta({ red: 'facebook', externo: '333', nombre: 'Página', token: 'x' });
  bdr.cerrar();
  const puerto = 20000 + Math.floor(Math.random() * 20000);
  const B = `http://127.0.0.1:${puerto}`;
  const hijo = spawn(process.execPath, [pathE.join(__dirname, 'server.js')], {
    env: { ...process.env, PORT: String(puerto), DATOS_REPORTES: dir, REPORTES_ADMIN: 'jefe@x.mx', POSTIZ_INTERNO: F, URL_PUBLICA: B, LLAVE_CONEXIONES: 'llave', SIN_SINCRONIZAR: '1', GOOGLE_TOKEN_URL: `${F}/token`, GA_DATA_BASE: F },
  });
  let salida = '';
  t.after(async () => {
    const fin = new Promise((ok) => hijo.once('exit', ok));
    hijo.kill('SIGKILL');
    await fin;
    falso.closeAllConnections();
    falso.close();
    fsE.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });
  await new Promise((ok, mal) => {
    hijo.stdout.on('data', (d) => String(d).includes('puerto') && ok());
    hijo.stderr.on('data', (d) => (salida += d));
    hijo.once('exit', () => mal(new Error(`no arrancó: ${salida}`)));
  });

  const MCP = `${B}/reportes/mcp`;
  const VUELTA = 'https://claude.ai/api/mcp/auth_callback';
  const form = (u, o) => fetch(u, { method: 'POST', redirect: 'manual', body: new URLSearchParams(o) });
  let llave = '';
  const rpc = (method, params, extra = {}, cuerpo) => fetch(MCP, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${llave}`, ...extra }, body: cuerpo ?? JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const usar = async (name, args = {}) => (await (await rpc('tools/call', { name, arguments: args })).json()).result;

  // 1. Sin llave: 401 que dice dónde pedir permiso.
  const sin = await fetch(MCP, { method: 'POST', body: '{}' });
  assert.equal(sin.status, 401);
  const metaUrl = /resource_metadata="([^"]+)"/.exec(sin.headers.get('www-authenticate'))[1];
  const meta = await (await fetch(metaUrl)).json();
  assert.equal(meta.resource, MCP);
  const as = await (await fetch(`${B}/.well-known/oauth-authorization-server/reportes`)).json();
  assert.equal(as.issuer, meta.authorization_servers[0]);
  assert.deepEqual(as.code_challenge_methods_supported, ['S256']);

  // 2. Registro: solo con la dirección de Claude.
  const reg = (uris) => fetch(as.registration_endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ redirect_uris: uris }) });
  assert.equal((await reg(['https://malo.mx/robar'])).status, 400);
  assert.equal((await reg([VUELTA, 'https://malo.mx'])).status, 400);
  const cliente = (await (await reg([VUELTA])).json()).client_id;

  // 3. Permiso.
  const verificador = crypto.randomBytes(32).toString('base64url');
  const q = { response_type: 'code', client_id: cliente, redirect_uri: VUELTA, state: 'abc', code_challenge: crypto.createHash('sha256').update(verificador).digest('base64url'), code_challenge_method: 'S256', resource: MCP };
  const autorizar = (quien, cambios = {}) => fetch(`${as.authorization_endpoint}?${new URLSearchParams({ ...q, ...cambios })}`, { redirect: 'manual', headers: quien ? { cookie: `auth=${quien}` } : {} });
  assert.match(await (await autorizar('')).text(), /Primero inicia sesión/);
  const desvio = await autorizar('jefe', { redirect_uri: 'https://malo.mx/robar' });
  assert.equal(desvio.status, 400);
  assert.equal(desvio.headers.get('location'), null, 'nunca regresa a otra dirección');
  assert.match((await autorizar('jefe', { code_challenge_method: 'plain' })).headers.get('location'), /^https:\/\/claude\.ai\/.*error=invalid_request/);
  const pag = await autorizar('jefe');
  assert.match(pag.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  const html = await pag.text();
  assert.match(html, /Mi sitio/);
  assert.doesNotMatch(html, /Página/, 'solo ofrece Google Analytics');
  const solicitud = /name="solicitud" value="([^"]+)"/.exec(html)[1];
  const decidir = (o, quien = 'jefe', origen = B) => fetch(`${B}/reportes/conector/decidir`, { method: 'POST', redirect: 'manual', headers: { cookie: `auth=${quien}`, origin: origen }, body: new URLSearchParams(o) });
  assert.equal((await decidir({ solicitud, cuenta: 'ga4:111', decision: 'si' }, 'jefe', 'https://malo.mx')).status, 403, 'otro sitio no puede aceptar por ti');
  assert.equal((await decidir({ solicitud, cuenta: 'facebook:333', decision: 'si' })).status, 400, 'solo cuentas de GA4');
  const vuelta = new URL((await decidir({ solicitud, cuenta: 'ga4:111', decision: 'si' })).headers.get('location'));
  assert.equal(vuelta.origin + vuelta.pathname, VUELTA);
  assert.equal(vuelta.searchParams.get('state'), 'abc');
  assert.equal((await decidir({ solicitud, cuenta: 'ga4:222', decision: 'si' })).status, 400, 'la solicitud sirve una vez');

  // 4. Llaves.
  const canje = { grant_type: 'authorization_code', client_id: cliente, redirect_uri: VUELTA, code: vuelta.searchParams.get('code'), code_verifier: verificador, resource: MCP };
  assert.equal((await (await form(as.token_endpoint, { ...canje, resource: 'https://otro.mx' })).json()).error, 'invalid_target');
  const r = await (await form(as.token_endpoint, canje)).json();
  assert.equal(r.token_type, 'Bearer');
  llave = r.access_token;

  // 5. Protocolo.
  const ini = (await (await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x', version: '1' } })).json()).result;
  assert.equal(ini.protocolVersion, '2025-06-18');
  assert.equal((await rpc(0, 0, {}, '{"jsonrpc":"2.0","method":"notifications/initialized"}')).status, 202);
  assert.equal((await rpc('tools/list', {}, { 'mcp-protocol-version': '1999-01-01' })).status, 400);
  assert.equal((await rpc('tools/list', {}, { origin: 'https://malo.mx' })).status, 403);
  assert.equal((await rpc(0, 0, {}, '{mal')).status, 400);
  assert.equal((await fetch(MCP, { headers: { authorization: `Bearer ${llave}` } })).status, 405);
  const { tools } = (await (await rpc('tools/list')).json()).result;
  assert.equal(tools.length, 6);
  assert.ok(tools.every((x) => x.title && x.annotations.readOnlyHint === true));

  // 6. Datos: solo del sitio autorizado.
  assert.deepEqual((await usar('listar_sitios')).structuredContent.sitios.map((s) => s.id), ['111']);
  const ajeno = await usar('resumen_periodo', { sitio: '222' });
  assert.equal(ajeno.isError, true);
  assert.doesNotMatch(ajeno.content[0].text, /privado/);
  const fechas = { inicio: '2026-12-01', fin: '2026-12-07' };
  const res = (await usar('resumen_periodo', fechas)).structuredContent;
  assert.deepEqual(res.usuarios, { actual: 20, anterior: 10, cambio_pct: 100 });
  const textos = [];
  for (const x of tools.slice(1)) {
    const y = await usar(x.name, fechas);
    assert.equal(y.isError, false, `${x.name}: ${y.content[0].text}`);
    textos.push(y.content[0].text);
  }
  assert.match(textos.join(), /"pagina":"\/inicio"/);
  assert.doesNotMatch(textos.join(), /ana@x\.mx|SECRETO-GOOGLE|REFRESCO-GOOGLE/);
  assert.ok(pedidosGa.every((x) => /^POST \/properties\/111:runReport$/.test(x)), 'a Google solo se le piden informes');
  for (const malo of [{ limite: 999 }, { borrar: 'x' }, { sitio: 5 }]) assert.equal((await usar('paginas_principales', malo)).isError, true);
  assert.equal((await (await rpc('tools/call', { name: 'constructor' })).json()).error.code, -32602);

  // 7. La bitácora y el panel son solo del administrador.
  const panel = await (await fetch(`${B}/reportes/conector`, { headers: { cookie: 'auth=jefe' } })).text();
  assert.match(panel, /resumen_periodo · Mi sitio/);
  assert.ok(!panel.includes(llave));
  await fetch(`${B}/reportes/equipo/guardar`, { method: 'POST', redirect: 'manual', headers: { cookie: 'auth=jefe', origin: B }, body: new URLSearchParams({ email: 'estra@x.mx', rol: 'estratega' }) });
  assert.equal((await fetch(`${B}/reportes/conector`, { headers: { cookie: 'auth=estra' } })).status, 404);
  assert.equal((await autorizar('estra')).status, 403);

  // 8. Renovar, y reusar un código cierra el acceso.
  const r2 = await (await form(as.token_endpoint, { grant_type: 'refresh_token', client_id: cliente, refresh_token: r.refresh_token })).json();
  llave = r2.access_token;
  assert.equal((await rpc('ping')).status, 200);
  assert.equal((await (await form(as.token_endpoint, canje)).json()).error, 'invalid_grant');
  const cerrada = await rpc('ping');
  assert.equal(cerrada.status, 401);
  assert.match(cerrada.headers.get('www-authenticate'), /invalid_token/);

  // 9. Si Google venció, lo dice claro; y desde el panel se cierra el acceso.
  const otra = /name="solicitud" value="([^"]+)"/.exec(await (await autorizar('jefe')).text())[1];
  const code = new URL((await decidir({ solicitud: otra, cuenta: 'ga4:222', decision: 'si' })).headers.get('location')).searchParams.get('code');
  assert.equal((await (await form(as.token_endpoint, { ...canje, code, code_verifier: 'x'.repeat(43) })).json()).error, 'invalid_grant', 'sin el verificador no hay llaves');
  const otra2 = /name="solicitud" value="([^"]+)"/.exec(await (await autorizar('jefe')).text())[1];
  const code2 = new URL((await decidir({ solicitud: otra2, cuenta: 'ga4:222', decision: 'si' })).headers.get('location')).searchParams.get('code');
  llave = (await (await form(as.token_endpoint, { ...canje, code: code2 })).json()).access_token;
  googleVencido = true;
  assert.match((await usar('resumen_periodo')).content[0].text, /permiso de Google Analytics venció/);
  const id = /name="id" value="([a-f0-9]{16})"/.exec(await (await fetch(`${B}/reportes/conector`, { headers: { cookie: 'auth=jefe' } })).text())[1];
  await fetch(`${B}/reportes/conector/cerrar`, { method: 'POST', redirect: 'manual', headers: { cookie: 'auth=jefe', origin: B }, body: new URLSearchParams({ id }) });
  assert.equal((await rpc('ping')).status, 401);

  // 10. Adivinar llaves se frena, y nada secreto queda en el registro del servidor.
  llave = 'a'.repeat(43);
  const estados = [];
  for (let i = 0; i < 70; i++) estados.push((await rpc('ping')).status);
  assert.ok(estados.includes(429));
  assert.doesNotMatch(salida, /SECRETO-GOOGLE|REFRESCO-GOOGLE|pra_|prr_/);
});
