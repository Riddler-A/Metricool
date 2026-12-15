// Conexión directa con Facebook, Instagram (vía página de Facebook) y YouTube.
// Trae TODAS las publicaciones de la cuenta, sin importar si salieron de Postiz, de la
// app de la red o de otra herramienta, con sus métricas, y las métricas diarias.
//
// Las redes cambian y retiran métricas seguido (Meta quitó "impresiones" en 2025-2026):
// por eso cada métrica se pide de forma tolerante; si una ya no existe se recuerda y se
// sigue con las demás.

const VERSION = process.env.GRAPH_VERSION || 'v24.0';
const GRAPH = process.env.GRAPH_BASE || `https://graph.facebook.com/${VERSION}`;
const FB_DIALOGO = `https://www.facebook.com/${VERSION}/dialog/oauth`;
const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token';
const YT = process.env.YOUTUBE_BASE || 'https://www.googleapis.com/youtube/v3';
const YTA = process.env.YOUTUBE_ANALYTICS_BASE || 'https://youtubeanalytics.googleapis.com/v2';
const TT_AUTH = 'https://www.tiktok.com/v2/auth/authorize/';
const TT = process.env.TIKTOK_BASE || 'https://open.tiktokapis.com/v2';

const PERMISOS_META = [
  'pages_show_list', 'pages_read_engagement', 'pages_read_user_content', 'read_insights',
  'business_management', 'instagram_basic', 'instagram_manage_insights',
];
const PERMISOS_TIKTOK = ['user.info.basic', 'user.info.profile', 'user.info.stats', 'video.list'];
const PERMISOS_ANUNCIOS = ['ads_read', 'business_management'];
const PERMISOS_GA4 = ['https://www.googleapis.com/auth/analytics.readonly'];
const PERMISOS_GOOGLE = ['https://www.googleapis.com/auth/youtube.readonly', 'https://www.googleapis.com/auth/yt-analytics.readonly'];

const config = () => ({
  publica: (process.env.URL_PUBLICA || '').replace(/\/$/, ''),
  metaId: process.env.FACEBOOK_APP_ID || '',
  metaSecreto: process.env.FACEBOOK_APP_SECRET || '',
  googleId: process.env.YOUTUBE_CLIENT_ID || '',
  googleSecreto: process.env.YOUTUBE_CLIENT_SECRET || '',
  tiktokId: process.env.TIKTOK_CLIENT_ID || '',
  tiktokSecreto: process.env.TIKTOK_CLIENT_SECRET || '',
});
const vuelta = (red) => `${config().publica}/reportes/conexiones/${red}/vuelta`;
const dia = (d) => new Date(d).toISOString().slice(0, 10);
const haceDias = (n) => dia(Date.now() - n * 86400000);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

class ErrorRed extends Error {
  constructor(mensaje, codigo, estado) {
    super(mensaje);
    this.codigo = codigo;
    this.estado = estado;
  }
}

async function pedirJson(url, opciones = {}) {
  const r = await fetch(url, { ...opciones, signal: AbortSignal.timeout(30000) });
  let j = {};
  try {
    j = await r.json();
  } catch {}
  if (!r.ok || j.error) {
    const e = j.error || {};
    const msg = typeof e === 'string' ? `${e}: ${j.error_description || ''}` : e.message || `Error ${r.status}`;
    throw new ErrorRed(msg, e.code ?? e.status, r.status);
  }
  return j;
}

// ---------- Inicio de sesión con cada red ----------

// auth_type=rerequest hace que Facebook vuelva a preguntar qué páginas compartir.
function urlMeta(estado, permisos = PERMISOS_META) {
  const c = config();
  if (!c.metaId || !c.metaSecreto) throw new Error('Faltan FACEBOOK_APP_ID y FACEBOOK_APP_SECRET en el servidor.');
  const q = new URLSearchParams({ client_id: c.metaId, redirect_uri: vuelta('meta'), state: estado, scope: permisos.join(','), response_type: 'code', auth_type: 'rerequest' });
  return `${FB_DIALOGO}?${q}`;
}

const urlAnuncios = (estado) => urlMeta(estado, PERMISOS_ANUNCIOS);

function urlGoogle(estado, permisos = PERMISOS_GOOGLE) {
  const c = config();
  if (!c.googleId || !c.googleSecreto) throw new Error('Faltan YOUTUBE_CLIENT_ID y YOUTUBE_CLIENT_SECRET en el servidor.');
  const q = new URLSearchParams({
    client_id: c.googleId, redirect_uri: vuelta('google'), response_type: 'code', state: estado,
    scope: permisos.join(' '), access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true',
  });
  return `${GOOGLE_AUTH}?${q}`;
}

// Devuelve las páginas de Facebook y cuentas de Instagram que la persona autorizó, con su
// permiso de página (no vence mientras la persona siga siendo admin de la página).
const urlGa4 = (estado) => urlGoogle(estado, PERMISOS_GA4);

async function tokenMetaLargo(codigo) {
  const c = config();
  const corto = await pedirJson(`${GRAPH}/oauth/access_token?${new URLSearchParams({ client_id: c.metaId, client_secret: c.metaSecreto, redirect_uri: vuelta('meta'), code: codigo })}`);
  return pedirJson(`${GRAPH}/oauth/access_token?${new URLSearchParams({ grant_type: 'fb_exchange_token', client_id: c.metaId, client_secret: c.metaSecreto, fb_exchange_token: corto.access_token })}`);
}

// Cuentas publicitarias. El permiso de usuario dura unos 60 días: después hay que reconectar.
async function cuentasAnuncios(codigo) {
  const largo = await tokenMetaLargo(codigo);
  const lista = [];
  let url = `${GRAPH}/me/adaccounts?${new URLSearchParams({ fields: 'id,name,account_status,currency', limit: '100', access_token: largo.access_token })}`;
  for (let i = 0; url && i < 5; i++) {
    const r = await pedirJson(url);
    for (const a of r.data || []) lista.push({ red: 'meta_ads', externo: a.id, nombre: a.name || a.id, usuario: a.currency || 'MXN', foto: '', token: largo.access_token });
    url = r.paging?.next;
  }
  return lista;
}

async function cuentasMeta(codigo) {
  const largo = await tokenMetaLargo(codigo);
  const lista = [];
  let url = `${GRAPH}/me/accounts?${new URLSearchParams({ fields: 'id,name,access_token,picture{url},instagram_business_account{id,username,name,profile_picture_url}', limit: '100', access_token: largo.access_token })}`;
  for (let i = 0; url && i < 5; i++) {
    const r = await pedirJson(url);
    for (const p of r.data || []) {
      lista.push({ red: 'facebook', externo: p.id, nombre: p.name, usuario: '', foto: p.picture?.data?.url || '', token: p.access_token });
      const ig = p.instagram_business_account;
      if (ig) lista.push({ red: 'instagram', externo: ig.id, nombre: ig.name || ig.username, usuario: ig.username, foto: ig.profile_picture_url || '', token: p.access_token, padre: `facebook:${p.id}` });
    }
    url = r.paging?.next;
  }
  return lista;
}

function urlTiktok(estado) {
  const c = config();
  if (!c.tiktokId || !c.tiktokSecreto) throw new Error('Faltan TIKTOK_CLIENT_ID y TIKTOK_CLIENT_SECRET en el servidor.');
  // disable_auto_auth: TikTok siempre muestra la pantalla de autorización (deja cambiar de cuenta).
  const q = new URLSearchParams({ client_key: c.tiktokId, scope: PERMISOS_TIKTOK.join(','), response_type: 'code', redirect_uri: vuelta('tiktok'), state: estado, disable_auto_auth: '1' });
  return `${TT_AUTH}?${q}`;
}

// TikTok siempre manda { error: { code: 'ok' } }; solo es error si el código no es "ok".
async function pedirTiktok(ruta, { token, metodo = 'GET', cuerpo, formulario } = {}) {
  const r = await fetch(`${TT}${ruta}`, {
    method: metodo,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      'content-type': formulario ? 'application/x-www-form-urlencoded' : 'application/json',
    },
    body: formulario ? new URLSearchParams(formulario) : cuerpo ? JSON.stringify(cuerpo) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  let j = {};
  try {
    j = await r.json();
  } catch {}
  const e = j.error;
  if (!r.ok || (e && typeof e === 'object' && e.code && e.code !== 'ok') || (typeof e === 'string')) {
    const msg = typeof e === 'string' ? `${e}: ${j.error_description || ''}` : e?.message || `Error ${r.status}`;
    throw new ErrorRed(msg, typeof e === 'string' ? e : e?.code, r.status);
  }
  return j;
}

const tokenTiktok = (params) => {
  const c = config();
  return pedirTiktok('/oauth/token/', { metodo: 'POST', formulario: { client_key: c.tiktokId, client_secret: c.tiktokSecreto, ...params } });
};

async function cuentasTiktok(codigo) {
  const t = await tokenTiktok({ code: codigo, grant_type: 'authorization_code', redirect_uri: vuelta('tiktok') });
  const u = (await pedirTiktok('/user/info/?fields=open_id,avatar_url,display_name,username', { token: t.access_token })).data?.user || {};
  return [{ red: 'tiktok', externo: u.open_id || t.open_id, nombre: u.display_name || u.username || 'TikTok', usuario: u.username || '', foto: u.avatar_url || '', token: t.access_token, refresco: t.refresh_token }];
}

async function tokenGoogle(params) {
  const c = config();
  return pedirJson(GOOGLE_TOKEN, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: c.googleId, client_secret: c.googleSecreto, ...params }),
  });
}

async function cuentasGoogle(codigo) {
  const t = await tokenGoogle({ code: codigo, grant_type: 'authorization_code', redirect_uri: vuelta('google') });
  if (!t.refresh_token) throw new Error('Google no entregó el permiso permanente. Quita el acceso en myaccount.google.com/permissions y vuelve a conectar.');
  const r = await pedirJson(`${YT}/channels?part=snippet&mine=true`, { headers: { authorization: `Bearer ${t.access_token}` } });
  return (r.items || []).map((ch) => ({
    red: 'youtube', externo: ch.id, nombre: ch.snippet?.title, usuario: ch.snippet?.customUrl || '',
    foto: ch.snippet?.thumbnails?.default?.url || '', token: t.access_token, refresco: t.refresh_token,
  }));
}

const GA_ADMIN = process.env.GA_ADMIN_BASE || 'https://analyticsadmin.googleapis.com/v1beta';
const GA_DATA = process.env.GA_DATA_BASE || 'https://analyticsdata.googleapis.com/v1beta';

async function cuentasGa4(codigo) {
  const t = await tokenGoogle({ code: codigo, grant_type: 'authorization_code', redirect_uri: vuelta('google') });
  if (!t.refresh_token) throw new Error('Google no entregó el permiso permanente. Quita el acceso en myaccount.google.com/permissions y vuelve a conectar.');
  const lista = [];
  let pagina = '';
  for (let i = 0; i < 5; i++) {
    const r = await pedirJson(`${GA_ADMIN}/accountSummaries?pageSize=200${pagina ? `&pageToken=${encodeURIComponent(pagina)}` : ''}`, { headers: { authorization: `Bearer ${t.access_token}` } });
    for (const a of r.accountSummaries || []) {
      for (const p of a.propertySummaries || []) {
        lista.push({ red: 'ga4', externo: String(p.property).replace('properties/', ''), nombre: p.displayName, usuario: a.displayName || '', foto: '', token: t.access_token, refresco: t.refresh_token });
      }
    }
    if (!r.nextPageToken) break;
    pagina = r.nextPageToken;
  }
  return lista;
}

// ---------- Métricas tolerantes (Meta) ----------

const retiradas = new Set(); // "tipo:métrica" que la red ya no acepta

// Pide varias métricas de insights; si la red rechaza alguna, las prueba una por una.
async function insights(objeto, tipo, metricas, params, token) {
  const vivas = metricas.filter((m) => !retiradas.has(`${tipo}:${m}`));
  if (!vivas.length) return [];
  const url = (ms) => `${GRAPH}/${objeto}/insights?${new URLSearchParams({ metric: ms.join(','), ...params, access_token: token })}`;
  try {
    return (await pedirJson(url(vivas))).data || [];
  } catch (e) {
    if (e.codigo !== 100 && e.estado !== 400) throw e;
  }
  const res = [];
  for (const m of vivas) {
    try {
      res.push(...((await pedirJson(url([m]))).data || []));
    } catch (e) {
      if (e.codigo === 100 || e.estado === 400) retiradas.add(`${tipo}:${m}`);
      else throw e;
    }
  }
  return res;
}

const valorDe = (v) => (typeof v === 'number' ? v : v && typeof v === 'object' ? Object.values(v).reduce((a, b) => a + (Number(b) || 0), 0) : Number(v) || 0);
const ultimo = (serie) => valorDe(serie.values?.at(-1)?.value ?? serie.total_value?.value);

async function todasLasPaginas(url, hasta, fechaDe, max = 20) {
  const items = [];
  for (let i = 0; url && i < max; i++) {
    const r = await pedirJson(url);
    const data = r.data || r.items || [];
    items.push(...data);
    if (!data.length || (hasta && fechaDe(data.at(-1)) < hasta)) break;
    url = r.paging?.next;
  }
  return items;
}

// ---------- Facebook ----------

const FORMATO_FB = { photo: 'Imagen', video_inline: 'Video', video_autoplay: 'Video', video: 'Video', album: 'Carrusel', share: 'Enlace', link: 'Enlace', native_templates: 'Otro', event: 'Otro' };

async function sincronizarFacebook(bd, cuenta, { desde }) {
  const t = cuenta.token;
  const campos = 'id,message,created_time,permalink_url,full_picture,status_type,attachments{media_type,type},shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)';
  const posts = await todasLasPaginas(
    `${GRAPH}/${cuenta.externo}/published_posts?${new URLSearchParams({ fields: campos, since: String(Math.floor(Date.parse(desde) / 1000)), limit: '50', access_token: t })}`,
    desde, (p) => p.created_time
  );
  for (const p of posts) {
    const tipoAdj = p.attachments?.data?.[0]?.type || p.attachments?.data?.[0]?.media_type || '';
    const formato = /reel/i.test(p.status_type || '') ? 'Reel' : FORMATO_FB[tipoAdj] || (p.full_picture ? 'Imagen' : 'Texto');
    const m = {
      likes: p.reactions?.summary?.total_count ?? 0,
      comentarios: p.comments?.summary?.total_count ?? 0,
      compartidos: p.shares?.count ?? 0,
    };
    try {
      const ins = await insights(p.id, 'fbpost', ['post_total_media_view_unique', 'post_impressions_unique', 'post_media_view', 'post_impressions', 'post_clicks', 'post_video_views'], {}, t);
      for (const s of ins) {
        const v = ultimo(s);
        if (s.name === 'post_total_media_view_unique' || (s.name === 'post_impressions_unique' && m.alcance === undefined)) m.alcance = v;
        if (s.name === 'post_media_view' || (s.name === 'post_impressions' && m.vistas === undefined)) m.vistas = v;
        if (s.name === 'post_clicks') m.clics = v;
        if (s.name === 'post_video_views') m.reproducciones = v;
      }
    } catch (e) {
      if (e.codigo === 190) throw e; // permiso vencido
    }
    bd.guardarPublicacion(cuenta.id, { id: p.id, fecha: new Date(p.created_time).toISOString(), formato, texto: p.message, enlace: p.permalink_url, miniatura: p.full_picture, metricas: completar(m) });
  }

  // Métricas diarias de la página (máximo 90 días por petición).
  const mapa = {
    page_daily_follows_unique: 'nuevos', page_daily_unfollows_unique: 'perdidos', page_total_media_view_unique: 'alcance',
    page_impressions_unique: 'alcance', page_media_view: 'vistas', page_post_engagements: 'interacciones', page_views_total: 'visitas_perfil', page_follows: 'seguidores',
  };
  let inicio = desde.slice(0, 10);
  while (inicio < dia(Date.now())) {
    const fin = [dia(Date.parse(inicio) + 89 * 86400000), dia(Date.now())].sort()[0];
    const series = await insights(cuenta.externo, 'fbpage', Object.keys(mapa), { period: 'day', since: inicio, until: dia(Date.parse(fin) + 86400000) }, t).catch(() => []);
    for (const s of series) {
      for (const v of s.values || []) {
        // end_time marca el fin del día: el dato es del día anterior.
        const f = dia(Date.parse(v.end_time) - 86400000);
        const nombre = mapa[s.name];
        if (nombre === 'alcance' && s.name === 'page_impressions_unique' && series.some((x) => x.name === 'page_total_media_view_unique')) continue;
        bd.guardarDiario(cuenta.id, f, nombre, valorDe(v.value));
      }
    }
    inicio = dia(Date.parse(fin) + 86400000);
  }
  const info = await pedirJson(`${GRAPH}/${cuenta.externo}?${new URLSearchParams({ fields: 'followers_count,fan_count', access_token: t })}`).catch(() => ({}));
  bd.guardarDiario(cuenta.id, dia(Date.now()), 'seguidores', info.followers_count ?? info.fan_count);
  return posts.length;
}

// ---------- Instagram ----------

function formatoIg(p) {
  if (p.media_product_type === 'REELS') return 'Reel';
  if (p.media_product_type === 'STORY') return 'Historia';
  return { CAROUSEL_ALBUM: 'Carrusel', VIDEO: 'Video', IMAGE: 'Imagen' }[p.media_type] || 'Otro';
}

const MAPA_IG = { reach: 'alcance', views: 'vistas', saved: 'guardados', shares: 'compartidos', total_interactions: 'interacciones', likes: 'likes', comments: 'comentarios', profile_visits: 'visitas_perfil', follows: 'seguidores_ganados', ig_reels_avg_watch_time: 'tiempo_promedio', replies: 'respuestas' };

async function sincronizarInstagram(bd, cuenta, { desde }) {
  const t = cuenta.token;
  const campos = 'id,caption,media_type,media_product_type,permalink,thumbnail_url,media_url,timestamp,like_count,comments_count';
  const posts = await todasLasPaginas(`${GRAPH}/${cuenta.externo}/media?${new URLSearchParams({ fields: campos, limit: '50', access_token: t })}`, desde, (p) => p.timestamp);
  const historias = await todasLasPaginas(`${GRAPH}/${cuenta.externo}/stories?${new URLSearchParams({ fields: campos, access_token: t })}`, null, () => '', 2).catch(() => []);
  let n = 0;
  for (const p of [...posts.filter((x) => x.timestamp >= desde), ...historias.map((h) => ({ ...h, media_product_type: 'STORY' }))]) {
    const formato = formatoIg(p);
    const m = { likes: p.like_count ?? 0, comentarios: p.comments_count ?? 0 };
    const pedir = formato === 'Historia'
      ? ['reach', 'views', 'replies', 'shares', 'total_interactions', 'follows', 'profile_visits']
      : ['reach', 'views', 'saved', 'shares', 'total_interactions', 'likes', 'comments', 'follows', 'profile_visits', ...(formato === 'Reel' ? ['ig_reels_avg_watch_time'] : [])];
    try {
      for (const s of await insights(p.id, `ig${formato}`, pedir, {}, t)) {
        if (MAPA_IG[s.name]) m[MAPA_IG[s.name]] = ultimo(s);
      }
      if (m.tiempo_promedio) m.tiempo_promedio = Math.round(m.tiempo_promedio / 100) / 10; // ms → s
    } catch (e) {
      if (e.codigo === 190) throw e;
    }
    bd.guardarPublicacion(cuenta.id, { id: p.id, fecha: new Date(p.timestamp).toISOString(), formato, texto: p.caption, enlace: p.permalink, miniatura: p.thumbnail_url || p.media_url, metricas: completar(m) });
    n++;
  }

  // Alcance y seguidores nuevos por día (Instagram entrega máx. 30 días por petición).
  const hoy = dia(Date.now());
  for (let inicio = [desde.slice(0, 10), haceDias(29)].sort()[1]; inicio < hoy; ) {
    const fin = [dia(Date.parse(inicio) + 29 * 86400000), hoy].sort()[0];
    const series = await insights(cuenta.externo, 'igcuenta', ['reach', 'follower_count'], { period: 'day', since: inicio, until: fin }, t).catch(() => []);
    for (const s of series) for (const v of s.values || []) bd.guardarDiario(cuenta.id, dia(Date.parse(v.end_time) - 86400000), s.name === 'reach' ? 'alcance' : 'nuevos', valorDe(v.value));
    inicio = dia(Date.parse(fin) + 86400000);
  }
  // Totales por día (vistas, visitas al perfil, clics al sitio…): un día por petición,
  // solo los que faltan de los últimos 30.
  const totales = { views: 'vistas', profile_views: 'visitas_perfil', total_interactions: 'interacciones', website_clicks: 'clics', accounts_engaged: 'cuentas_interactuaron' };
  const ya = bd.diasConMetrica(cuenta.id, 'interacciones', haceDias(30));
  for (let i = 30; i >= 1; i--) {
    const f = haceDias(i);
    if (ya.has(f) && i > 2) continue;
    const series = await insights(cuenta.externo, 'igtotal', Object.keys(totales), { metric_type: 'total_value', period: 'day', since: f, until: dia(Date.parse(f) + 86400000) }, t).catch(() => []);
    for (const s of series) bd.guardarDiario(cuenta.id, f, totales[s.name], valorDe(s.total_value?.value));
  }
  const info = await pedirJson(`${GRAPH}/${cuenta.externo}?${new URLSearchParams({ fields: 'followers_count,follows_count,media_count', access_token: t })}`).catch(() => ({}));
  bd.guardarDiario(cuenta.id, hoy, 'seguidores', info.followers_count);
  return n;
}

// ---------- YouTube ----------

const segundos = (iso) => {
  const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || '');
  return m ? (Number(m[1] || 0) * 86400) + (Number(m[2] || 0) * 3600) + (Number(m[3] || 0) * 60) + Number(m[4] || 0) : 0;
};

async function sincronizarYoutube(bd, cuenta, { desde }) {
  const t = await tokenGoogle({ refresh_token: cuenta.refresco, grant_type: 'refresh_token' });
  const h = { headers: { authorization: `Bearer ${t.access_token}` } };
  const canal = (await pedirJson(`${YT}/channels?part=contentDetails,statistics&id=${encodeURIComponent(cuenta.externo)}`, h)).items?.[0];
  if (!canal) throw new Error('No se encontró el canal.');
  const ids = [];
  let pagina = '';
  for (let i = 0; i < 10; i++) {
    const r = await pedirJson(`${YT}/playlistItems?${new URLSearchParams({ part: 'contentDetails', playlistId: canal.contentDetails.relatedPlaylists.uploads, maxResults: '50', ...(pagina ? { pageToken: pagina } : {}) })}`, h);
    const items = r.items || [];
    ids.push(...items.filter((x) => (x.contentDetails.videoPublishedAt || '') >= desde).map((x) => x.contentDetails.videoId));
    if (!r.nextPageToken || !items.length || (items.at(-1).contentDetails.videoPublishedAt || '') < desde) break;
    pagina = r.nextPageToken;
  }
  // Métricas por video desde YouTube Analytics (compartidos, minutos vistos, retención…).
  const extra = {};
  const hoy = dia(Date.now());
  try {
    const r = await pedirJson(`${YTA}/reports?${new URLSearchParams({ ids: 'channel==MINE', startDate: '2005-01-01', endDate: hoy, metrics: 'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,comments,shares,subscribersGained', dimensions: 'video', sort: '-views', maxResults: '200' })}`, h);
    const cols = (r.columnHeaders || []).map((c) => c.name);
    for (const fila of r.rows || []) extra[fila[0]] = Object.fromEntries(cols.map((c, i) => [c, fila[i]]));
  } catch {}
  for (let i = 0; i < ids.length; i += 50) {
    const r = await pedirJson(`${YT}/videos?part=snippet,statistics,contentDetails&id=${ids.slice(i, i + 50).join(',')}`, h);
    for (const v of r.items || []) {
      const s = v.statistics || {};
      const x = extra[v.id] || {};
      const dur = segundos(v.contentDetails?.duration);
      const m = {
        vistas: Number(s.viewCount || 0), likes: Number(s.likeCount || 0), comentarios: Number(s.commentCount || 0),
        ...(x.shares !== undefined ? { compartidos: x.shares } : {}),
        ...(x.estimatedMinutesWatched !== undefined ? { minutos_vistos: x.estimatedMinutesWatched } : {}),
        ...(x.averageViewDuration !== undefined ? { tiempo_promedio: x.averageViewDuration } : {}),
        ...(x.averageViewPercentage !== undefined ? { retencion: Math.round(x.averageViewPercentage * 10) / 10 } : {}),
        ...(x.subscribersGained !== undefined ? { seguidores_ganados: x.subscribersGained } : {}),
        duracion: dur,
      };
      bd.guardarPublicacion(cuenta.id, {
        id: v.id, fecha: new Date(v.snippet.publishedAt).toISOString(), formato: dur && dur <= 180 ? 'Short' : 'Video',
        texto: `${v.snippet.title}\n\n${v.snippet.description || ''}`.trim(), enlace: `https://www.youtube.com/watch?v=${v.id}`,
        miniatura: v.snippet.thumbnails?.medium?.url || v.snippet.thumbnails?.default?.url, metricas: completar(m),
      });
    }
  }
  try {
    const r = await pedirJson(`${YTA}/reports?${new URLSearchParams({ ids: 'channel==MINE', startDate: desde.slice(0, 10), endDate: hoy, metrics: 'views,estimatedMinutesWatched,likes,comments,shares,subscribersGained,subscribersLost', dimensions: 'day', sort: 'day' })}`, h);
    const cols = (r.columnHeaders || []).map((c) => c.name);
    for (const fila of r.rows || []) {
      const o = Object.fromEntries(cols.map((c, i) => [c, fila[i]]));
      bd.guardarDiario(cuenta.id, o.day, 'vistas', o.views);
      bd.guardarDiario(cuenta.id, o.day, 'minutos_vistos', o.estimatedMinutesWatched);
      bd.guardarDiario(cuenta.id, o.day, 'interacciones', (o.likes || 0) + (o.comments || 0) + (o.shares || 0));
      bd.guardarDiario(cuenta.id, o.day, 'nuevos', o.subscribersGained);
      bd.guardarDiario(cuenta.id, o.day, 'perdidos', o.subscribersLost);
    }
  } catch {}
  bd.guardarDiario(cuenta.id, hoy, 'seguidores', Number(canal.statistics?.subscriberCount || 0) || null);
  return ids.length;
}

// ---------- TikTok ----------
// La API de TikTok entrega por video: vistas, me gusta, comentarios y compartidos (no
// alcance ni guardados). El permiso dura 24 h; se renueva con el de refresco, que cambia.

async function sincronizarTiktok(bd, cuenta, { desde }) {
  const t = await tokenTiktok({ grant_type: 'refresh_token', refresh_token: cuenta.refresco });
  if (t.refresh_token && t.refresh_token !== cuenta.refresco) bd.cambiarRefresco(cuenta.id, t.refresh_token);
  const campos = 'id,title,video_description,create_time,cover_image_url,share_url,duration,like_count,comment_count,share_count,view_count';
  const limite = Math.floor(Date.parse(desde) / 1000);
  let cursor;
  let n = 0;
  for (let i = 0; i < 15; i++) {
    const r = (await pedirTiktok(`/video/list/?fields=${campos}`, { token: t.access_token, metodo: 'POST', cuerpo: { max_count: 20, ...(cursor ? { cursor } : {}) } })).data || {};
    const videos = r.videos || [];
    for (const v of videos.filter((x) => x.create_time >= limite)) {
      bd.guardarPublicacion(cuenta.id, {
        id: v.id, fecha: new Date(v.create_time * 1000).toISOString(), formato: 'Video',
        texto: v.video_description || v.title || '', enlace: v.share_url || '', miniatura: v.cover_image_url || '',
        metricas: completar({ vistas: v.view_count, likes: v.like_count, comentarios: v.comment_count, compartidos: v.share_count, duracion: v.duration }),
      });
      n++;
    }
    if (!r.has_more || !videos.length || videos.at(-1).create_time < limite) break;
    cursor = r.cursor;
  }
  const u = (await pedirTiktok('/user/info/?fields=follower_count,likes_count,video_count', { token: t.access_token }).catch(() => ({}))).data?.user || {};
  bd.guardarDiario(cuenta.id, dia(Date.now()), 'seguidores', u.follower_count);
  return n;
}

// ---------- Campañas de Meta Ads ----------
// Por campaña y por día: inversión, impresiones, alcance, clics, resultados (según el
// objetivo de la campaña), mensajes, clientes potenciales y compras.

const ACCIONES = {
  link_click: 'clics_enlace', landing_page_view: 'visitas_pagina', lead: 'leads', 'onsite_conversion.lead_grouped': 'leads',
  'onsite_conversion.messaging_conversation_started_7d': 'mensajes', post_engagement: 'interacciones', video_view: 'reproducciones',
  purchase: 'compras', 'offsite_conversion.fb_pixel_purchase': 'compras', complete_registration: 'registros', page_engagement: 'interacciones_pagina',
};
// Qué cuenta como "resultado" según el objetivo de la campaña.
const RESULTADO = {
  OUTCOME_LEADS: ['leads', 'mensajes'], LEAD_GENERATION: ['leads'], MESSAGES: ['mensajes'], OUTCOME_ENGAGEMENT: ['mensajes', 'interacciones'],
  OUTCOME_TRAFFIC: ['clics_enlace'], LINK_CLICKS: ['clics_enlace'], OUTCOME_SALES: ['compras'], CONVERSIONS: ['compras', 'leads'],
  OUTCOME_AWARENESS: ['alcance'], REACH: ['alcance'], BRAND_AWARENESS: ['alcance'], VIDEO_VIEWS: ['reproducciones'], POST_ENGAGEMENT: ['interacciones'],
  OUTCOME_APP_PROMOTION: ['clics_enlace'],
};

function metricasAnuncio(fila) {
  const m = {
    inversion: Number(fila.spend || 0), impresiones: Number(fila.impressions || 0), alcance: Number(fila.reach || 0),
    clics: Number(fila.clicks || 0), frecuencia: Number(fila.frequency || 0),
  };
  for (const a of fila.actions || []) {
    const k = ACCIONES[a.action_type];
    if (k) m[k] = Math.max(m[k] || 0, Number(a.value || 0));
  }
  const tipos = RESULTADO[fila.objective] || ['clics_enlace'];
  const k = tipos.find((t) => m[t]) || tipos[0];
  m.resultados = m[k] || 0;
  m.tipo_resultado = k;
  return m;
}

async function sincronizarAnuncios(bd, cuenta, { desde }) {
  const t = cuenta.token;
  const campanas = await todasLasPaginas(`${GRAPH}/${cuenta.externo}/campaigns?${new URLSearchParams({ fields: 'id,name,objective,status,effective_status,daily_budget,lifetime_budget,start_time,stop_time', limit: '200', access_token: t })}`, null, () => '', 10);
  for (const c of campanas) {
    const pres = c.daily_budget ? Number(c.daily_budget) / 100 : c.lifetime_budget ? Number(c.lifetime_budget) / 100 : null;
    bd.guardarCampana(cuenta.id, { id: c.id, nombre: c.name, objetivo: c.objective, estado: c.effective_status || c.status, presupuesto: pres, inicio: c.start_time, fin: c.stop_time });
  }
  let n = 0;
  const hoy = dia(Date.now());
  for (let inicio = desde.slice(0, 10); inicio <= hoy; ) {
    const fin = [dia(Date.parse(inicio) + 89 * 86400000), hoy].sort()[0];
    const filas = await todasLasPaginas(`${GRAPH}/${cuenta.externo}/insights?${new URLSearchParams({
      level: 'campaign', time_increment: '1', limit: '500', access_token: t,
      fields: 'campaign_id,campaign_name,objective,spend,impressions,reach,clicks,frequency,actions',
      time_range: JSON.stringify({ since: inicio, until: fin }),
    })}`, null, () => '', 40);
    for (const f of filas) {
      bd.guardarCampanaDia(cuenta.id, f.campaign_id, f.date_start, metricasAnuncio(f));
      n++;
    }
    inicio = dia(Date.parse(fin) + 86400000);
  }
  return n;
}

// ---------- Google Analytics 4 ----------

async function informeGa4(token, propiedad, cuerpo) {
  return pedirJson(`${GA_DATA}/properties/${propiedad}:runReport`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(cuerpo),
  });
}
const fechaGa = (f) => `${f.slice(0, 4)}-${f.slice(4, 6)}-${f.slice(6, 8)}`;

async function sincronizarGa4(bd, cuenta, { desde }) {
  const t = await tokenGoogle({ refresh_token: cuenta.refresco, grant_type: 'refresh_token' });
  const rango = [{ startDate: desde.slice(0, 10), endDate: 'today' }];
  const nombres = { activeUsers: 'usuarios', newUsers: 'usuarios_nuevos', sessions: 'sesiones', screenPageViews: 'vistas_pagina', engagedSessions: 'sesiones_comprometidas', averageSessionDuration: 'duracion_promedio', keyEvents: 'eventos_clave' };
  const r = await informeGa4(t.access_token, cuenta.externo, { dateRanges: rango, dimensions: [{ name: 'date' }], metrics: Object.keys(nombres).map((name) => ({ name })), limit: 1000 });
  const cols = (r.metricHeaders || []).map((h) => nombres[h.name]);
  for (const fila of r.rows || []) {
    const f = fechaGa(fila.dimensionValues[0].value);
    fila.metricValues.forEach((v, i) => bd.guardarDiario(cuenta.id, f, cols[i], Number(v.value)));
  }
  const r2 = await informeGa4(t.access_token, cuenta.externo, {
    dateRanges: rango, dimensions: [{ name: 'date' }, { name: 'sessionDefaultChannelGroup' }, { name: 'sessionSource' }],
    metrics: [{ name: 'sessions' }, { name: 'activeUsers' }, { name: 'keyEvents' }], limit: 25000,
  });
  for (const fila of r2.rows || []) {
    const [d, canal, fuente] = fila.dimensionValues.map((x) => x.value);
    const [ses, usu, ev] = fila.metricValues.map((x) => Number(x.value));
    bd.guardarFuente(cuenta.id, { fecha: fechaGa(d), canal, fuente, sesiones: ses, usuarios: usu, eventos: ev });
  }
  return (r.rows || []).length;
}

// Interacciones = likes + comentarios + compartidos + guardados (si la red no las da).
function completar(m) {
  const r = Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined && v !== null && !Number.isNaN(Number(v))).map(([k, v]) => [k, Number(v)]));
  if (r.interacciones === undefined) r.interacciones = ['likes', 'comentarios', 'compartidos', 'guardados'].reduce((a, k) => a + (r[k] || 0), 0);
  return r;
}

// ---------- Sincronización ----------

const SINCRONIZAR = { facebook: sincronizarFacebook, instagram: sincronizarInstagram, youtube: sincronizarYoutube, tiktok: sincronizarTiktok, meta_ads: sincronizarAnuncios, ga4: sincronizarGa4 };
const enCurso = new Map();

// La primera vez trae 180 días; después, los últimos 45 (las métricas siguen cambiando).
async function sincronizar(bd, id) {
  if (enCurso.has(id)) return enCurso.get(id);
  const tarea = (async () => {
    const cuenta = bd.cuentaConToken(id);
    if (!cuenta) return 0;
    const desde = `${haceDias(cuenta.sincronizado ? 45 : 180)}T00:00:00.000Z`;
    try {
      const n = await SINCRONIZAR[cuenta.red](bd, cuenta, { desde });
      bd.marcarSincronizada(id);
      return n;
    } catch (e) {
      const msg = e.codigo === 190 || /invalid_grant|refresh_token|access_token_invalid/i.test(`${e.codigo} ${e.message}`)
        ? 'El permiso venció o se quitó. Vuelve a conectar la cuenta.'
        : e.message;
      bd.marcarSincronizada(id, msg);
      return 0;
    } finally {
      enCurso.delete(id);
    }
  })();
  enCurso.set(id, tarea);
  return tarea;
}

const sincronizando = (id) => enCurso.has(id);

async function sincronizarTodas(bd) {
  for (const c of bd.cuentas()) {
    await sincronizar(bd, c.id);
    await espera(2000);
  }
}

// Cada 6 horas, empezando un minuto después de arrancar.
function programar(bd) {
  const correr = () => sincronizarTodas(bd).catch((e) => console.error('Sincronización:', e.message));
  setTimeout(correr, 60000).unref();
  setInterval(correr, 6 * 3600000).unref();
}

module.exports = { urlMeta, urlGoogle, urlTiktok, urlAnuncios, urlGa4, cuentasMeta, cuentasGoogle, cuentasTiktok, cuentasAnuncios, cuentasGa4, metricasAnuncio, sincronizar, sincronizando, programar, completar, config, tokenGoogle, informeGa4, vuelta, _retiradas: retiradas };
