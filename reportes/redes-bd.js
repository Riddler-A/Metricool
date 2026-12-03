// Datos de las cuentas conectadas directo a cada red (Facebook, Instagram, YouTube):
// sus publicaciones (también las que NO salieron de Postiz), métricas por publicación,
// su evolución día a día y las métricas diarias de la cuenta.
//
// Los permisos de acceso de cada red se guardan cifrados (AES-256-GCM) con LLAVE_CONEXIONES.

const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');
const path = require('node:path');

const ahora = () => new Date().toISOString();

function cifrador(llave) {
  const k = llave ? crypto.createHash('sha256').update(String(llave)).digest() : null;
  return {
    listo: !!k,
    cifrar(texto) {
      if (!k) throw new Error('Falta LLAVE_CONEXIONES en el servidor.');
      if (texto === null || texto === undefined || texto === '') return null;
      const iv = crypto.randomBytes(12);
      const c = crypto.createCipheriv('aes-256-gcm', k, iv);
      const datos = Buffer.concat([c.update(String(texto), 'utf8'), c.final()]);
      return Buffer.concat([iv, c.getAuthTag(), datos]).toString('base64');
    },
    descifrar(b64) {
      if (!b64 || !k) return null;
      const b = Buffer.from(b64, 'base64');
      const d = crypto.createDecipheriv('aes-256-gcm', k, b.subarray(0, 12));
      d.setAuthTag(b.subarray(12, 28));
      return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
    },
  };
}

function abrir(carpeta, llave) {
  const db = new DatabaseSync(carpeta === ':memory:' ? carpeta : path.join(carpeta, 'estadisticas.db'));
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS cuentas (id TEXT PRIMARY KEY, red TEXT NOT NULL, externo TEXT NOT NULL, nombre TEXT,
      usuario TEXT, foto TEXT, cliente TEXT, token TEXT, refresco TEXT, padre TEXT, conectada_por TEXT,
      creado TEXT, sincronizado TEXT, error TEXT, activa INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS publicaciones (cuenta TEXT NOT NULL, id TEXT NOT NULL, fecha TEXT NOT NULL, formato TEXT,
      texto TEXT, enlace TEXT, miniatura TEXT, metricas TEXT NOT NULL DEFAULT '{}', actualizado TEXT,
      PRIMARY KEY (cuenta, id));
    CREATE INDEX IF NOT EXISTS pubs_fecha ON publicaciones (cuenta, fecha);
    CREATE TABLE IF NOT EXISTS evolucion (cuenta TEXT NOT NULL, id TEXT NOT NULL, dia TEXT NOT NULL, metricas TEXT NOT NULL,
      PRIMARY KEY (cuenta, id, dia));
    CREATE TABLE IF NOT EXISTS campanas (cuenta TEXT NOT NULL, id TEXT NOT NULL, nombre TEXT, objetivo TEXT, estado TEXT,
      presupuesto REAL, inicio TEXT, fin TEXT, PRIMARY KEY (cuenta, id));
    CREATE TABLE IF NOT EXISTS campanas_dia (cuenta TEXT NOT NULL, campana TEXT NOT NULL, fecha TEXT NOT NULL, metricas TEXT NOT NULL,
      PRIMARY KEY (cuenta, campana, fecha));
    CREATE TABLE IF NOT EXISTS fuentes_web (cuenta TEXT NOT NULL, fecha TEXT NOT NULL, canal TEXT NOT NULL, fuente TEXT NOT NULL,
      sesiones REAL, usuarios REAL, eventos REAL, PRIMARY KEY (cuenta, fecha, canal, fuente));
    CREATE TABLE IF NOT EXISTS diario (cuenta TEXT NOT NULL, fecha TEXT NOT NULL, metrica TEXT NOT NULL, valor REAL,
      PRIMARY KEY (cuenta, fecha, metrica));
  `);
  const q = (sql) => db.prepare(sql);
  const c = cifrador(llave);

  const publica = (f) => (f ? { id: f.id, red: f.red, externo: f.externo, nombre: f.nombre, usuario: f.usuario, foto: f.foto, cliente: f.cliente, sincronizado: f.sincronizado, error: f.error, activa: !!f.activa, conectada_por: f.conectada_por } : null);

  return {
    cifradoListo: c.listo,
    cuentas: () => q('SELECT * FROM cuentas WHERE activa = 1 ORDER BY red, nombre').all().map(publica),
    cuenta: (id) => publica(q('SELECT * FROM cuentas WHERE id = ?').get(String(id))),
    // Con los permisos descifrados: solo para sincronizar.
    cuentaConToken(id) {
      const f = q('SELECT * FROM cuentas WHERE id = ? AND activa = 1').get(String(id));
      return f ? { ...publica(f), token: c.descifrar(f.token), refresco: c.descifrar(f.refresco), padre: f.padre } : null;
    },
    guardarCuenta({ red, externo, nombre, usuario, foto, cliente, token, refresco, padre, autor }) {
      const id = `${red}:${externo}`;
      q(`INSERT INTO cuentas (id, red, externo, nombre, usuario, foto, cliente, token, refresco, padre, conectada_por, creado, activa)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1)
         ON CONFLICT(id) DO UPDATE SET nombre = excluded.nombre, usuario = excluded.usuario, foto = excluded.foto,
           cliente = excluded.cliente, token = excluded.token, refresco = COALESCE(excluded.refresco, cuentas.refresco),
           padre = excluded.padre, conectada_por = excluded.conectada_por, activa = 1, error = NULL`)
        .run(id, red, String(externo), nombre || '', usuario || '', foto || '', cliente || null, c.cifrar(token), c.cifrar(refresco), padre || null, autor || '', ahora());
      return id;
    },
    cambiarRefresco: (id, refresco) => q('UPDATE cuentas SET refresco = ? WHERE id = ?').run(c.cifrar(refresco), String(id)),
    asignarCliente: (id, cliente) => q('UPDATE cuentas SET cliente = ? WHERE id = ?').run(cliente || null, String(id)),
    // Desconectar borra los permisos de inmediato (lo que promete el aviso de privacidad).
    desconectar(id) {
      q('UPDATE cuentas SET activa = 0, token = NULL, refresco = NULL WHERE id = ?').run(String(id));
    },
    // Borra también publicaciones y métricas.
    borrarTodo(id) {
      for (const t of ['publicaciones', 'evolucion', 'diario', 'campanas', 'campanas_dia', 'fuentes_web']) q(`DELETE FROM ${t} WHERE cuenta = ?`).run(String(id));
      q('DELETE FROM cuentas WHERE id = ?').run(String(id));
    },
    marcarSincronizada: (id, error = null) => q('UPDATE cuentas SET sincronizado = ?, error = ? WHERE id = ?').run(ahora(), error ? String(error).slice(0, 300) : null, String(id)),

    guardarPublicacion(cuenta, p) {
      const m = JSON.stringify(p.metricas || {});
      q(`INSERT INTO publicaciones (cuenta, id, fecha, formato, texto, enlace, miniatura, metricas, actualizado) VALUES (?,?,?,?,?,?,?,?,?)
         ON CONFLICT(cuenta, id) DO UPDATE SET fecha = excluded.fecha, formato = excluded.formato, texto = excluded.texto,
           enlace = excluded.enlace, miniatura = excluded.miniatura, metricas = excluded.metricas, actualizado = excluded.actualizado`)
        .run(cuenta, String(p.id), p.fecha, p.formato || '', String(p.texto || '').slice(0, 2200), p.enlace || '', p.miniatura || '', m, ahora());
      q('INSERT OR REPLACE INTO evolucion VALUES (?,?,?,?)').run(cuenta, String(p.id), ahora().slice(0, 10), m);
    },
    guardarDiario(cuenta, fecha, metrica, valor) {
      if (valor === null || valor === undefined || Number.isNaN(Number(valor))) return;
      q('INSERT OR REPLACE INTO diario VALUES (?,?,?,?)').run(cuenta, fecha, metrica, Number(valor));
    },
    diasConMetrica: (cuenta, metrica, desde) => new Set(q('SELECT fecha FROM diario WHERE cuenta = ? AND metrica = ? AND fecha >= ?').all(cuenta, metrica, desde).map((f) => f.fecha)),

    publicaciones(cuentas, desde, hasta) {
      if (!cuentas.length) return [];
      const marcas = cuentas.map(() => '?').join(',');
      return q(`SELECT * FROM publicaciones WHERE cuenta IN (${marcas}) AND fecha >= ? AND fecha <= ? ORDER BY fecha DESC`)
        .all(...cuentas, desde, `${hasta}T23:59:59.999Z`)
        .map((f) => ({ ...f, metricas: JSON.parse(f.metricas || '{}') }));
    },
    recientes: (cuenta, desde) => q('SELECT id FROM publicaciones WHERE cuenta = ? AND fecha >= ?').all(cuenta, desde).map((f) => f.id),
    evolucion: (cuenta, id) => q('SELECT dia, metricas FROM evolucion WHERE cuenta = ? AND id = ? ORDER BY dia').all(cuenta, String(id)).map((f) => ({ dia: f.dia, ...JSON.parse(f.metricas) })),
    diario(cuentas, desde, hasta) {
      if (!cuentas.length) return [];
      const marcas = cuentas.map(() => '?').join(',');
      return q(`SELECT cuenta, fecha, metrica, valor FROM diario WHERE cuenta IN (${marcas}) AND fecha >= ? AND fecha <= ? ORDER BY fecha`).all(...cuentas, desde, hasta);
    },
    // ----- Campañas de anuncios (Meta Ads) -----
    guardarCampana(cuenta, c) {
      q('INSERT OR REPLACE INTO campanas VALUES (?,?,?,?,?,?,?,?)').run(cuenta, String(c.id), c.nombre || '', c.objetivo || '', c.estado || '', c.presupuesto ?? null, c.inicio || null, c.fin || null);
    },
    guardarCampanaDia: (cuenta, campana, fecha, m) => q('INSERT OR REPLACE INTO campanas_dia VALUES (?,?,?,?)').run(cuenta, String(campana), fecha, JSON.stringify(m)),
    campanas(cuentas) {
      if (!cuentas.length) return [];
      return q(`SELECT * FROM campanas WHERE cuenta IN (${cuentas.map(() => '?').join(',')})`).all(...cuentas);
    },
    campanasDia(cuentas, desde, hasta) {
      if (!cuentas.length) return [];
      return q(`SELECT * FROM campanas_dia WHERE cuenta IN (${cuentas.map(() => '?').join(',')}) AND fecha >= ? AND fecha <= ? ORDER BY fecha`)
        .all(...cuentas, desde, hasta).map((f) => ({ ...f, metricas: JSON.parse(f.metricas) }));
    },
    // ----- Sitio web (GA4): de dónde llegan las visitas -----
    guardarFuente: (cuenta, f) => q('INSERT OR REPLACE INTO fuentes_web VALUES (?,?,?,?,?,?,?)').run(cuenta, f.fecha, f.canal || '(sin dato)', f.fuente || '(sin dato)', f.sesiones || 0, f.usuarios || 0, f.eventos || 0),
    fuentes(cuentas, desde, hasta) {
      if (!cuentas.length) return [];
      return q(`SELECT * FROM fuentes_web WHERE cuenta IN (${cuentas.map(() => '?').join(',')}) AND fecha >= ? AND fecha <= ?`).all(...cuentas, desde, hasta);
    },
    // Moneda u otros datos de la cuenta que no son secretos.
    guardarExtra: (id, extra) => q('UPDATE cuentas SET usuario = ? WHERE id = ?').run(String(extra || ''), String(id)),
    // Copia consistente para el respaldo.
    respaldar: (destino) => db.exec(`VACUUM INTO '${String(destino).replace(/'/g, "''")}'`),
    cerrar: () => db.close(),
  };
}

module.exports = { abrir, cifrador };
