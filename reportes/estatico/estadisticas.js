// Estadísticas de Prisma CN: resumen, publicaciones, audiencia, mejores horarios y un
// explorador para armar cualquier gráfica o tabla. Sin librerías: gráficas en SVG propio.
// La página tiene CSP estricta: nada de style="" en el HTML (se usa el.style desde JS).
(() => {
  'use strict';
  const raiz = document.getElementById('estadisticas');
  if (!raiz) return;
  const BASE = raiz.dataset.base || '/reportes';
  const ZONA = 'America/Mexico_City';

  // ---------- Catálogos ----------
  // Paleta categórica validada (orden fijo, nunca cíclica).
  const PALETA = ['#A85C32', '#2470C2', '#2E9A6E', '#9B5BC8', '#C9861A', '#D0487F', '#4F8F1F'];
  const GRIS = '#8A857C';
  const OTROS = '#B9B3A8';
  const RED = { facebook: 'Facebook', instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok', meta_ads: 'Meta Ads', ga4: 'Google Analytics 4' };
  const SOCIALES = new Set(['facebook', 'instagram', 'youtube', 'tiktok']);
  const COLOR_RED = { facebook: '#2470C2', instagram: '#D0487F', youtube: '#A85C32', tiktok: '#2E9A6E', meta_ads: '#9B5BC8', ga4: '#C9861A' };
  const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  // Métricas por publicación.
  const MP = {
    alcance: { n: 'Alcance', d: 'Cuentas distintas que la vieron' },
    vistas: { n: 'Vistas', d: 'Veces que se mostró o reprodujo' },
    interacciones: { n: 'Interacciones', d: 'Me gusta + comentarios + compartidos + guardados' },
    tasa: { n: 'Tasa de interacción', d: 'Interacciones ÷ alcance (o vistas si no hay alcance)', f: 'pct', prom: true },
    likes: { n: 'Me gusta' },
    comentarios: { n: 'Comentarios' },
    compartidos: { n: 'Compartidos' },
    guardados: { n: 'Guardados' },
    clics: { n: 'Clics' },
    reproducciones: { n: 'Reproducciones' },
    visitas_perfil: { n: 'Visitas al perfil' },
    seguidores_ganados: { n: 'Seguidores ganados' },
    tiempo_promedio: { n: 'Tiempo promedio visto', f: 'seg', prom: true },
    retencion: { n: 'Retención promedio', f: 'pct', prom: true },
    minutos_vistos: { n: 'Minutos vistos' },
    respuestas: { n: 'Respuestas (historias)' },
  };
  // Métricas diarias de la cuenta.
  const MD = {
    seguidores: { n: 'Seguidores', ultimo: true },
    nuevos: { n: 'Seguidores nuevos' },
    perdidos: { n: 'Dejaron de seguir' },
    neto: { n: 'Crecimiento neto' },
    alcance: { n: 'Alcance de la cuenta' },
    vistas: { n: 'Vistas de la cuenta' },
    interacciones: { n: 'Interacciones de la cuenta' },
    visitas_perfil: { n: 'Visitas al perfil' },
    clics: { n: 'Clics al sitio web' },
    cuentas_interactuaron: { n: 'Cuentas que interactuaron' },
    minutos_vistos: { n: 'Minutos vistos (YouTube)' },
    publicaciones: { n: 'Publicaciones' },
  };
  const DIMENSIONES = {
    red: 'Red social', cuenta: 'Cuenta', cliente: 'Cliente', formato: 'Formato', pilar: 'Pilar', origen: 'Origen',
    dow: 'Día de la semana', hora: 'Hora de publicación', semana: 'Semana', mes: 'Mes', periodo: 'Periodo (actual vs. comparación)',
  };
  const CALCULOS = { suma: 'Suma', promedio: 'Promedio', mediana: 'Mediana', maximo: 'Máximo', cantidad: 'Cantidad de publicaciones' };

  // ---------- Utilidades ----------
  const $ = (s, el = raiz) => el.querySelector(s);
  const $$ = (s, el = raiz) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const nf = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 });
  const compacto = new Intl.NumberFormat('es-MX', { notation: 'compact', maximumFractionDigits: 1 });
  let moneda = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
  function fmt(v, f, corto) {
    if (v === null || v === undefined || Number.isNaN(v) || v === Infinity) return '—';
    if (f === 'mon') return corto && Math.abs(v) >= 10000 ? `$${compacto.format(v)}` : moneda.format(v);
    if (f === 'pct') return `${nf1.format(v)} %`;
    if (f === 'seg') return v >= 60 ? `${Math.floor(v / 60)} min ${Math.round(v % 60)} s` : `${nf1.format(v)} s`;
    if (corto && Math.abs(v) >= 10000) return compacto.format(v);
    return Math.abs(v) < 10 && v % 1 ? nf1.format(v) : nf.format(v);
  }
  const fmtDe = (k) => (MP[k] || {}).f;
  const diaMx = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: ZONA });
  const sumar = (f, n) => { const d = new Date(`${f}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const entre = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
  function dias(a, b) { const r = []; for (let f = a; f <= b; f = sumar(f, 1)) r.push(f); return r; }
  const fechaCorta = (f) => { const [y, m, d] = f.split('-'); return `${Number(d)} ${MESES[Number(m) - 1]}${y !== HOY.slice(0, 4) ? ` ${y.slice(2)}` : ''}`; };
  const fechaLarga = (f) => { const [y, m, d] = f.split('-'); return `${Number(d)} ${MESES[Number(m) - 1]} ${y}`; };
  const partesHora = new Intl.DateTimeFormat('en-US', { timeZone: ZONA, hour: 'numeric', hourCycle: 'h23', weekday: 'short' });
  const DOW = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
  const HOY = diaMx(Date.now());
  const lunes = (f) => { const dow = (new Date(`${f}T12:00:00Z`).getUTCDay() + 6) % 7; return sumar(f, -dow); };
  const guardarLocal = (k, v) => { try { localStorage.setItem(`prisma-est-${k}`, JSON.stringify(v)); } catch {} };
  const leerLocal = (k, d) => { try { return JSON.parse(localStorage.getItem(`prisma-est-${k}`)) ?? d; } catch { return d; } };
  function estadistico(vals, calc) {
    const v = vals.filter((x) => x !== null && x !== undefined && !Number.isNaN(x));
    if (calc === 'cantidad') return vals.length;
    if (!v.length) return null;
    if (calc === 'suma') return v.reduce((a, b) => a + b, 0);
    if (calc === 'promedio') return v.reduce((a, b) => a + b, 0) / v.length;
    if (calc === 'maximo') return Math.max(...v);
    const o = [...v].sort((a, b) => a - b);
    return o.length % 2 ? o[(o.length - 1) / 2] : (o[o.length / 2 - 1] + o[o.length / 2]) / 2;
  }
  const calcPorDefecto = (k) => ((MP[k] || {}).prom ? 'promedio' : 'suma');
  const cambio = (a, b) => (a === null || b === null || b === 0 ? null : ((a - b) / Math.abs(b)) * 100);

  // ---------- Estado (rango y cuentas en la dirección; preferencias en el navegador) ----------
  const qs = new URLSearchParams(location.search);
  const est = {
    periodo: qs.get('periodo') || leerLocal('periodo', '28'),
    desde: qs.get('desde') || '',
    hasta: qs.get('hasta') || '',
    comparar: qs.get('comparar') || leerLocal('comparar', 'anterior'),
    cliente: qs.get('cliente') || leerLocal('cliente', ''),
    cuentas: qs.get('cuentas') ? qs.get('cuentas').split(',') : null,
    pestana: qs.get('ver') || raiz.dataset.pestana || 'resumen',
    evo: leerLocal('evo', { metrica: 'd:alcance', tipo: 'area', agrupar: 'dia', comp: true, desglose: 'nada', vista: 'grafica' }),
    des: leerLocal('des', { formato: { m: 'interacciones', c: 'promedio', v: 'barrasH' }, red: { m: 'interacciones', c: 'suma', v: 'dona' }, pilar: { m: 'tasa', c: 'promedio', v: 'barrasH' }, origen: { m: 'alcance', c: 'promedio', v: 'barrasH' } }),
    top: leerLocal('top', 'interacciones'),
    pubs: { buscar: '', red: '', formato: '', origen: '', pilar: '', orden: 'f', dir: -1, pagina: 0, vista: leerLocal('pubsVista', 'tabla'), cols: leerLocal('cols', ['fecha', 'cuenta', 'formato', 'pilar', 'origen', 'alcance', 'vistas', 'interacciones', 'tasa', 'comentarios', 'compartidos', 'guardados']) },
    hor: leerLocal('hor', { metrica: 'tasa' }),
    exp: leerLocal('exp', { dim: 'formato', dim2: '', metrica: 'interacciones', calc: 'promedio', vista: 'barras', x: 'alcance', y: 'interacciones' }),
  };
  if (!/^[dp]:/.test(est.evo.metrica || '')) est.evo.metrica = 'd:alcance';
  let datos = null; // respuesta del servidor
  let clave = '';

  function rangoActual() {
    const ayer = sumar(HOY, -1);
    const p = est.periodo;
    if (p === 'custom' && est.desde && est.hasta) return [est.desde, est.hasta];
    if (p === 'mes') return [`${HOY.slice(0, 8)}01`, HOY];
    if (p === 'mesPasado') { const fin = sumar(`${HOY.slice(0, 8)}01`, -1); return [`${fin.slice(0, 8)}01`, fin]; }
    if (p === 'anio') return [`${HOY.slice(0, 4)}-01-01`, HOY];
    const n = Number(p) || 28;
    return [sumar(ayer, -(n - 1)), ayer];
  }
  function rangoComparacion([a, b]) {
    if (est.comparar === 'no') return null;
    if (est.comparar === 'anio') return [`${Number(a.slice(0, 4)) - 1}${a.slice(4)}`, `${Number(b.slice(0, 4)) - 1}${b.slice(4)}`];
    const n = entre(a, b) + 1;
    return [sumar(a, -n), sumar(a, -1)];
  }

  function escribirUrl() {
    const q = new URLSearchParams();
    q.set('periodo', est.periodo);
    if (est.periodo === 'custom') { q.set('desde', est.desde); q.set('hasta', est.hasta); }
    if (est.comparar !== 'anterior') q.set('comparar', est.comparar);
    if (est.cliente) q.set('cliente', est.cliente);
    if (est.cuentas) q.set('cuentas', est.cuentas.join(','));
    if (!['resumen', 'publicaciones'].includes(est.pestana)) q.set('ver', est.pestana);
    history.replaceState(null, '', `${BASE}/estadisticas${est.pestana === 'publicaciones' ? '/publicaciones' : ''}?${q}`);
    for (const a of document.querySelectorAll('.menu nav a[href*="/estadisticas"]')) {
      const esPubs = a.getAttribute('href').endsWith('/publicaciones');
      if (esPubs === (est.pestana === 'publicaciones')) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    guardarLocal('periodo', est.periodo === 'custom' ? '28' : est.periodo);
    guardarLocal('comparar', est.comparar);
    guardarLocal('cliente', est.cliente);
  }

  // ---------- Datos ----------
  async function cargar() {
    const r = rangoActual();
    const c = rangoComparacion(r);
    const desde = sumar(c ? [r[0], c[0]].sort()[0] : r[0], -1);
    const k = `${desde}|${r[1]}`;
    if (k === clave && datos) return;
    raiz.classList.add('ocupado');
    try {
      const resp = await fetch(`${BASE}/estadisticas/datos?desde=${desde}&hasta=${sumar(r[1], 1)}`, { credentials: 'same-origin' });
      if (resp.redirected || resp.status === 401) { location.reload(); return; }
      if (!resp.ok) throw new Error(`El servidor respondió ${resp.status}`);
      datos = await resp.json();
      clave = k;
      preparar();
    } finally {
      raiz.classList.remove('ocupado');
    }
  }

  // Calcula día, hora y día de la semana en hora de México, y la tasa de interacción.
  function preparar() {
    const porId = Object.fromEntries(datos.cuentas.map((c) => [c.id, c]));
    for (const p of datos.publicaciones) {
      const d = new Date(p.f);
      p.dia = diaMx(d);
      const partes = Object.fromEntries(partesHora.formatToParts(d).map((x) => [x.type, x.value]));
      p.hora = Number(partes.hour) % 24;
      p.dow = DOW[partes.weekday] ?? 0;
      p.cuenta = porId[p.c] || { nombre: '?', red: '' };
      const base = p.m.alcance || p.m.vistas;
      if (base && p.m.interacciones !== undefined) p.m.tasa = (p.m.interacciones / base) * 100;
    }
  }

  const nombreCuenta = (c) => `${c.nombre} · ${RED[c.red] || ''}`;
  // Todo se ve por cliente. Las cuentas sin cliente asignado forman su propio grupo.
  const claveCliente = (c) => c.cliente || '_sin';
  function gruposClientes() {
    const m = new Map();
    for (const c of datos?.cuentas || []) {
      const k = claveCliente(c);
      if (!m.has(k)) m.set(k, { id: k, nombre: c.cliente ? c.clienteNombre || 'Cliente' : 'Sin cliente asignado', cuentas: [] });
      m.get(k).cuentas.push(c);
    }
    return [...m.values()].sort((a, b) => (a.id === '_sin') - (b.id === '_sin') || a.nombre.localeCompare(b.nombre, 'es'));
  }
  const cuentasVisibles = () => (datos?.cuentas || []).filter((c) => claveCliente(c) === est.cliente);
  const cuentasElegidas = () => { const v = cuentasVisibles(); return est.cuentas ? v.filter((c) => est.cuentas.includes(c.id)) : v; };
  function pubsDe([a, b]) {
    const ids = new Set(cuentasElegidas().map((c) => c.id));
    return datos.publicaciones.filter((p) => ids.has(p.c) && p.dia >= a && p.dia <= b);
  }
  const valor = (p, k) => (k === '_n' ? 1 : p.m[k] ?? null);

  // Serie diaria de una métrica de cuenta: { fecha: valor } sumando las cuentas elegidas.
  function serieCuenta(k, [a, b], ids = cuentasElegidas().map((c) => c.id)) {
    const lista = dias(a, b);
    const res = Object.fromEntries(lista.map((f) => [f, null]));
    if (k === 'publicaciones') {
      const set = new Set(ids);
      for (const p of datos.publicaciones) if (set.has(p.c) && p.dia in res) res[p.dia] = (res[p.dia] || 0) + 1;
      for (const f of lista) res[f] ??= 0;
      return res;
    }
    if (k === 'neto') {
      const n = serieCuenta('nuevos', [a, b], ids);
      const p = serieCuenta('perdidos', [a, b], ids);
      for (const f of lista) res[f] = n[f] === null && p[f] === null ? null : (n[f] || 0) - (p[f] || 0);
      return res;
    }
    const set = new Set(ids);
    if (k === 'seguidores') {
      // Último valor conocido de cada cuenta en cada día (se arrastra hacia adelante).
      for (const id of ids) {
        const filas = datos.diario.filter((d) => d[0] === id && d[2] === 'seguidores').sort((x, y) => (x[1] < y[1] ? -1 : 1));
        let i = 0;
        let ultimo = null;
        for (const f of lista) {
          while (i < filas.length && filas[i][1] <= f) ultimo = filas[i++][3];
          if (ultimo !== null) res[f] = (res[f] || 0) + ultimo;
        }
      }
      return res;
    }
    for (const [c, f, m, v] of datos.diario) if (m === k && set.has(c) && f in res) res[f] = (res[f] || 0) + v;
    return res;
  }

  // Serie diaria de una métrica de publicaciones por fecha de publicación.
  function seriePublicaciones(k, rango, pubs = pubsDe(rango)) {
    const res = Object.fromEntries(dias(...rango).map((f) => [f, null]));
    const grupos = {};
    for (const p of pubs) (grupos[p.dia] ||= []).push(valor(p, k));
    for (const [f, vals] of Object.entries(grupos)) if (f in res) res[f] = estadistico(vals, calcPorDefecto(k));
    return res;
  }

  function serie(id, rango, ids) {
    const [tipo, k] = id.split(':');
    return tipo === 'd' ? serieCuenta(k, rango, ids) : seriePublicaciones(k, rango, ids ? pubsDe(rango).filter((p) => ids.includes(p.c)) : undefined);
  }
  const nombreMetrica = (id) => { const [t, k] = id.split(':'); return (t === 'd' ? MD : MP)[k]?.n || k; };
  const formatoMetrica = (id) => { const [t, k] = id.split(':'); return t === 'p' ? fmtDe(k) : undefined; };

  function agrupar(obj, modo, k) {
    const f = Object.keys(obj);
    if (modo === 'dia') return { etiquetas: f.map(fechaCorta), claves: f, valores: f.map((x) => obj[x]) };
    const grupos = new Map();
    for (const x of f) {
      const g = modo === 'semana' ? lunes(x) : x.slice(0, 7);
      if (!grupos.has(g)) grupos.set(g, []);
      grupos.get(g).push(obj[x]);
    }
    const ultimo = k === 'd:seguidores';
    const promedio = k.startsWith('p:') && (MP[k.slice(2)] || {}).prom;
    const claves = [...grupos.keys()];
    return {
      claves,
      etiquetas: claves.map((g) => (modo === 'semana' ? `Sem. ${fechaCorta(g)}` : `${MESES[Number(g.slice(5)) - 1]} ${g.slice(2, 4)}`)),
      valores: claves.map((g) => { const v = grupos.get(g).filter((x) => x !== null); return !v.length ? null : ultimo ? v.at(-1) : promedio ? v.reduce((a, b) => a + b, 0) / v.length : v.reduce((a, b) => a + b, 0); }),
    };
  }

  // ---------- Gráficas (SVG) ----------
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.hidden = true;
  document.body.appendChild(tip);
  function mostrarTip(html, x, y) {
    tip.innerHTML = html;
    tip.hidden = false;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    tip.style.left = `${Math.min(window.innerWidth - w - 8, Math.max(8, x + 14))}px`;
    tip.style.top = `${y - h - 12 < 8 ? y + 16 : y - h - 12}px`;
  }
  document.addEventListener('pointerover', (e) => {
    const t = e.target.closest?.('[data-tip]');
    if (t) mostrarTip(t.dataset.tip, e.clientX, e.clientY);
  });
  document.addEventListener('pointermove', (e) => {
    const t = e.target.closest?.('[data-tip]');
    if (!t) { tip.hidden = true; $$('.cruz', document).forEach((c) => c.setAttribute('opacity', '0')); return; }
    mostrarTip(t.dataset.tip, e.clientX, e.clientY);
    const cruz = t.closest('svg')?.querySelector('.cruz');
    if (cruz && t.dataset.x) { cruz.setAttribute('x1', t.dataset.x); cruz.setAttribute('x2', t.dataset.x); cruz.setAttribute('opacity', '1'); }
  });

  function escala(max, min = 0) {
    if (max === min) max = min + 1;
    const paso0 = (max - min) / 4;
    const mag = 10 ** Math.floor(Math.log10(paso0));
    const paso = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= paso0);
    const lo = Math.floor(min / paso) * paso;
    const hi = Math.ceil(max / paso) * paso;
    const ticks = [];
    for (let v = lo; v <= hi + paso / 2; v += paso) ticks.push(Math.round(v * 1e6) / 1e6);
    return { lo, hi, ticks };
  }
  const filaTip = (color, nombre, v, f, punteada) => `<span class="tip-fila"><i class="tip-color${punteada ? ' punteada' : ''}" data-c="${color}"></i>${esc(nombre)}<b>${fmt(v, f)}</b></span>`;
  // Colorea las muestras del tooltip (sin style="" por la CSP).
  new MutationObserver(() => tip.querySelectorAll('[data-c]').forEach((i) => { i.style.background = i.dataset.c; })).observe(tip, { childList: true });

  // cfg: { tipo: 'linea'|'area'|'barras'|'apiladas'|'barrasH'|'dona'|'calor'|'dispersion', etiquetas, series:[{nombre,color,valores,punteada}], f, alto }
  function dibujar(cont, cfg) {
    cont.classList.add('grafica');
    const ancho = Math.max(280, cont.clientWidth || 600);
    const t = cfg.tipo;
    let html = '';
    if (t === 'dona') html = dona(cfg, ancho);
    else if (t === 'barrasH') html = barrasH(cfg, ancho);
    else if (t === 'calor') html = calor(cfg, ancho);
    else if (t === 'dispersion') html = dispersion(cfg, ancho);
    else html = cartesiana(cfg, ancho);
    const leyenda = cfg.series && cfg.series.length > 1 && t !== 'dona' && t !== 'calor'
      ? `<div class="leyenda">${cfg.series.map((s) => `<span><i class="muestra${s.punteada ? ' punteada' : ''}" data-c="${s.color}"></i>${esc(s.nombre)}</span>`).join('')}</div>` : '';
    cont.innerHTML = (cfg.vacio ? `<p class="vacio">${esc(cfg.vacio)}</p>` : html) + leyenda;
    cont.querySelectorAll('[data-c]').forEach((i) => { i.style.background = i.dataset.c; i.style.borderColor = i.dataset.c; });
  }

  function cartesiana(cfg, W) {
    const H = cfg.alto || 280;
    const m = { t: 14, r: 14, b: 34, l: 56 };
    const n = cfg.etiquetas.length;
    if (!n) return '<p class="vacio">Sin datos en este periodo.</p>';
    const apilar = cfg.tipo === 'apiladas';
    const vals = apilar ? cfg.etiquetas.map((_, i) => cfg.series.reduce((a, s) => a + Math.max(0, s.valores[i] || 0), 0)) : cfg.series.flatMap((s) => s.valores).filter((v) => v !== null);
    if (!vals.length || vals.every((v) => v === null)) return '<p class="vacio">Sin datos en este periodo.</p>';
    const minimo = Math.min(0, ...vals);
    const { lo, hi, ticks } = escala(Math.max(...vals, 0), minimo);
    const iw = W - m.l - m.r;
    const ih = H - m.t - m.b;
    const y = (v) => m.t + ih - ((v - lo) / (hi - lo)) * ih;
    const banda = iw / n;
    const x = (i) => m.l + banda * i + banda / 2;
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(cfg.titulo || 'Gráfica')}">`;
    for (const tk of ticks) s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(tk)}" y2="${y(tk)}" class="rejilla${tk === 0 ? ' cero' : ''}"/><text x="${m.l - 8}" y="${y(tk) + 4}" class="eje" text-anchor="end">${fmt(tk, cfg.f, true)}</text>`;
    const cada = Math.ceil(n / Math.max(1, Math.floor(iw / 64)));
    cfg.etiquetas.forEach((e, i) => { if (i % cada === 0) s += `<text x="${x(i)}" y="${H - 12}" class="eje" text-anchor="middle">${esc(e)}</text>`; });
    if (cfg.tipo === 'barras' || apilar) {
      const grupos = apilar ? 1 : cfg.series.length;
      const bw = Math.max(2, Math.min(36, (banda * 0.72) / grupos - 2));
      cfg.etiquetas.forEach((_, i) => {
        let base = 0;
        cfg.series.forEach((se, j) => {
          const v = se.valores[i];
          if (v === null || v === undefined) return;
          const x0 = apilar ? x(i) - bw / 2 : x(i) - (grupos * (bw + 2)) / 2 + j * (bw + 2) + 1;
          const y0 = apilar ? y(base + Math.max(0, v)) : y(Math.max(0, v));
          const y1 = apilar ? y(base) : y(Math.min(0, v));
          const alto = Math.max(1, y1 - y0 - (apilar ? 2 : 0));
          s += `<path d="${barraRedonda(x0, y0, bw, alto, v >= 0 ? 'arriba' : 'abajo')}" fill="${se.color}"${se.punteada ? ' fill-opacity=".35"' : ''}/>`;
          if (apilar) base += Math.max(0, v);
        });
      });
    } else {
      cfg.series.forEach((se) => {
        let d = '';
        let abierto = false;
        se.valores.forEach((v, i) => {
          if (v === null || v === undefined) { abierto = false; return; }
          d += `${abierto ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
          abierto = true;
        });
        if (cfg.tipo === 'area' && !se.punteada) {
          const pts = se.valores.map((v, i) => [i, v]).filter(([, v]) => v !== null && v !== undefined);
          if (pts.length > 1) s += `<path d="M${x(pts[0][0])},${y(Math.max(lo, 0))}${pts.map(([i, v]) => `L${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')}L${x(pts.at(-1)[0])},${y(Math.max(lo, 0))}Z" fill="${se.color}" fill-opacity=".12"/>`;
        }
        s += `<path d="${d}" fill="none" stroke="${se.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"${se.punteada ? ' stroke-dasharray="5 4"' : ''}/>`;
        if (n <= 40) se.valores.forEach((v, i) => { if (v !== null && v !== undefined && !se.punteada) s += `<circle cx="${x(i)}" cy="${y(v)}" r="3.2" fill="${se.color}" stroke="#fff" stroke-width="2"/>`; });
      });
      s += `<line class="cruz" x1="0" x2="0" y1="${m.t}" y2="${m.t + ih}" opacity="0"/>`;
    }
    // Zonas de hover (más grandes que la marca).
    cfg.etiquetas.forEach((e, i) => {
      const filas = cfg.series.map((se) => (se.valores[i] === null || se.valores[i] === undefined ? '' : filaTip(se.color, se.nombre + (se.etiquetas ? ` (${se.etiquetas[i]})` : ''), se.valores[i], cfg.f, se.punteada))).join('');
      if (filas) s += `<rect x="${m.l + banda * i}" y="${m.t}" width="${banda}" height="${ih}" fill="transparent" data-x="${x(i)}" data-tip="${esc(`<strong>${esc(cfg.etiquetasLargas?.[i] || e)}</strong>${filas}`)}"/>`;
    });
    return `${s}</svg>`;
  }

  function barraRedonda(x, y, w, h, lado) {
    const r = Math.min(4, w / 2, h);
    if (lado === 'arriba') return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
    return `M${x},${y}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w - r}Q${x + w},${y + h} ${x + w},${y + h - r}V${y}Z`;
  }

  function barrasH(cfg, W) {
    const n = cfg.etiquetas.length;
    if (!n) return '<p class="vacio">Sin datos.</p>';
    const fila = cfg.series.length > 1 ? 14 * cfg.series.length + 14 : 30;
    const H = n * fila + 10;
    const etiq = Math.min(190, Math.max(80, W * 0.32));
    const max = Math.max(...cfg.series.flatMap((s) => s.valores).filter((v) => v !== null), 0) || 1;
    const iw = W - etiq - 70;
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(cfg.titulo || 'Gráfica de barras')}">`;
    cfg.etiquetas.forEach((e, i) => {
      const y0 = i * fila + 6;
      const letras = Math.max(6, Math.floor((etiq - 14) / 6.2));
      s += `<text x="${etiq - 10}" y="${y0 + fila / 2}" class="eje" text-anchor="end"><title>${esc(e)}</title>${esc(String(e).length > letras ? `${String(e).slice(0, letras - 1)}…` : e)}</text>`;
      cfg.series.forEach((se, j) => {
        const v = se.valores[i];
        const h = cfg.series.length > 1 ? 12 : 16;
        const yy = y0 + (cfg.series.length > 1 ? j * 14 + 4 : (fila - h) / 2 - 1);
        const w = v ? Math.max(2, (Math.max(0, v) / max) * iw) : 0;
        if (w) s += `<path d="M${etiq},${yy}H${etiq + w - Math.min(4, w)}Q${etiq + w},${yy} ${etiq + w},${yy + Math.min(4, w)}V${yy + h - Math.min(4, w)}Q${etiq + w},${yy + h} ${etiq + w - Math.min(4, w)},${yy + h}H${etiq}Z" fill="${(se.colores && se.colores[i]) || se.color}"/>`;
        if (cfg.series.length === 1 || j === 0) s += `<text x="${etiq + w + 6}" y="${yy + h / 2 + 4}" class="valor">${fmt(v, cfg.f, true)}</text>`;
      });
      const filas = cfg.series.map((se) => filaTip((se.colores && se.colores[i]) || se.color, se.nombre, se.valores[i], cfg.f, se.punteada)).join('');
      s += `<rect x="0" y="${y0}" width="${W}" height="${fila}" fill="transparent" data-tip="${esc(`<strong>${esc(e)}</strong>${filas}${cfg.notas?.[i] ? `<span class="tip-nota">${esc(cfg.notas[i])}</span>` : ''}`)}"/>`;
    });
    return `${s}</svg>`;
  }

  function dona(cfg, W) {
    const se = cfg.series[0];
    const total = se.valores.reduce((a, b) => a + Math.max(0, b || 0), 0);
    if (!total) return '<p class="vacio">Sin datos.</p>';
    const D = Math.min(220, W * 0.5);
    const R = D / 2;
    const r = R * 0.62;
    let ang = -Math.PI / 2;
    let s = `<div class="dona"><svg viewBox="0 0 ${D} ${D}" width="${D}" height="${D}" role="img" aria-label="${esc(cfg.titulo || 'Gráfica de dona')}">`;
    se.valores.forEach((v, i) => {
      if (!v || v <= 0) return;
      const a = (v / total) * Math.PI * 2;
      const a2 = ang + a;
      const p = (rr, an) => `${R + rr * Math.cos(an)},${R + rr * Math.sin(an)}`;
      const grande = a > Math.PI ? 1 : 0;
      const d = a >= Math.PI * 2 - 0.001
        ? `M${R},${R - R}A${R},${R} 0 1 1 ${R - 0.01},${0}L${R - 0.01},${R - r}A${r},${r} 0 1 0 ${R},${R - r}Z`
        : `M${p(R, ang)}A${R},${R} 0 ${grande} 1 ${p(R, a2)}L${p(r, a2)}A${r},${r} 0 ${grande} 0 ${p(r, ang)}Z`;
      s += `<path d="${d}" fill="${se.colores[i]}" stroke="#fff" stroke-width="2" data-tip="${esc(`<strong>${esc(cfg.etiquetas[i])}</strong>${filaTip(se.colores[i], se.nombre, v, cfg.f)}<span class="tip-nota">${nf1.format((v / total) * 100)} % del total</span>`)}"/>`;
      ang = a2;
    });
    s += `<text x="${R}" y="${R - 2}" text-anchor="middle" class="dona-total">${fmt(total, cfg.f, true)}</text><text x="${R}" y="${R + 16}" text-anchor="middle" class="eje">total</text></svg><ul class="dona-leyenda">`;
    se.valores.forEach((v, i) => { s += `<li><i class="muestra" data-c="${se.colores[i]}"></i>${esc(cfg.etiquetas[i])}<b>${fmt(v, cfg.f, true)}</b><small>${total ? nf1.format((Math.max(0, v || 0) / total) * 100) : 0} %</small></li>`; });
    return `${s}</ul></div>`;
  }

  // Mapa de calor día × hora: un solo tono, claro → oscuro.
  function tono(t) {
    const a = [243, 230, 222];
    const b = [122, 61, 28];
    return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;
  }
  function calor(cfg, W) {
    const filas = cfg.filas.length;
    const cols = cfg.columnas.length;
    const izq = 40;
    const celda = Math.max(10, Math.min(34, (W - izq - 4) / cols));
    const H = filas * (celda + 2) + 24;
    const vals = cfg.matriz.flat().filter((v) => v !== null);
    const max = Math.max(...vals, 0);
    const min = Math.min(...vals, max);
    let s = `<svg viewBox="0 0 ${izq + cols * (celda + 2)} ${H}" width="${izq + cols * (celda + 2)}" height="${H}" role="img" aria-label="Mapa de calor por día y hora">`;
    cfg.filas.forEach((f, i) => {
      s += `<text x="${izq - 8}" y="${i * (celda + 2) + celda / 2 + 4}" class="eje" text-anchor="end">${f}</text>`;
      cfg.columnas.forEach((c, j) => {
        const v = cfg.matriz[i][j];
        const color = v === null ? '#F1EEE9' : tono(max === min ? 0.6 : 0.12 + (0.88 * (v - min)) / (max - min));
        s += `<rect x="${izq + j * (celda + 2)}" y="${i * (celda + 2)}" width="${celda}" height="${celda}" rx="4" fill="${color}" data-tip="${esc(`<strong>${f} · ${c}:00</strong>${v === null ? '<span class="tip-nota">Sin publicaciones</span>' : `<span class="tip-fila">${esc(cfg.nombre)}<b>${fmt(v, cfg.f)}</b></span><span class="tip-nota">${cfg.conteo[i][j]} publicación(es)</span>`}`)}"/>`;
      });
    });
    cfg.columnas.forEach((c, j) => { if (j % 3 === 0) s += `<text x="${izq + j * (celda + 2) + celda / 2}" y="${H - 6}" class="eje" text-anchor="middle">${c}h</text>`; });
    return `${s}</svg><div class="escala-calor"><span>Menos</span><i></i><span>Más</span></div>`;
  }

  function dispersion(cfg, W) {
    const H = cfg.alto || 320;
    const m = { t: 14, r: 18, b: 40, l: 60 };
    const pts = cfg.puntos.filter((p) => p.x !== null && p.y !== null);
    if (!pts.length) return '<p class="vacio">Sin publicaciones con ambas métricas.</p>';
    const ex = escala(Math.max(...pts.map((p) => p.x)), Math.min(0, ...pts.map((p) => p.x)));
    const ey = escala(Math.max(...pts.map((p) => p.y)), Math.min(0, ...pts.map((p) => p.y)));
    const iw = W - m.l - m.r;
    const ih = H - m.t - m.b;
    const x = (v) => m.l + ((v - ex.lo) / (ex.hi - ex.lo)) * iw;
    const y = (v) => m.t + ih - ((v - ey.lo) / (ey.hi - ey.lo)) * ih;
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Gráfica de dispersión">`;
    for (const tk of ey.ticks) s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(tk)}" y2="${y(tk)}" class="rejilla"/><text x="${m.l - 8}" y="${y(tk) + 4}" class="eje" text-anchor="end">${fmt(tk, cfg.fy, true)}</text>`;
    for (const tk of ex.ticks) s += `<text x="${x(tk)}" y="${H - 20}" class="eje" text-anchor="middle">${fmt(tk, cfg.fx, true)}</text>`;
    s += `<text x="${m.l + iw / 2}" y="${H - 4}" class="eje titulo-eje" text-anchor="middle">${esc(cfg.nx)} →</text>`;
    for (const p of pts) s += `<circle cx="${x(p.x)}" cy="${y(p.y)}" r="5" fill="${p.color}" fill-opacity=".8" stroke="#fff" stroke-width="2" data-tip="${esc(`<strong>${esc(p.etiqueta)}</strong><span class="tip-fila">${esc(cfg.nx)}<b>${fmt(p.x, cfg.fx)}</b></span><span class="tip-fila">${esc(cfg.ny)}<b>${fmt(p.y, cfg.fy)}</b></span>`)}"${p.id ? ` data-abrir="${esc(p.id)}"` : ''}/>`;
    return `${s}</svg>`;
  }

  // Tabla equivalente a una gráfica (accesible y copiable).
  function tablaDe(cfg, primera = '') {
    if (cfg.tipo === 'dispersion') return `<table class="tabla-datos"><thead><tr><th>Publicación</th><th>${esc(cfg.nx)}</th><th>${esc(cfg.ny)}</th></tr></thead><tbody>${cfg.puntos.map((p) => `<tr><td>${esc(p.etiqueta)}</td><td class="num">${fmt(p.x, cfg.fx)}</td><td class="num">${fmt(p.y, cfg.fy)}</td></tr>`).join('')}</tbody></table>`;
    return `<table class="tabla-datos"><thead><tr><th>${esc(primera)}</th>${cfg.series.map((s) => `<th class="num">${esc(s.nombre)}</th>`).join('')}</tr></thead><tbody>${cfg.etiquetas.map((e, i) => `<tr><td>${esc(cfg.etiquetasLargas?.[i] || e)}</td>${cfg.series.map((s) => `<td class="num">${fmt(s.valores[i], cfg.f)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  function csvDe(tabla) {
    return [...tabla.querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => `"${c.textContent.replace(/"/g, '""').trim()}"`).join(',')).join('\n');
  }
  function descargar(nombre, texto) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`﻿${texto}`], { type: 'text/csv;charset=utf-8' }));
    a.download = nombre;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // Tarjeta de gráfica con selector de vista (gráfica/tabla) y descarga.
  function pintarTarjeta(id, cfg, { primera = '', vista = 'grafica' } = {}) {
    const caja = document.getElementById(id);
    if (!caja) return;
    caja.dataset.vista = vista;
    if (vista === 'tabla' || cfg.tipo === 'tabla') {
      caja.innerHTML = `<div class="tabla-desliza">${tablaDe({ ...cfg, tipo: cfg.tipo === 'tabla' ? 'barras' : cfg.tipo }, primera)}</div>`;
    } else dibujar(caja, cfg);
    caja._cfg = cfg;
    caja._primera = primera;
  }

  // ---------- Opciones de selects ----------
  const opciones = (obj, sel) => Object.entries(obj).map(([k, v]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(typeof v === 'string' ? v : v.n)}</option>`).join('');
  function opcionesMetricas(sel, { cuenta = true, pub = true } = {}) {
    let s = '';
    if (cuenta) s += `<optgroup label="De la cuenta (por día)">${Object.entries(MD).map(([k, v]) => `<option value="d:${k}"${`d:${k}` === sel ? ' selected' : ''}>${esc(v.n)}</option>`).join('')}</optgroup>`;
    if (pub) s += `<optgroup label="De las publicaciones (por fecha de publicación)">${Object.entries(MP).map(([k, v]) => `<option value="p:${k}"${`p:${k}` === sel ? ' selected' : ''}>${esc(v.n)}</option>`).join('')}</optgroup>`;
    return s;
  }

  // ---------- Marco de la página ----------
  function marco() {
    const vis = datos.cuentas;
    const grupos = gruposClientes();
    const actual = grupos.find((g) => g.id === est.cliente);
    const elegidas = new Set(cuentasElegidas().map((c) => c.id));
    const [a, b] = rangoActual();
    const comp = rangoComparacion([a, b]);
    const ultima = vis.map((c) => c.sincronizado).filter(Boolean).sort().at(-1);
    const errores = vis.filter((c) => c.error);
    raiz.innerHTML = `
<header class="est-cabeza">
  <div><p class="est-cliente">Estadísticas del cliente</p><h1>${esc(actual?.nombre || 'Estadísticas')}</h1><p class="nota">${fechaLarga(a)} – ${fechaLarga(b)}${comp ? ` · comparado con ${fechaLarga(comp[0])} – ${fechaLarga(comp[1])}` : ''}</p></div>
  <div class="est-sinc"><small>${ultima ? `Datos actualizados: ${new Date(ultima).toLocaleString('es-MX', { timeZone: ZONA, dateStyle: 'medium', timeStyle: 'short' })}` : 'Aún no se han traído datos'}</small>
  <button type="button" class="boton terciario" data-accion="elegir-cliente">Cambiar cliente</button>
  <button type="button" class="boton secundario chico" data-accion="sincronizar">${vis.some((c) => c.actualizando) ? 'Actualizando…' : 'Actualizar datos'}</button></div>
</header>
${errores.length ? `<p class="aviso">${errores.map((c) => `<strong>${esc(c.nombre)}:</strong> ${esc(c.error)}`).join('<br>')} <a href="${BASE}/conexiones/">Ir a Conexiones</a></p>` : ''}
${datos.aviso ? `<p class="aviso">${esc(datos.aviso)}</p>` : ''}
<div class="filtros" role="group" aria-label="Filtros">
  <label>Cliente<select data-f="cliente">${grupos.map((g) => `<option value="${esc(g.id)}"${g.id === est.cliente ? ' selected' : ''}>${esc(g.nombre)}</option>`).join('')}</select></label>
  <details class="multi"><summary>Cuentas <b>${elegidas.size}/${cuentasVisibles().length}</b></summary><div class="multi-lista">
    ${cuentasVisibles().map((c) => `<label class="check"><input type="checkbox" data-cuenta="${esc(c.id)}"${elegidas.has(c.id) ? ' checked' : ''}><i class="punto-red ${c.red}"></i>${esc(c.nombre)} <small>${RED[c.red] || ''}</small></label>`).join('')}
    <button type="button" class="boton terciario" data-accion="todas">Todas</button></div></details>
  <label>Periodo<select data-f="periodo">${opciones({ 7: 'Últimos 7 días', 28: 'Últimos 28 días', 90: 'Últimos 90 días', 180: 'Últimos 6 meses', mes: 'Este mes', mesPasado: 'Mes pasado', anio: 'Este año', custom: 'Personalizado…' }, est.periodo)}</select></label>
  <span class="fechas"${est.periodo === 'custom' ? '' : ' hidden'}><input type="date" data-f="desde" value="${a}" max="${HOY}" aria-label="Desde"> – <input type="date" data-f="hasta" value="${b}" max="${HOY}" aria-label="Hasta"></span>
  <label>Comparar con<select data-f="comparar">${opciones({ anterior: 'Periodo anterior', anio: 'Mismo periodo del año pasado', no: 'No comparar' }, est.comparar)}</select></label>
</div>
<nav class="pestanas-est" role="tablist">${Object.entries({ resumen: 'Resumen', publicaciones: 'Publicaciones', audiencia: 'Audiencia y comparativa', horarios: 'Mejores horarios', explorar: 'Explorador', campanas: 'Campañas', web: 'Sitio web' }).map(([k, v]) => `<button type="button" role="tab" data-pestana="${k}" aria-selected="${est.pestana === k}">${v}</button>`).join('')}</nav>
<div id="vista"></div>
<aside class="detalle" id="detalle" hidden aria-label="Detalle de la publicación"></aside>`;
  }

  function sinCuentas() {
    raiz.innerHTML = `<header class="est-cabeza"><div><h1>Estadísticas</h1></div></header>
<section class="tarjeta-est vacia"><h2>Conecta tus cuentas para empezar</h2>
<p>Las estadísticas se traen directo de Facebook, Instagram, YouTube y TikTok, así que incluyen <strong>todo</strong> lo publicado: lo que sale de Postiz y lo que subes desde el celular u otra herramienta.</p>
<p><a class="boton" href="${BASE}/conexiones/">Ir a Conexiones</a></p></section>`;
  }

  // ---------- Pestaña: Resumen ----------
  const KPIS = [
    { id: 'd:seguidores', n: 'Seguidores', calc: 'ultimo' },
    { id: 'd:nuevos', n: 'Seguidores nuevos' },
    { id: 'd:alcance', n: 'Alcance', alterno: 'p:alcance' },
    { id: 'd:vistas', n: 'Vistas', alterno: 'p:vistas' },
    { id: 'p:interacciones', n: 'Interacciones' },
    { id: 'p:tasa', n: 'Tasa de interacción', calc: 'promedio' },
    { id: 'd:publicaciones', n: 'Publicaciones' },
    { id: 'd:visitas_perfil', n: 'Visitas al perfil', alterno: 'p:visitas_perfil' },
  ];
  function totalKpi(k, rango) {
    const usar = (id) => {
      const s = Object.values(serie(id, rango));
      const v = s.filter((x) => x !== null);
      if (!v.length) return null;
      if (k.calc === 'ultimo') return v.at(-1);
      if (id.startsWith('p:')) return estadistico(pubsDe(rango).map((p) => valor(p, id.slice(2))), k.calc || 'suma');
      return v.reduce((a, b) => a + b, 0);
    };
    const v = usar(k.id);
    return v === null && k.alterno ? usar(k.alterno) : v;
  }

  function resumen() {
    const r = rangoActual();
    const c = rangoComparacion(r);
    const ev = est.evo;
    const top = est.top;
    $('#vista').innerHTML = `
<section class="kpis">${KPIS.map((k) => {
      const a = totalKpi(k, r);
      const b = c ? totalKpi(k, c) : null;
      const d = k.calc === 'ultimo' && a !== null && b !== null ? a - b : null;
      const ch = cambio(a, b);
      return `<button type="button" class="kpi${ev.metrica === k.id ? ' activo' : ''}" data-kpi="${k.id}" title="Ver su evolución">
  <span class="kpi-nombre">${esc(k.n)}</span><strong>${fmt(a, formatoMetrica(k.id), true)}</strong>
  ${ch === null ? '<span class="kpi-cambio">—</span>' : `<span class="kpi-cambio ${ch >= 0 ? 'sube' : 'baja'}">${ch >= 0 ? '▲' : '▼'} ${nf1.format(Math.abs(ch))} %${d !== null ? ` (${d >= 0 ? '+' : ''}${fmt(d)})` : ''}</span>`}
  <span class="kpi-mini" data-spark="${k.id}"></span></button>`;
    }).join('')}</section>
<section class="tarjeta-est">
  <div class="tarjeta-cabeza"><h2>Evolución</h2>
  <div class="controles">
    <label>Métrica<select data-evo="metrica">${opcionesMetricas(ev.metrica)}</select></label>
    <label>Desglosar por<select data-evo="desglose">${opciones({ nada: 'Nada (total)', red: 'Red social', cuenta: 'Cuenta' }, ev.desglose)}</select></label>
    <label>Agrupar<select data-evo="agrupar">${opciones({ dia: 'Por día', semana: 'Por semana', mes: 'Por mes' }, ev.agrupar)}</select></label>
    <div class="segmentado" role="group" aria-label="Tipo de gráfica">${Object.entries({ linea: 'Línea', area: 'Área', barras: 'Barras', apiladas: 'Apiladas', tabla: 'Tabla' }).map(([k, v]) => `<button type="button" data-evo-tipo="${k}" aria-pressed="${(ev.vista === 'tabla' ? 'tabla' : ev.tipo) === k}">${v}</button>`).join('')}</div>
    <label class="check"><input type="checkbox" data-evo="comp"${ev.comp ? ' checked' : ''}${c ? '' : ' disabled'}> Mostrar comparación</label>
    <button type="button" class="boton terciario" data-csv="g-evo">Descargar CSV</button>
  </div></div>
  <div id="g-evo"></div>
</section>
<div class="rejilla-des">${['formato', 'red', 'pilar', 'origen'].map((d) => {
      const o = est.des[d];
      return `<section class="tarjeta-est"><div class="tarjeta-cabeza"><h3>Por ${DIMENSIONES[d].toLowerCase()}</h3>
  <div class="controles"><select data-des="${d}" data-k="m" aria-label="Métrica">${opciones(MP, o.m)}<option value="_n"${o.m === '_n' ? ' selected' : ''}>Cantidad de publicaciones</option></select>
  <select data-des="${d}" data-k="c" aria-label="Cálculo">${opciones({ suma: 'Suma', promedio: 'Promedio', mediana: 'Mediana' }, o.c)}</select>
  <select data-des="${d}" data-k="v" aria-label="Vista">${opciones({ barrasH: 'Barras', dona: 'Dona', tabla: 'Tabla' }, o.v)}</select></div></div>
  <div id="g-des-${d}"></div></section>`;
    }).join('')}</div>
<section class="tarjeta-est">
  <div class="tarjeta-cabeza"><h2>Mejores publicaciones</h2><div class="controles"><label>Ordenar por<select data-top>${opciones(MP, top)}</select></label>
  <button type="button" class="boton terciario" data-pestana="publicaciones">Ver todas</button></div></div>
  <div class="top-pubs">${tarjetasPub(pubsDe(r).filter((p) => valor(p, top) !== null).sort((x, y) => valor(y, top) - valor(x, top)).slice(0, 6), top)}</div>
</section>`;
    // Mini gráficas de los KPI.
    for (const el of $$('[data-spark]')) {
      const k = KPIS.find((x) => x.id === el.dataset.spark);
      let s = serie(k.id, r);
      if (Object.values(s).every((v) => v === null) && k.alterno) s = serie(k.alterno, r);
      el.innerHTML = sparkline(Object.values(s));
    }
    graficaEvolucion();
    for (const d of ['formato', 'red', 'pilar', 'origen']) graficaDesglose(d);
  }

  function sparkline(vals) {
    const v = vals.map((x) => (x === null ? null : x));
    const nums = v.filter((x) => x !== null);
    if (nums.length < 2) return '';
    const max = Math.max(...nums);
    const min = Math.min(...nums);
    const W = 120;
    const H = 30;
    let d = '';
    let abierto = false;
    v.forEach((x, i) => {
      if (x === null) { abierto = false; return; }
      d += `${abierto ? 'L' : 'M'}${((i / (v.length - 1)) * W).toFixed(1)},${(H - 3 - ((x - min) / (max - min || 1)) * (H - 6)).toFixed(1)}`;
      abierto = true;
    });
    return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><path d="${d}" fill="none" stroke="#A85C32" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
  }

  function graficaEvolucion() {
    const ev = est.evo;
    const r = rangoActual();
    const c = rangoComparacion(r);
    const nombre = nombreMetrica(ev.metrica);
    const f = formatoMetrica(ev.metrica);
    const series = [];
    let base;
    if (ev.desglose === 'nada') {
      base = agrupar(serie(ev.metrica, r), ev.agrupar, ev.metrica);
      series.push({ nombre: `${nombre} (actual)`, color: PALETA[0], valores: base.valores });
    } else {
      const grupos = new Map();
      for (const cu of cuentasElegidas().filter((x) => SOCIALES.has(x.red))) {
        const g = ev.desglose === 'red' ? cu.red : cu.id;
        if (!grupos.has(g)) grupos.set(g, { nombre: ev.desglose === 'red' ? RED[cu.red] : nombreCuenta(cu), ids: [], red: cu.red });
        grupos.get(g).ids.push(cu.id);
      }
      [...grupos.values()].slice(0, 7).forEach((g, i) => {
        const a = agrupar(serie(ev.metrica, r, g.ids), ev.agrupar, ev.metrica);
        base ||= a;
        series.push({ nombre: g.nombre, color: ev.desglose === 'red' ? COLOR_RED[g.red] || PALETA[i] : PALETA[i], valores: a.valores });
      });
      base ||= agrupar(serie(ev.metrica, r), ev.agrupar, ev.metrica);
    }
    if (c && ev.comp && ev.desglose === 'nada') {
      const b = agrupar(serie(ev.metrica, c), ev.agrupar, ev.metrica);
      const vals = base.valores.map((_, i) => b.valores[i] ?? null);
      series.push({ nombre: `${nombre} (comparación)`, color: GRIS, valores: vals, punteada: true, etiquetas: base.valores.map((_, i) => (b.claves[i] ? fechaCorta(b.claves[i]) : '')) });
    }
    const tipo = ev.tipo === 'apiladas' && series.length < 2 ? 'barras' : ev.tipo;
    const sinDatos = series.every((s) => s.valores.every((v) => v === null));
    pintarTarjeta('g-evo', {
      tipo, etiquetas: base.etiquetas, etiquetasLargas: ev.agrupar === 'dia' ? base.claves.map(fechaLarga) : undefined, series, f, titulo: `Evolución de ${nombre}`,
      vacio: sinDatos ? `No hay datos de «${nombre}» en este periodo. Algunas redes no entregan todas las métricas.` : '',
    }, { primera: 'Fecha', vista: ev.vista });
  }

  // Agrupa publicaciones por una dimensión y calcula la métrica.
  function etiquetaDim(p, dim) {
    switch (dim) {
      case 'red': return RED[p.cuenta.red] || p.cuenta.red;
      case 'cuenta': return nombreCuenta(p.cuenta);
      case 'cliente': return p.cuenta.clienteNombre || 'Sin cliente';
      case 'formato': return p.fo || 'Otro';
      case 'pilar': return p.pi || 'Sin pilar';
      case 'origen': return p.o === 'postiz' ? 'Desde Postiz' : 'Fuera de Postiz';
      case 'dow': return DIAS[p.dow];
      case 'hora': return `${String(p.hora).padStart(2, '0')}:00`;
      case 'semana': return lunes(p.dia);
      case 'mes': return p.dia.slice(0, 7);
      case 'periodo': return p._periodo || 'Actual';
      default: return '';
    }
  }
  const ORDEN_FIJO = { dow: (a, b) => DIAS.indexOf(a) - DIAS.indexOf(b), hora: (a, b) => (a < b ? -1 : 1), semana: (a, b) => (a < b ? -1 : 1), mes: (a, b) => (a < b ? -1 : 1), periodo: (a) => (a === 'Actual' ? -1 : 1) };
  const nombreGrupo = (g, dim) => (dim === 'semana' ? `Sem. ${fechaCorta(g)}` : dim === 'mes' ? `${MESES[Number(g.slice(5)) - 1]} ${g.slice(0, 4)}` : g);
  function colorGrupo(g, dim, i) {
    if (dim === 'red') return COLOR_RED[Object.keys(RED).find((k) => RED[k] === g)] || PALETA[i % 7];
    if (g === 'Otros' || g === 'Sin pilar') return OTROS;
    if (dim === 'periodo') return g === 'Actual' ? PALETA[0] : GRIS;
    return PALETA[i] || OTROS;
  }

  function agruparPubs(pubs, dim, metrica, calc, limite = 10) {
    const grupos = new Map();
    for (const p of pubs) {
      const g = etiquetaDim(p, dim);
      if (!grupos.has(g)) grupos.set(g, []);
      grupos.get(g).push(p);
    }
    let filas = [...grupos.entries()].map(([g, lista]) => ({ g, lista, v: estadistico(lista.map((p) => valor(p, metrica)), metrica === '_n' ? 'cantidad' : calc) }));
    if (ORDEN_FIJO[dim]) filas.sort((a, b) => ORDEN_FIJO[dim](a.g, b.g));
    else {
      filas.sort((a, b) => (b.v ?? -Infinity) - (a.v ?? -Infinity));
      if (filas.length > limite) {
        const resto = filas.slice(limite - 1).flatMap((f) => f.lista);
        filas = [...filas.slice(0, limite - 1), { g: 'Otros', lista: resto, v: estadistico(resto.map((p) => valor(p, metrica)), metrica === '_n' ? 'cantidad' : calc) }];
      }
    }
    return filas;
  }

  function graficaDesglose(dim) {
    const o = est.des[dim];
    const filas = agruparPubs(pubsDe(rangoActual()), dim, o.m, o.c, 7);
    const nombre = o.m === '_n' ? 'Publicaciones' : `${MP[o.m].n} (${CALCULOS[o.c].toLowerCase()})`;
    const colores = filas.map((f, i) => colorGrupo(f.g, dim, i));
    pintarTarjeta(`g-des-${dim}`, {
      tipo: o.v === 'tabla' ? 'tabla' : o.v, etiquetas: filas.map((f) => nombreGrupo(f.g, dim)),
      series: [{ nombre, color: PALETA[0], colores, valores: filas.map((f) => f.v) }],
      notas: filas.map((f) => `${f.lista.length} publicación(es)`), f: o.m === '_n' ? undefined : fmtDe(o.m),
      vacio: filas.length ? '' : 'Sin publicaciones en este periodo.',
    }, { primera: DIMENSIONES[dim] });
  }

  function miniatura(p, clase = '') {
    return p.mi ? `<img class="${clase}" src="${esc(p.mi)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-sin-foto>` : `<span class="${clase} sin-mini">${esc(p.fo || '')}</span>`;
  }
  function tarjetasPub(lista, k) {
    if (!lista.length) return '<p class="vacio">Sin publicaciones con esa métrica en el periodo.</p>';
    return lista.map((p) => `<button type="button" class="pub-tarjeta" data-abrir="${esc(p.c)}|${esc(p.id)}">
  ${miniatura(p, 'pub-mini')}
  <span class="pub-info"><span class="pub-meta"><i class="punto-red ${p.cuenta.red}"></i>${esc(p.cuenta.nombre)} · ${fechaCorta(p.dia)} · ${esc(p.fo)}</span>
  <span class="pub-texto">${esc(String(p.t || '(sin texto)').slice(0, 110))}</span>
  <span class="pub-cifras"><b>${fmt(valor(p, k), fmtDe(k), true)}</b> ${esc(MP[k]?.n || '')}${p.o === 'fuera' ? '<em class="sello">Fuera de Postiz</em>' : ''}</span></span></button>`).join('');
  }

  // ---------- Pestaña: Publicaciones ----------
  const COLUMNAS = { fecha: 'Fecha', cuenta: 'Cuenta', formato: 'Formato', pilar: 'Pilar', origen: 'Origen', ...Object.fromEntries(Object.entries(MP).map(([k, v]) => [k, v.n])) };
  function publicaciones() {
    const P = est.pubs;
    const todas = pubsDe(rangoActual());
    const valoresDe = (fn) => [...new Set(todas.map(fn).filter(Boolean))].sort();
    let lista = todas.filter((p) =>
      (!P.red || p.cuenta.red === P.red) && (!P.formato || p.fo === P.formato) && (!P.origen || p.o === P.origen) &&
      (!P.pilar || (p.pi || 'Sin pilar') === P.pilar) && (!P.buscar || String(p.t || '').toLowerCase().includes(P.buscar.toLowerCase())));
    const clave = (p) => (P.orden === 'f' ? p.f : P.orden === 'cuenta' ? p.cuenta.nombre : P.orden === 'formato' ? p.fo : P.orden === 'pilar' ? p.pi : P.orden === 'origen' ? p.o : valor(p, P.orden) ?? -Infinity);
    lista = lista.sort((a, b) => { const x = clave(a); const y = clave(b); return (x < y ? -1 : x > y ? 1 : 0) * P.dir; });
    const porPagina = 50;
    const paginas = Math.max(1, Math.ceil(lista.length / porPagina));
    P.pagina = Math.min(P.pagina, paginas - 1);
    const visibles = lista.slice(P.pagina * porPagina, (P.pagina + 1) * porPagina);
    const cols = P.cols.filter((c) => COLUMNAS[c]);
    const metricasCols = cols.filter((c) => MP[c]);
    const celda = (p, c) => {
      if (c === 'fecha') return `<td class="nowrap">${fechaCorta(p.dia)} <small>${String(p.hora).padStart(2, '0')}:00</small></td>`;
      if (c === 'cuenta') return `<td class="nowrap"><i class="punto-red ${p.cuenta.red}"></i>${esc(p.cuenta.nombre)}</td>`;
      if (c === 'formato') return `<td>${esc(p.fo)}</td>`;
      if (c === 'pilar') return `<td>${esc(p.pi || '—')}</td>`;
      if (c === 'origen') return `<td>${p.o === 'postiz' ? 'Postiz' : '<em class="sello">Fuera</em>'}</td>`;
      return `<td class="num">${fmt(valor(p, c), fmtDe(c))}</td>`;
    };
    const pie = metricasCols.length ? `<tfoot><tr><th colspan="${cols.length - metricasCols.length + 1}">Total / promedio (${lista.length})</th>${cols.filter((c) => MP[c]).map((c) => `<td class="num">${fmt(estadistico(lista.map((p) => valor(p, c)), calcPorDefecto(c)), fmtDe(c))}</td>`).join('')}</tr></tfoot>` : '';
    // Las columnas de métrica van al final en el pie: se reordenan las columnas para que coincidan.
    const orden = [...cols.filter((c) => !MP[c]), ...metricasCols];
    $('#vista').innerHTML = `
<section class="tarjeta-est">
  <div class="filtros-pubs">
    <input type="search" placeholder="Buscar en el texto…" value="${esc(P.buscar)}" data-p="buscar" aria-label="Buscar">
    <select data-p="red" aria-label="Red"><option value="">Todas las redes</option>${valoresDe((p) => p.cuenta.red).map((r) => `<option value="${r}"${r === P.red ? ' selected' : ''}>${RED[r]}</option>`).join('')}</select>
    <select data-p="formato" aria-label="Formato"><option value="">Todos los formatos</option>${valoresDe((p) => p.fo).map((r) => `<option${r === P.formato ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select>
    <select data-p="origen" aria-label="Origen"><option value="">Desde Postiz y fuera</option><option value="postiz"${P.origen === 'postiz' ? ' selected' : ''}>Solo desde Postiz</option><option value="fuera"${P.origen === 'fuera' ? ' selected' : ''}>Solo fuera de Postiz</option></select>
    <select data-p="pilar" aria-label="Pilar"><option value="">Todos los pilares</option>${valoresDe((p) => p.pi || 'Sin pilar').map((r) => `<option${r === P.pilar ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select>
    <details class="multi derecha"><summary>Columnas</summary><div class="multi-lista">${Object.entries(COLUMNAS).map(([k, v]) => `<label class="check"><input type="checkbox" data-col="${k}"${cols.includes(k) ? ' checked' : ''}>${esc(v)}</label>`).join('')}</div></details>
    <div class="segmentado" role="group" aria-label="Vista">${['tabla', 'cuadricula'].map((v) => `<button type="button" data-pvista="${v}" aria-pressed="${P.vista === v}">${v === 'tabla' ? 'Tabla' : 'Cuadrícula'}</button>`).join('')}</div>
    <button type="button" class="boton terciario" data-accion="csv-pubs">Descargar CSV</button>
  </div>
  <p class="nota">${lista.length} de ${todas.length} publicaciones · ${todas.filter((p) => p.o === 'fuera').length} se publicaron fuera de Postiz. Haz clic en una para ver su detalle.</p>
  ${P.vista === 'cuadricula' ? `<div class="cuadricula">${tarjetasPub(visibles, P.orden !== 'f' && MP[P.orden] ? P.orden : 'interacciones')}</div>` : `
  <div class="tabla-desliza"><table class="tabla-pubs" id="tabla-pubs"><thead><tr><th>Publicación</th>${orden.map((c) => `<th class="${MP[c] ? 'num ' : ''}ordenable" data-orden="${c === 'fecha' ? 'f' : c}" aria-sort="${(c === 'fecha' ? 'f' : c) === P.orden ? (P.dir > 0 ? 'ascending' : 'descending') : 'none'}" title="${esc(MP[c]?.d || 'Ordenar')}">${esc(COLUMNAS[c])}</th>`).join('')}</tr></thead>
  <tbody>${visibles.map((p) => `<tr data-abrir="${esc(p.c)}|${esc(p.id)}" tabindex="0"><td class="celda-pub">${miniatura(p, 'mini-tabla')}<span>${esc(String(p.t || '(sin texto)').slice(0, 80))}</span></td>${orden.map((c) => celda(p, c)).join('')}</tr>`).join('')}</tbody>
  ${pie.replace(`colspan="${cols.length - metricasCols.length + 1}"`, `colspan="${orden.length - metricasCols.length + 1}"`)}</table></div>`}
  ${paginas > 1 ? `<div class="paginacion"><button type="button" class="boton terciario" data-pag="-1"${P.pagina ? '' : ' disabled'}>← Anteriores</button><span>Página ${P.pagina + 1} de ${paginas}</span><button type="button" class="boton terciario" data-pag="1"${P.pagina < paginas - 1 ? '' : ' disabled'}>Siguientes →</button></div>` : ''}
</section>`;
    raiz._listaPubs = lista;
  }

  // ---------- Detalle de una publicación ----------
  async function abrirDetalle(clavePub) {
    const [c, id] = clavePub.split('|');
    const p = datos.publicaciones.find((x) => x.c === c && x.id === id);
    if (!p) return;
    const panel = $('#detalle');
    const deCuenta = pubsDe(rangoActual()).filter((x) => x.c === c);
    const filas = Object.keys(MP).filter((k) => valor(p, k) !== null).map((k) => {
      const prom = estadistico(deCuenta.map((x) => valor(x, k)), 'promedio');
      const idx = prom ? valor(p, k) / prom : null;
      return `<tr><th>${esc(MP[k].n)}</th><td class="num">${fmt(valor(p, k), fmtDe(k))}</td><td class="num"><small>${fmt(prom, fmtDe(k))}</small></td><td>${idx === null ? '' : `<span class="indice ${idx >= 1 ? 'sube' : 'baja'}">${idx >= 1 ? '▲' : '▼'} ${nf1.format(idx)}×</span>`}</td></tr>`;
    }).join('');
    panel.innerHTML = `<div class="detalle-cabeza"><strong><i class="punto-red ${p.cuenta.red}"></i>${esc(p.cuenta.nombre)}</strong><button type="button" class="cerrar" data-accion="cerrar" aria-label="Cerrar">×</button></div>
<div class="detalle-cuerpo">
  ${p.mi ? `<img class="detalle-img" src="${esc(p.mi)}" alt="" referrerpolicy="no-referrer" data-sin-foto>` : ''}
  <p class="pub-meta">${fechaLarga(p.dia)} · ${String(p.hora).padStart(2, '0')}:00 · ${esc(p.fo)} · ${p.o === 'postiz' ? 'Publicada desde Postiz' : 'Publicada fuera de Postiz'}${p.pi ? ` · Pilar: ${esc(p.pi)}` : ''}</p>
  <p class="detalle-texto">${esc(p.t || '(sin texto)')}</p>
  ${p.e ? `<p><a href="${esc(p.e)}" target="_blank" rel="noopener noreferrer">Abrir en ${RED[p.cuenta.red] || 'la red'} ↗</a></p>` : ''}
  <h3>Métricas</h3>
  <table class="tabla-datos"><thead><tr><th>Métrica</th><th class="num">Esta</th><th class="num">Promedio de la cuenta</th><th>vs. promedio</th></tr></thead><tbody>${filas}</tbody></table>
  <h3>Cómo fue creciendo</h3>
  <label>Métrica<select data-evol>${Object.keys(MP).filter((k) => valor(p, k) !== null).map((k) => `<option value="${k}">${esc(MP[k].n)}</option>`).join('')}</select></label>
  <div id="g-evol"><p class="nota">Cargando…</p></div>
</div>`;
    panel.hidden = false;
    panel.querySelector('[data-sin-foto]')?.addEventListener('error', (e) => e.target.remove());
    try {
      const r = await fetch(`${BASE}/estadisticas/evolucion?cuenta=${encodeURIComponent(c)}&id=${encodeURIComponent(id)}`);
      panel._puntos = (await r.json()).puntos || [];
    } catch { panel._puntos = []; }
    graficaEvol();
  }
  function graficaEvol() {
    const panel = $('#detalle');
    const k = panel.querySelector('[data-evol]')?.value;
    const pts = panel._puntos || [];
    const caja = panel.querySelector('#g-evol');
    if (!caja) return;
    if (pts.length < 2) { caja.innerHTML = '<p class="nota">Se guarda una foto de las métricas cada vez que se actualizan los datos; en unos días aquí verás cómo creció.</p>'; return; }
    dibujar(caja, { tipo: 'linea', etiquetas: pts.map((x) => fechaCorta(x.dia)), series: [{ nombre: MP[k]?.n || k, color: PALETA[1], valores: pts.map((x) => x[k] ?? null) }], f: fmtDe(k), alto: 200 });
  }

  // ---------- Pestaña: Audiencia y comparativa ----------
  function audiencia() {
    const r = rangoActual();
    const c = rangoComparacion(r);
    const cuentas = cuentasElegidas().filter((x) => SOCIALES.has(x.red));
    const filas = cuentas.map((cu) => {
      const ids = [cu.id];
      const seg = Object.values(serieCuenta('seguidores', r, ids)).filter((v) => v !== null);
      const pubs = pubsDe(r).filter((p) => p.c === cu.id);
      const pubsB = c ? pubsDe(c).filter((p) => p.c === cu.id) : [];
      const suma = (k, rr = r) => { const v = Object.values(serieCuenta(k, rr, ids)).filter((x) => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) : null; };
      return {
        cu, inicio: seg[0] ?? null, fin: seg.at(-1) ?? null, nuevos: suma('nuevos'), alcance: suma('alcance') ?? estadistico(pubs.map((p) => valor(p, 'alcance')), 'suma'),
        pubs: pubs.length, pubsB: pubsB.length, inter: estadistico(pubs.map((p) => valor(p, 'interacciones')), 'suma'), interB: c ? estadistico(pubsB.map((p) => valor(p, 'interacciones')), 'suma') : null,
        tasa: estadistico(pubs.map((p) => valor(p, 'tasa')), 'promedio'), fuera: pubs.filter((p) => p.o === 'fuera').length,
      };
    });
    $('#vista').innerHTML = `
<div class="rejilla-2">
  <section class="tarjeta-est"><div class="tarjeta-cabeza"><h2>Seguidores</h2></div><div id="g-seg"></div></section>
  <section class="tarjeta-est"><div class="tarjeta-cabeza"><h2>Nuevos y perdidos</h2></div><div id="g-np"></div></section>
  <section class="tarjeta-est"><div class="tarjeta-cabeza"><h2>Alcance de la cuenta</h2></div><div id="g-alc"></div></section>
  <section class="tarjeta-est"><div class="tarjeta-cabeza"><h2>Visitas al perfil y clics al sitio</h2></div><div id="g-vis"></div></section>
</div>
<section class="tarjeta-est"><div class="tarjeta-cabeza"><h2>Comparativa de cuentas</h2><div class="controles"><button type="button" class="boton terciario" data-csv-tabla="tabla-comp">Descargar CSV</button></div></div>
<div class="tabla-desliza"><table class="tabla-datos" id="tabla-comp"><thead><tr><th>Cuenta</th><th class="num">Seguidores al inicio</th><th class="num">Al final</th><th class="num">Crecimiento</th><th class="num">Seguidores nuevos</th><th class="num">Alcance</th><th class="num">Publicaciones</th><th class="num">Fuera de Postiz</th><th class="num">Interacciones</th><th class="num">Tasa promedio</th></tr></thead>
<tbody>${filas.map((f) => { const cr = f.inicio !== null && f.fin !== null ? f.fin - f.inicio : null; const pc = cambio(f.fin, f.inicio); const ci = cambio(f.inter, f.interB); return `<tr><td class="nowrap"><i class="punto-red ${f.cu.red}"></i>${esc(nombreCuenta(f.cu))}</td><td class="num">${fmt(f.inicio)}</td><td class="num">${fmt(f.fin)}</td><td class="num">${cr === null ? '—' : `${cr >= 0 ? '+' : ''}${fmt(cr)} <small>(${pc === null ? '—' : `${nf1.format(pc)} %`})</small>`}</td><td class="num">${fmt(f.nuevos)}</td><td class="num">${fmt(f.alcance)}</td><td class="num">${f.pubs}${c ? ` <small>(antes ${f.pubsB})</small>` : ''}</td><td class="num">${f.fuera}</td><td class="num">${fmt(f.inter)}${ci === null ? '' : ` <small class="${ci >= 0 ? 'sube' : 'baja'}">${ci >= 0 ? '▲' : '▼'}${nf1.format(Math.abs(ci))} %</small>`}</td><td class="num">${fmt(f.tasa, 'pct')}</td></tr>`; }).join('')}</tbody></table></div>
<p class="nota">«Seguidores al inicio» depende de desde cuándo está conectada la cuenta: la herramienta guarda la cifra cada día a partir de la conexión.</p></section>`;
    const porRed = (k) => {
      const grupos = new Map();
      for (const cu of cuentas) { if (!grupos.has(cu.id)) grupos.set(cu.id, cu); }
      return [...grupos.values()].slice(0, 7).map((cu, i) => ({ nombre: nombreCuenta(cu), color: cuentas.length <= 3 ? COLOR_RED[cu.red] || PALETA[i] : PALETA[i], valores: Object.values(serieCuenta(k, r, [cu.id])) }));
    };
    const etiquetas = dias(...r).map(fechaCorta);
    const largas = dias(...r).map(fechaLarga);
    const vac = (s) => (s.every((x) => x.valores.every((v) => v === null)) ? 'Esta red todavía no entrega este dato o aún no hay días guardados.' : '');
    const seg = porRed('seguidores');
    dibujar($('#g-seg'), { tipo: 'linea', etiquetas, etiquetasLargas: largas, series: seg, vacio: vac(seg) });
    const np = [
      { nombre: 'Nuevos', color: PALETA[2], valores: Object.values(serieCuenta('nuevos', r)) },
      { nombre: 'Dejaron de seguir', color: PALETA[0], valores: Object.values(serieCuenta('perdidos', r)) },
    ];
    dibujar($('#g-np'), { tipo: 'barras', etiquetas, etiquetasLargas: largas, series: np, vacio: vac(np) });
    const alc = porRed('alcance');
    dibujar($('#g-alc'), { tipo: 'area', etiquetas, etiquetasLargas: largas, series: alc, vacio: vac(alc) });
    const vis = [
      { nombre: 'Visitas al perfil', color: PALETA[3], valores: Object.values(serieCuenta('visitas_perfil', r)) },
      { nombre: 'Clics al sitio web', color: PALETA[1], valores: Object.values(serieCuenta('clics', r)) },
    ];
    dibujar($('#g-vis'), { tipo: 'linea', etiquetas, etiquetasLargas: largas, series: vis, vacio: vac(vis) });
  }

  // ---------- Pestaña: Mejores horarios ----------
  function horarios() {
    const k = est.hor.metrica;
    const pubs = pubsDe(rangoActual());
    const calc = k === '_n' ? 'cantidad' : calcPorDefecto(k) === 'suma' ? 'promedio' : 'promedio';
    const matriz = DIAS.map(() => Array(24).fill(null));
    const conteo = DIAS.map(() => Array(24).fill(0));
    const celdas = DIAS.map(() => Array.from({ length: 24 }, () => []));
    for (const p of pubs) celdas[p.dow][p.hora].push(valor(p, k));
    celdas.forEach((fila, i) => fila.forEach((vals, j) => { conteo[i][j] = vals.length; matriz[i][j] = vals.length ? estadistico(vals, calc) : null; }));
    const nombre = k === '_n' ? 'Publicaciones' : `${MP[k].n} (promedio)`;
    $('#vista').innerHTML = `
<section class="tarjeta-est"><div class="tarjeta-cabeza"><h2>¿Cuándo funciona mejor?</h2>
  <div class="controles"><label>Medir con<select data-hor>${opciones(MP, k)}<option value="_n"${k === '_n' ? ' selected' : ''}>Cantidad de publicaciones</option></select></label></div></div>
  <p class="nota">Cada cuadro es un día y una hora (hora del centro de México). Más oscuro = mejor resultado promedio de lo publicado a esa hora. ${pubs.length < 30 ? `<strong>Con ${pubs.length} publicaciones el patrón todavía es poco confiable;</strong> amplía el periodo.` : `Basado en ${pubs.length} publicaciones.`}</p>
  <div id="g-calor" class="desliza-x"></div></section>
<div class="rejilla-2">
  <section class="tarjeta-est"><div class="tarjeta-cabeza"><h3>Por día de la semana</h3></div><div id="g-dow"></div></section>
  <section class="tarjeta-est"><div class="tarjeta-cabeza"><h3>Por hora</h3></div><div id="g-hora"></div></section>
</div>`;
    dibujar($('#g-calor'), { tipo: 'calor', filas: DIAS, columnas: Array.from({ length: 24 }, (_, i) => i), matriz, conteo, nombre, f: k === '_n' ? undefined : fmtDe(k) });
    const dow = DIAS.map((_, i) => estadistico(pubs.filter((p) => p.dow === i).map((p) => valor(p, k)), calc));
    dibujar($('#g-dow'), { tipo: 'barras', etiquetas: DIAS, series: [{ nombre, color: PALETA[0], valores: dow }], f: k === '_n' ? undefined : fmtDe(k), alto: 220 });
    const horas = Array.from({ length: 24 }, (_, h) => estadistico(pubs.filter((p) => p.hora === h).map((p) => valor(p, k)), calc));
    dibujar($('#g-hora'), { tipo: 'barras', etiquetas: Array.from({ length: 24 }, (_, h) => `${h}h`), series: [{ nombre, color: PALETA[1], valores: horas.map((v) => (v === null ? null : v)) }], f: k === '_n' ? undefined : fmtDe(k), alto: 220 });
  }

  // ---------- Pestaña: Explorador ----------
  function explorar() {
    const X = est.exp;
    $('#vista').innerHTML = `
<section class="tarjeta-est">
  <div class="tarjeta-cabeza"><h2>Explorador</h2><p class="nota">Arma tu propia gráfica o tabla: elige cómo agrupar, qué medir y cómo verlo.</p></div>
  <div class="constructor">
    <label>Agrupar por<select data-x="dim">${opciones(DIMENSIONES, X.dim)}</select></label>
    <label>Comparar / separar por<select data-x="dim2"><option value="">Nada</option>${opciones(DIMENSIONES, X.dim2)}</select></label>
    <label>Métrica<select data-x="metrica">${opciones(MP, X.metrica)}</select></label>
    <label>Cálculo<select data-x="calc">${opciones(CALCULOS, X.calc)}</select></label>
    <label>Ver como<select data-x="vista">${opciones({ barras: 'Columnas', barrasH: 'Barras horizontales', apiladas: 'Columnas apiladas', linea: 'Línea', dona: 'Dona', tabla: 'Tabla', dispersion: 'Dispersión (dos métricas)' }, X.vista)}</select></label>
    ${X.vista === 'dispersion' ? `<label>Eje horizontal<select data-x="x">${opciones(MP, X.x)}</select></label><label>Eje vertical<select data-x="y">${opciones(MP, X.y)}</select></label>` : ''}
    <button type="button" class="boton terciario" data-csv="g-exp">Descargar CSV</button>
  </div>
  <div id="g-exp"></div>
  <details class="ayuda"><summary>Ideas de preguntas</summary><ul>
    <li><b>¿Qué formato engancha más?</b> Agrupar por Formato · Tasa de interacción · Promedio.</li>
    <li><b>¿Lo de fuera de Postiz rinde igual?</b> Agrupar por Origen · separar por Red · Alcance · Promedio.</li>
    <li><b>¿Mejoró este mes contra el anterior?</b> Agrupar por Formato · separar por Periodo · Interacciones · Suma.</li>
    <li><b>¿Qué pilar cumple su objetivo?</b> Agrupar por Pilar · Guardados (si busca que les sirva) · Promedio.</li>
    <li><b>¿Más alcance trae más interacción?</b> Ver como Dispersión · Alcance contra Interacciones.</li>
  </ul></details>
</section>`;
    graficaExplorar();
  }
  function graficaExplorar() {
    const X = est.exp;
    const r = rangoActual();
    const c = rangoComparacion(r);
    let pubs = pubsDe(r).map((p) => ({ ...p, _periodo: 'Actual' }));
    if ((X.dim === 'periodo' || X.dim2 === 'periodo') && c) pubs = pubs.concat(pubsDe(c).map((p) => ({ ...p, _periodo: 'Comparación' })));
    const f = X.calc === 'cantidad' ? undefined : fmtDe(X.metrica);
    if (X.vista === 'dispersion') {
      const grupos = [...new Set(pubs.map((p) => etiquetaDim(p, X.dim)))];
      pintarTarjeta('g-exp', {
        tipo: 'dispersion', nx: MP[X.x].n, ny: MP[X.y].n, fx: fmtDe(X.x), fy: fmtDe(X.y),
        puntos: pubs.map((p) => ({ x: valor(p, X.x), y: valor(p, X.y), etiqueta: `${p.cuenta.nombre} · ${fechaCorta(p.dia)} · ${String(p.t || '').slice(0, 40)}`, color: colorGrupo(etiquetaDim(p, X.dim), X.dim, grupos.indexOf(etiquetaDim(p, X.dim))), id: `${p.c}|${p.id}` })),
      });
      return;
    }
    const filas = agruparPubs(pubs, X.dim, X.metrica, X.calc, 12);
    const nombre = `${MP[X.metrica].n} (${CALCULOS[X.calc].toLowerCase()})`;
    let series;
    if (X.dim2 && X.dim2 !== X.dim) {
      const segundos = agruparPubs(pubs, X.dim2, X.metrica, X.calc, 7).map((s) => s.g);
      series = segundos.map((g2, i) => ({
        nombre: nombreGrupo(g2, X.dim2), color: colorGrupo(g2, X.dim2, i),
        valores: filas.map((fi) => { const sub = fi.lista.filter((p) => (segundos.includes(etiquetaDim(p, X.dim2)) ? etiquetaDim(p, X.dim2) : 'Otros') === g2); return sub.length ? estadistico(sub.map((p) => valor(p, X.metrica)), X.calc) : null; }),
      }));
    } else series = [{ nombre, color: PALETA[0], colores: filas.map((fi, i) => colorGrupo(fi.g, X.dim, i)), valores: filas.map((fi) => fi.v) }];
    const tipo = X.vista === 'dona' && series.length > 1 ? 'barras' : X.vista;
    pintarTarjeta('g-exp', {
      tipo, etiquetas: filas.map((fi) => nombreGrupo(fi.g, X.dim)), series, f, titulo: nombre,
      notas: filas.map((fi) => `${fi.lista.length} publicación(es)`), vacio: filas.length ? '' : 'Sin publicaciones en este periodo.',
    }, { primera: DIMENSIONES[X.dim] });
  }

  // ---------- Elegir cliente ----------
  function selectorClientes(grupos) {
    raiz.innerHTML = `<header class="est-cabeza"><div><h1>Estadísticas</h1><p class="nota">Elige un cliente para ver sus redes sociales, campañas y sitio web.</p></div></header>
<div class="clientes-est">${grupos.map((g) => {
      const redes = [...new Set(g.cuentas.map((c) => c.red))];
      return `<button type="button" class="cliente-est" data-cliente="${esc(g.id)}">
  <strong>${esc(g.nombre)}</strong>
  <span class="cliente-redes">${redes.map((r) => `<span class="chip-red"><i class="punto-red ${r}"></i>${esc(RED[r] || r)}</span>`).join('')}</span>
  <small>${g.cuentas.length} ${g.cuentas.length === 1 ? 'cuenta conectada' : 'cuentas conectadas'}</small></button>`;
    }).join('')}</div>
<p class="nota">¿Falta un cliente o una red? Conéctala en <a href="${BASE}/conexiones/">Conexiones</a> y asígnale el cliente.</p>`;
    escribirUrl();
  }

  function sinConexion(texto, boton) {
    $('#vista').innerHTML = `<section class="tarjeta-est vacia"><h2>${esc(texto)}</h2><p>Conéctala en Conexiones y asígnala a este cliente.</p><p><a class="boton" href="${BASE}/conexiones/">${esc(boton)}</a></p></section>`;
  }

  // Tabla ordenable genérica: filas = [{celdas:[{v, t, html}]}]
  function tablaOrdenable(id, encabezados, filas) {
    const o = raiz._orden?.[id] || { col: encabezados.findIndex((e) => e.num), dir: -1 };
    const orden = [...filas].sort((a, b) => {
      const x = a[o.col]?.v ?? -Infinity;
      const y = b[o.col]?.v ?? -Infinity;
      return (x < y ? -1 : x > y ? 1 : 0) * o.dir;
    });
    return `<div class="tabla-desliza"><table class="tabla-datos" id="${id}"><thead><tr>${encabezados.map((e, i) => `<th class="${e.num ? 'num ' : ''}ordenable" data-tabla="${id}" data-col="${i}" aria-sort="${o.col === i ? (o.dir > 0 ? 'ascending' : 'descending') : 'none'}"${e.d ? ` title="${esc(e.d)}"` : ''}>${esc(e.n)}</th>`).join('')}</tr></thead>
<tbody>${orden.map((f) => `<tr>${f.map((c, i) => `<td class="${encabezados[i].num ? 'num' : ''}">${c.html ?? esc(c.t ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  // ---------- Pestaña: Campañas (Meta Ads) ----------
  const MA = {
    inversion: { n: 'Inversión', f: 'mon' }, impresiones: { n: 'Impresiones' }, alcance: { n: 'Alcance (suma por día)', d: 'Meta cuenta personas distintas por día; sumar días puede contar a la misma persona más de una vez.' },
    clics_enlace: { n: 'Clics en el enlace' }, ctr: { n: 'CTR', f: 'pct', d: 'Clics en el enlace ÷ impresiones' }, cpc: { n: 'Costo por clic', f: 'mon' },
    cpm: { n: 'Costo por mil impresiones', f: 'mon' }, resultados: { n: 'Resultados', d: 'Lo que busca cada campaña según su objetivo: mensajes, clientes potenciales, clics, compras…' },
    costo_resultado: { n: 'Costo por resultado', f: 'mon' }, mensajes: { n: 'Conversaciones iniciadas' }, leads: { n: 'Clientes potenciales' }, compras: { n: 'Compras' },
    visitas_pagina: { n: 'Visitas a la página de destino' }, interacciones: { n: 'Interacciones' }, reproducciones: { n: 'Reproducciones de video' },
  };
  const NOMBRE_RESULTADO = { leads: 'clientes potenciales', mensajes: 'conversaciones', clics_enlace: 'clics', compras: 'compras', alcance: 'alcance', reproducciones: 'reproducciones', interacciones: 'interacciones' };
  const OBJETIVO = { OUTCOME_LEADS: 'Clientes potenciales', OUTCOME_ENGAGEMENT: 'Interacción', OUTCOME_TRAFFIC: 'Tráfico', OUTCOME_SALES: 'Ventas', OUTCOME_AWARENESS: 'Reconocimiento', OUTCOME_APP_PROMOTION: 'Promoción de app', MESSAGES: 'Mensajes', LINK_CLICKS: 'Tráfico', REACH: 'Alcance', LEAD_GENERATION: 'Clientes potenciales', CONVERSIONS: 'Conversiones', POST_ENGAGEMENT: 'Interacción', VIDEO_VIEWS: 'Reproducciones', BRAND_AWARENESS: 'Reconocimiento' };
  const ESTADO = { ACTIVE: 'Activa', PAUSED: 'Pausada', ARCHIVED: 'Archivada', DELETED: 'Borrada', CAMPAIGN_PAUSED: 'Pausada', IN_PROCESS: 'En proceso', WITH_ISSUES: 'Con problemas' };

  function sumarAnuncios(filas) {
    const t = {};
    for (const m of filas) for (const [k, v] of Object.entries(m)) if (typeof v === 'number') t[k] = (t[k] || 0) + v;
    t.ctr = t.impresiones ? ((t.clics_enlace || 0) / t.impresiones) * 100 : null;
    t.cpc = t.clics_enlace ? t.inversion / t.clics_enlace : null;
    t.cpm = t.impresiones ? (t.inversion / t.impresiones) * 1000 : null;
    t.costo_resultado = t.resultados ? t.inversion / t.resultados : null;
    return t;
  }
  function filasAnuncios([a, b], ids, campana) {
    const set = new Set(ids);
    return (datos.anuncios || []).filter((f) => set.has(f[0]) && f[2] >= a && f[2] <= b && (!campana || f[1] === campana));
  }

  function campanas() {
    const cuentas = cuentasElegidas().filter((c) => c.red === 'meta_ads');
    if (!cuentas.length) return sinConexion('Este cliente no tiene una cuenta publicitaria de Meta conectada', 'Conectar Meta Ads');
    const ids = cuentas.map((c) => c.id);
    const r = rangoActual();
    const c = rangoComparacion(r);
    const A = est.ads || (est.ads = leerLocal('ads', { metrica: 'inversion', agrupar: 'dia', tipo: 'barras', desglose: 'nada' }));
    const tot = sumarAnuncios(filasAnuncios(r, ids).map((f) => f[3]));
    const totB = c ? sumarAnuncios(filasAnuncios(c, ids).map((f) => f[3])) : {};
    const info = Object.fromEntries((datos.campanas || []).map((x) => [x.id, x]));
    const kpis = ['inversion', 'resultados', 'costo_resultado', 'clics_enlace', 'ctr', 'cpc', 'impresiones', 'cpm', 'mensajes', 'leads'];
    const porCampana = new Map();
    for (const f of filasAnuncios(r, ids)) {
      if (!porCampana.has(f[1])) porCampana.set(f[1], []);
      porCampana.get(f[1]).push(f[3]);
    }
    const filas = [...porCampana.entries()].map(([id, lista]) => {
      const t = sumarAnuncios(lista);
      const tipo = lista.find((m) => m.tipo_resultado)?.tipo_resultado;
      const i = info[id] || {};
      return [
        { v: i.nombre || id, t: i.nombre || id },
        { v: i.estado, t: ESTADO[i.estado] || i.estado || '—' },
        { v: i.objetivo, t: OBJETIVO[i.objetivo] || i.objetivo || '—' },
        { v: t.inversion, t: fmt(t.inversion, 'mon') },
        { v: t.resultados, html: `${fmt(t.resultados)} <small>${esc(NOMBRE_RESULTADO[tipo] || '')}</small>` },
        { v: t.costo_resultado, t: fmt(t.costo_resultado, 'mon') },
        { v: t.impresiones, t: fmt(t.impresiones) },
        { v: t.clics_enlace, t: fmt(t.clics_enlace) },
        { v: t.ctr, t: fmt(t.ctr, 'pct') },
        { v: t.cpc, t: fmt(t.cpc, 'mon') },
        { v: t.cpm, t: fmt(t.cpm, 'mon') },
        { v: t.mensajes, t: fmt(t.mensajes ?? null) },
        { v: t.leads, t: fmt(t.leads ?? null) },
      ];
    });
    $('#vista').innerHTML = `
<section class="kpis">${kpis.map((k) => {
      const ch = cambio(tot[k] ?? null, totB[k] ?? null);
      const malo = ['costo_resultado', 'cpc', 'cpm'].includes(k); // en costos, bajar es bueno
      return `<button type="button" class="kpi${A.metrica === k ? ' activo' : ''}" data-ads-kpi="${k}" title="${esc(MA[k].d || 'Ver su evolución')}">
  <span class="kpi-nombre">${esc(MA[k].n)}</span><strong>${fmt(tot[k] ?? null, MA[k].f, true)}</strong>
  ${ch === null ? '<span class="kpi-cambio">—</span>' : `<span class="kpi-cambio ${(ch >= 0) !== malo ? 'sube' : 'baja'}">${ch >= 0 ? '▲' : '▼'} ${nf1.format(Math.abs(ch))} %</span>`}</button>`;
    }).join('')}</section>
<section class="tarjeta-est"><div class="tarjeta-cabeza"><h2>Evolución de las campañas</h2>
  <div class="controles">
    <label>Métrica<select data-ads="metrica">${opciones(MA, A.metrica)}</select></label>
    <label>Desglosar por<select data-ads="desglose">${opciones({ nada: 'Total', campana: 'Campaña' }, A.desglose)}</select></label>
    <label>Agrupar<select data-ads="agrupar">${opciones({ dia: 'Por día', semana: 'Por semana', mes: 'Por mes' }, A.agrupar)}</select></label>
    <label>Ver como<select data-ads="tipo">${opciones({ barras: 'Columnas', linea: 'Línea', area: 'Área', apiladas: 'Apiladas', tabla: 'Tabla' }, A.tipo)}</select></label>
    <button type="button" class="boton terciario" data-csv="g-ads">Descargar CSV</button></div></div>
  <div id="g-ads"></div></section>
<div class="rejilla-2">
  <section class="tarjeta-est"><div class="tarjeta-cabeza"><h3>Inversión por campaña</h3></div><div id="g-ads-inv"></div></section>
  <section class="tarjeta-est"><div class="tarjeta-cabeza"><h3>Costo por resultado por campaña</h3></div><div id="g-ads-cpr"></div></section>
</div>
<section class="tarjeta-est"><div class="tarjeta-cabeza"><h2>Campañas</h2><div class="controles"><button type="button" class="boton terciario" data-csv-tabla="t-campanas">Descargar CSV</button></div></div>
${filas.length ? tablaOrdenable('t-campanas', [{ n: 'Campaña' }, { n: 'Estado' }, { n: 'Objetivo' }, { n: 'Inversión', num: 1 }, { n: 'Resultados', num: 1, d: MA.resultados.d }, { n: 'Costo por resultado', num: 1 }, { n: 'Impresiones', num: 1 }, { n: 'Clics en el enlace', num: 1 }, { n: 'CTR', num: 1 }, { n: 'CPC', num: 1 }, { n: 'CPM', num: 1 }, { n: 'Conversaciones', num: 1 }, { n: 'Clientes potenciales', num: 1 }], filas) : '<p class="vacio">No hubo campañas con gasto en este periodo.</p>'}
<p class="nota">Datos de Meta Ads por día. Se actualizan cada 6 horas; Meta puede ajustar las cifras de los últimos 3 días.</p></section>`;
    graficaAnuncios();
    const top = filas.filter((f) => f[3].v > 0).sort((a, b) => b[3].v - a[3].v).slice(0, 10);
    dibujar($('#g-ads-inv'), { tipo: 'barrasH', etiquetas: top.map((f) => f[0].t), series: [{ nombre: 'Inversión', color: PALETA[3], valores: top.map((f) => f[3].v) }], f: 'mon', vacio: top.length ? '' : 'Sin inversión en el periodo.' });
    const cpr = filas.filter((f) => f[5].v).sort((a, b) => a[5].v - b[5].v).slice(0, 10);
    dibujar($('#g-ads-cpr'), { tipo: 'barrasH', etiquetas: cpr.map((f) => f[0].t), series: [{ nombre: 'Costo por resultado', color: PALETA[0], valores: cpr.map((f) => f[5].v) }], f: 'mon', notas: cpr.map((f) => `${f[4].v} resultado(s)`), vacio: cpr.length ? '' : 'Sin resultados en el periodo.' });
  }

  function graficaAnuncios() {
    const A = est.ads;
    const ids = cuentasElegidas().filter((c) => c.red === 'meta_ads').map((c) => c.id);
    const r = rangoActual();
    const clave = (f) => (A.agrupar === 'semana' ? lunes(f) : A.agrupar === 'mes' ? f.slice(0, 7) : f);
    const claves = [...new Set(dias(...r).map(clave))];
    const etiquetas = claves.map((g) => (A.agrupar === 'semana' ? `Sem. ${fechaCorta(g)}` : A.agrupar === 'mes' ? `${MESES[Number(g.slice(5)) - 1]} ${g.slice(2, 4)}` : fechaCorta(g)));
    const serieDe = (campana) => {
      const g = new Map(claves.map((k) => [k, []]));
      for (const f of filasAnuncios(r, ids, campana)) g.get(clave(f[2]))?.push(f[3]);
      return claves.map((k) => (g.get(k).length ? sumarAnuncios(g.get(k))[A.metrica] ?? null : null));
    };
    let series;
    if (A.desglose === 'campana') {
      const inv = new Map();
      for (const f of filasAnuncios(r, ids)) inv.set(f[1], (inv.get(f[1]) || 0) + (f[3].inversion || 0));
      const info = Object.fromEntries((datos.campanas || []).map((x) => [x.id, x.nombre]));
      series = [...inv.entries()].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([id], i) => ({ nombre: info[id] || id, color: PALETA[i], valores: serieDe(id) }));
    } else series = [{ nombre: MA[A.metrica].n, color: PALETA[3], valores: serieDe() }];
    const tipo = A.tipo === 'apiladas' && series.length < 2 ? 'barras' : A.tipo;
    pintarTarjeta('g-ads', { tipo: tipo === 'tabla' ? 'barras' : tipo, etiquetas, series, f: MA[A.metrica].f, vacio: series.every((x) => x.valores.every((v) => v === null)) ? 'Sin datos de campañas en este periodo.' : '' }, { primera: 'Fecha', vista: tipo === 'tabla' ? 'tabla' : 'grafica' });
  }

  // ---------- Pestaña: Sitio web (GA4) ----------
  const MW = {
    sesiones: { n: 'Sesiones' }, usuarios: { n: 'Usuarios (suma por día)', d: 'GA4 cuenta usuarios distintos por día; sumar días puede repetir personas.' }, usuarios_nuevos: { n: 'Usuarios nuevos' },
    vistas_pagina: { n: 'Vistas de página' }, tasa_interaccion: { n: 'Tasa de interacción', f: 'pct', d: 'Sesiones con interacción ÷ sesiones' },
    duracion_promedio: { n: 'Duración promedio', f: 'seg' }, eventos_clave: { n: 'Eventos clave', d: 'Las conversiones que marcaste en GA4 (formularios, clics a WhatsApp, compras…)' },
    sociales: { n: 'Sesiones desde redes sociales', d: 'Canales «Organic Social» y «Paid Social» de GA4' },
  };
  const CANAL = { 'Organic Social': 'Redes sociales (orgánico)', 'Paid Social': 'Redes sociales (pagado)', 'Organic Search': 'Búsqueda orgánica', 'Paid Search': 'Búsqueda pagada', Direct: 'Directo', Referral: 'Otros sitios', Email: 'Correo', Unassigned: 'Sin asignar', Display: 'Display', 'Organic Video': 'Video orgánico', 'Paid Video': 'Video pagado', 'Cross-network': 'Varias redes (Google Ads)', 'Organic Shopping': 'Shopping orgánico', 'Paid Other': 'Otros pagados' };
  const esSocial = (canal) => canal === 'Organic Social' || canal === 'Paid Social';

  function totalesWeb(rango, ids) {
    const set = new Set(ids);
    const t = {};
    let dur = 0;
    for (const [c, f, k, v] of datos.diario) {
      if (!set.has(c) || f < rango[0] || f > rango[1]) continue;
      if (k === 'duracion_promedio') continue;
      t[k] = (t[k] || 0) + v;
    }
    for (const [c, f, k, v] of datos.diario) {
      if (set.has(c) && f >= rango[0] && f <= rango[1] && k === 'duracion_promedio') {
        const ses = datos.diario.find((x) => x[0] === c && x[1] === f && x[2] === 'sesiones')?.[3] || 0;
        dur += v * ses;
      }
    }
    t.tasa_interaccion = t.sesiones ? ((t.sesiones_comprometidas || 0) / t.sesiones) * 100 : null;
    t.duracion_promedio = t.sesiones ? dur / t.sesiones : null;
    t.sociales = (datos.web || []).filter((w) => set.has(w[0]) && w[1] >= rango[0] && w[1] <= rango[1] && esSocial(w[2])).reduce((a, w) => a + w[4], 0);
    return t;
  }

  function web() {
    const cuentas = cuentasElegidas().filter((c) => c.red === 'ga4');
    if (!cuentas.length) return sinConexion('Este cliente no tiene Google Analytics 4 conectado', 'Conectar Google Analytics 4');
    const ids = cuentas.map((c) => c.id);
    const r = rangoActual();
    const c = rangoComparacion(r);
    const W = est.webv || (est.webv = leerLocal('web', { metrica: 'sesiones', agrupar: 'dia', tipo: 'area', ver: 'canal' }));
    const t = totalesWeb(r, ids);
    const tB = c ? totalesWeb(c, ids) : {};
    const set = new Set(ids);
    const filasWeb = (datos.web || []).filter((w) => set.has(w[0]) && w[1] >= r[0] && w[1] <= r[1]);
    const agrupa = (fn) => {
      const m = new Map();
      for (const w of filasWeb) {
        const k = fn(w);
        const x = m.get(k) || { s: 0, u: 0, e: 0, canal: w[2] };
        x.s += w[4]; x.u += w[5]; x.e += w[6];
        m.set(k, x);
      }
      return [...m.entries()].sort((a, b) => b[1].s - a[1].s);
    };
    const canales = agrupa((w) => w[2]);
    const fuentes = agrupa((w) => `${w[3]}|${w[2]}`);
    const sociales = agrupa((w) => (esSocial(w[2]) ? w[3] : null)).filter(([k]) => k !== null);
    $('#vista').innerHTML = `
<section class="kpis">${Object.keys(MW).map((k) => {
      const ch = cambio(t[k] ?? null, tB[k] ?? null);
      return `<button type="button" class="kpi${W.metrica === k ? ' activo' : ''}" data-web-kpi="${k}" title="${esc(MW[k].d || 'Ver su evolución')}">
  <span class="kpi-nombre">${esc(MW[k].n)}</span><strong>${fmt(t[k] ?? null, MW[k].f, true)}</strong>
  ${ch === null ? '<span class="kpi-cambio">—</span>' : `<span class="kpi-cambio ${ch >= 0 ? 'sube' : 'baja'}">${ch >= 0 ? '▲' : '▼'} ${nf1.format(Math.abs(ch))} %</span>`}</button>`;
    }).join('')}</section>
<section class="tarjeta-est"><div class="tarjeta-cabeza"><h2>Evolución del sitio</h2>
  <div class="controles">
    <label>Métrica<select data-web="metrica">${opciones(Object.fromEntries(Object.entries(MW).filter(([k]) => !['tasa_interaccion', 'duracion_promedio'].includes(k))), W.metrica)}</select></label>
    <label>Agrupar<select data-web="agrupar">${opciones({ dia: 'Por día', semana: 'Por semana', mes: 'Por mes' }, W.agrupar)}</select></label>
    <label>Ver como<select data-web="tipo">${opciones({ area: 'Área', linea: 'Línea', barras: 'Columnas', tabla: 'Tabla' }, W.tipo)}</select></label>
    <button type="button" class="boton terciario" data-csv="g-web">Descargar CSV</button></div></div>
  <div id="g-web"></div></section>
<div class="rejilla-2">
  <section class="tarjeta-est"><div class="tarjeta-cabeza"><h3>¿De dónde llegan? (canales)</h3></div><div id="g-canales"></div></section>
  <section class="tarjeta-est"><div class="tarjeta-cabeza"><h3>Visitas desde cada red social</h3></div><div id="g-sociales"></div></section>
</div>
<section class="tarjeta-est"><div class="tarjeta-cabeza"><h2>Fuentes de tráfico</h2><div class="controles"><button type="button" class="boton terciario" data-csv-tabla="t-fuentes">Descargar CSV</button></div></div>
${fuentes.length ? tablaOrdenable('t-fuentes', [{ n: 'Fuente' }, { n: 'Canal' }, { n: 'Sesiones', num: 1 }, { n: 'Usuarios (suma por día)', num: 1 }, { n: 'Eventos clave', num: 1 }, { n: 'Eventos por sesión', num: 1 }],
      fuentes.slice(0, 200).map(([k, x]) => [{ v: k.split('|')[0], html: `${esc(k.split('|')[0])}${esSocial(x.canal) ? ' <em class="sello">Red social</em>' : ''}` }, { v: x.canal, t: CANAL[x.canal] || x.canal }, { v: x.s, t: fmt(x.s) }, { v: x.u, t: fmt(x.u) }, { v: x.e, t: fmt(x.e) }, { v: x.s ? x.e / x.s : null, t: x.s ? (x.e / x.s).toFixed(2) : '—' }])) : '<p class="vacio">Sin visitas en este periodo.</p>'}
</section>`;
    graficaWeb();
    dibujar($('#g-canales'), { tipo: 'barrasH', etiquetas: canales.slice(0, 8).map(([k]) => CANAL[k] || k), series: [{ nombre: 'Sesiones', color: PALETA[4], colores: canales.slice(0, 8).map(([k]) => (esSocial(k) ? PALETA[5] : PALETA[4])), valores: canales.slice(0, 8).map(([, x]) => x.s) }], notas: canales.slice(0, 8).map(([, x]) => `${fmt(x.e)} eventos clave`), vacio: canales.length ? '' : 'Sin datos.' });
    dibujar($('#g-sociales'), { tipo: 'barrasH', etiquetas: sociales.slice(0, 8).map(([k]) => k), series: [{ nombre: 'Sesiones', color: PALETA[5], valores: sociales.slice(0, 8).map(([, x]) => x.s) }], notas: sociales.slice(0, 8).map(([, x]) => `${fmt(x.e)} eventos clave`), vacio: sociales.length ? '' : 'Ninguna visita llegó desde redes sociales en este periodo.' });
  }

  function graficaWeb() {
    const W = est.webv;
    const ids = cuentasElegidas().filter((c) => c.red === 'ga4').map((c) => c.id);
    const r = rangoActual();
    const c = rangoComparacion(r);
    const serieW = (rango) => {
      if (W.metrica === 'sociales') {
        const res = Object.fromEntries(dias(...rango).map((f) => [f, null]));
        const set = new Set(ids);
        for (const w of datos.web || []) if (set.has(w[0]) && w[1] in res && esSocial(w[2])) res[w[1]] = (res[w[1]] || 0) + w[4];
        return res;
      }
      return serieCuenta(W.metrica, rango, ids);
    };
    const base = agrupar(serieW(r), W.agrupar, `d:${W.metrica}`);
    const series = [{ nombre: `${MW[W.metrica].n} (actual)`, color: PALETA[4], valores: base.valores }];
    if (c && est.evo.comp) {
      const b = agrupar(serieW(c), W.agrupar, `d:${W.metrica}`);
      series.push({ nombre: `${MW[W.metrica].n} (comparación)`, color: GRIS, punteada: true, valores: base.valores.map((_, i) => b.valores[i] ?? null) });
    }
    pintarTarjeta('g-web', { tipo: W.tipo === 'tabla' ? 'linea' : W.tipo, etiquetas: base.etiquetas, etiquetasLargas: W.agrupar === 'dia' ? base.claves.map(fechaLarga) : undefined, series, f: MW[W.metrica].f, vacio: series[0].valores.every((v) => v === null) ? 'Sin datos en este periodo.' : '' }, { primera: 'Fecha', vista: W.tipo === 'tabla' ? 'tabla' : 'grafica' });
  }

  // ---------- Pintar según la pestaña ----------
  function pintar() {
    if (!datos) return;
    if (!datos.cuentas.length) return sinCuentas();
    const grupos = gruposClientes();
    if (!grupos.some((g) => g.id === est.cliente)) {
      if (grupos.length === 1) est.cliente = grupos[0].id;
      else return selectorClientes(grupos);
    }
    const ads = cuentasVisibles().find((c) => c.red === 'meta_ads');
    try { moneda = new Intl.NumberFormat('es-MX', { style: 'currency', currency: (ads?.usuario || 'MXN').toUpperCase() }); } catch {}
    marco();
    ({ resumen, publicaciones, audiencia, horarios, explorar, campanas, web }[est.pestana] || resumen)();
    $$('img[data-sin-foto]').forEach((i) => i.addEventListener('error', () => i.replaceWith(Object.assign(document.createElement('span'), { className: `${i.className} sin-mini` }))));
    escribirUrl();
  }
  function repintarVista() {
    ({ resumen, publicaciones, audiencia, horarios, explorar, campanas, web }[est.pestana] || resumen)();
    $$('#vista img[data-sin-foto]').forEach((i) => i.addEventListener('error', () => i.replaceWith(Object.assign(document.createElement('span'), { className: `${i.className} sin-mini` }))));
  }

  // ---------- Eventos ----------
  raiz.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.f) {
      const k = t.dataset.f;
      if (k === 'desde' || k === 'hasta') { est.periodo = 'custom'; est[k] = t.value; const [a, b] = rangoActual(); est.desde = a; est.hasta = b; }
      else est[k] = t.value;
      if (k === 'cliente') est.cuentas = null;
      if (k === 'periodo' && t.value === 'custom') { const [a, b] = rangoActual(); est.desde ||= a; est.hasta ||= b; }
      try { await cargar(); } catch (err) { return error(err); }
      return pintar();
    }
    if (t.dataset.cuenta) {
      est.cuentas = $$('[data-cuenta]').filter((x) => x.checked).map((x) => x.dataset.cuenta);
      if (est.cuentas.length === cuentasVisibles().length) est.cuentas = null;
      const abierto = t.closest('details')?.open;
      pintar();
      if (abierto) $('.filtros details.multi').open = true;
      return;
    }
    if (t.dataset.evo) { est.evo[t.dataset.evo] = t.type === 'checkbox' ? t.checked : t.value; guardarLocal('evo', est.evo); return graficaEvolucion(); }
    if (t.dataset.des) { est.des[t.dataset.des][t.dataset.k] = t.value; guardarLocal('des', est.des); return graficaDesglose(t.dataset.des); }
    if (t.hasAttribute('data-top')) { est.top = t.value; guardarLocal('top', est.top); return repintarVista(); }
    if (t.dataset.p) { est.pubs[t.dataset.p] = t.value; est.pubs.pagina = 0; return repintarVista(); }
    if (t.dataset.col) {
      const cols = new Set(est.pubs.cols);
      t.checked ? cols.add(t.dataset.col) : cols.delete(t.dataset.col);
      est.pubs.cols = Object.keys(COLUMNAS).filter((k) => cols.has(k));
      guardarLocal('cols', est.pubs.cols);
      repintarVista();
      $('.filtros-pubs details.multi').open = true;
      return;
    }
    if (t.hasAttribute('data-hor')) { est.hor.metrica = t.value; guardarLocal('hor', est.hor); return repintarVista(); }
    if (t.dataset.x) { est.exp[t.dataset.x] = t.value; guardarLocal('exp', est.exp); if (t.dataset.x === 'vista') return repintarVista(); return graficaExplorar(); }
    if (t.hasAttribute('data-evol')) return graficaEvol();
    if (t.dataset.ads) { est.ads[t.dataset.ads] = t.value; guardarLocal('ads', est.ads); return graficaAnuncios(); }
    if (t.dataset.web) { est.webv[t.dataset.web] = t.value; guardarLocal('web', est.webv); return graficaWeb(); }
  });
  let buscarTemp;
  raiz.addEventListener('input', (e) => {
    if (e.target.dataset.p !== 'buscar') return;
    clearTimeout(buscarTemp);
    buscarTemp = setTimeout(() => {
      est.pubs.buscar = e.target.value;
      est.pubs.pagina = 0;
      const pos = e.target.selectionStart;
      repintarVista();
      const s = $('[data-p="buscar"]');
      s.focus();
      s.setSelectionRange(pos, pos);
    }, 250);
  });
  raiz.addEventListener('click', async (e) => {
    const t = e.target.closest('button, [data-abrir], th[data-orden], th[data-tabla]');
    if (!t) return;
    if (t.dataset.pestana) { est.pestana = t.dataset.pestana; return pintar(); }
    if (t.dataset.cliente) { est.cliente = t.dataset.cliente; est.cuentas = null; return pintar(); }
    if (t.dataset.adsKpi) { est.ads.metrica = t.dataset.adsKpi; guardarLocal('ads', est.ads); $$('.kpi').forEach((k) => k.classList.toggle('activo', k === t)); $('[data-ads="metrica"]').value = t.dataset.adsKpi; return graficaAnuncios(); }
    if (t.dataset.webKpi && t.dataset.webKpi !== 'tasa_interaccion' && t.dataset.webKpi !== 'duracion_promedio') { est.webv.metrica = t.dataset.webKpi; guardarLocal('web', est.webv); $$('.kpi').forEach((k) => k.classList.toggle('activo', k === t)); $('[data-web="metrica"]').value = t.dataset.webKpi; return graficaWeb(); }
    if (t.dataset.tabla) {
      raiz._orden ||= {};
      const o = raiz._orden[t.dataset.tabla] || {};
      const col = Number(t.dataset.col);
      raiz._orden[t.dataset.tabla] = { col, dir: o.col === col ? -(o.dir || -1) : -1 };
      return repintarVista();
    }
    if (t.dataset.accion === 'elegir-cliente') { est.cliente = ''; return selectorClientes(gruposClientes()); }
    if (t.dataset.kpi) { est.evo.metrica = t.dataset.kpi; guardarLocal('evo', est.evo); $$('.kpi').forEach((k) => k.classList.toggle('activo', k === t)); $('[data-evo="metrica"]').value = t.dataset.kpi; return graficaEvolucion(); }
    if (t.dataset.evoTipo) {
      if (t.dataset.evoTipo === 'tabla') est.evo.vista = 'tabla';
      else { est.evo.vista = 'grafica'; est.evo.tipo = t.dataset.evoTipo; }
      guardarLocal('evo', est.evo);
      $$('[data-evo-tipo]').forEach((b) => b.setAttribute('aria-pressed', String(b === t)));
      return graficaEvolucion();
    }
    if (t.dataset.orden) { const o = t.dataset.orden; est.pubs.dir = est.pubs.orden === o ? -est.pubs.dir : -1; est.pubs.orden = o; return repintarVista(); }
    if (t.dataset.pvista) { est.pubs.vista = t.dataset.pvista; guardarLocal('pubsVista', t.dataset.pvista); return repintarVista(); }
    if (t.dataset.pag) { est.pubs.pagina += Number(t.dataset.pag); repintarVista(); return $('.tabla-pubs, .cuadricula')?.scrollIntoView({ block: 'start' }); }
    if (t.dataset.abrir) return abrirDetalle(t.dataset.abrir);
    if (t.dataset.csv) {
      const caja = document.getElementById(t.dataset.csv);
      if (!caja?._cfg) return;
      const tmp = document.createElement('div');
      tmp.innerHTML = tablaDe(caja._cfg, caja._primera);
      return descargar(`estadisticas-${t.dataset.csv.replace('g-', '')}.csv`, csvDe(tmp));
    }
    if (t.dataset.csvTabla) return descargar('comparativa-cuentas.csv', csvDe(document.getElementById(t.dataset.csvTabla)));
    const a = t.dataset.accion;
    if (a === 'cerrar') { $('#detalle').hidden = true; return; }
    if (a === 'todas') { est.cuentas = null; return pintar(); }
    if (a === 'csv-pubs') {
      const cols = est.pubs.cols;
      const enc = ['Fecha', 'Hora', 'Cuenta', 'Red', 'Formato', 'Pilar', 'Origen', 'Texto', 'Enlace', ...Object.values(MP).map((m) => m.n)];
      const filas = (raiz._listaPubs || []).map((p) => [p.dia, `${p.hora}:00`, p.cuenta.nombre, RED[p.cuenta.red], p.fo, p.pi, p.o === 'postiz' ? 'Postiz' : 'Fuera de Postiz', String(p.t || '').replace(/\s+/g, ' '), p.e, ...Object.keys(MP).map((k) => valor(p, k) ?? '')]);
      void cols;
      return descargar('publicaciones.csv', [enc, ...filas].map((f) => f.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'));
    }
    if (a === 'sincronizar') {
      t.disabled = true;
      t.textContent = 'Actualizando…';
      await fetch(`${BASE}/conexiones/actualizar`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'id=todas' }).catch(() => {});
      t.textContent = 'Listo en unos minutos';
      setTimeout(async () => { clave = ''; try { await cargar(); pintar(); } catch {} }, 60000);
    }
  });
  raiz.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('tr[data-abrir]')) abrirDetalle(e.target.dataset.abrir);
    if (e.key === 'Escape') $('#detalle').hidden = true;
  });
  let ancho = window.innerWidth;
  window.addEventListener('resize', () => {
    if (Math.abs(window.innerWidth - ancho) < 40) return;
    ancho = window.innerWidth;
    clearTimeout(window._repintar);
    window._repintar = setTimeout(repintarVista, 200);
  });

  function error(err) {
    raiz.innerHTML = `<p class="aviso" role="alert">No se pudieron cargar las estadísticas: ${esc(err.message)}. <a href="">Reintentar</a></p>`;
  }

  cargar().then(pintar).catch(error);
})();
