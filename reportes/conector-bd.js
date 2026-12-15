// Accesos que un administrador le dio a Claude, y la bitácora de lo que ha consultado.
// De las llaves solo se guarda su huella (SHA-256): quien robe la base no puede usarlas.

const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');
const path = require('node:path');

const HORA = 3600e3;
const DURA_ACCESO = HORA; // la llave que viaja en cada consulta
const DURA_REFRESCO = 60 * 24 * HORA; // se renueva con cada uso; 60 días sin usarse = se cierra
const GRACIA = 60e3; // si se perdió la respuesta de una renovación, se puede repetir un minuto
const huella = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const llave = (prefijo) => `${prefijo}_${crypto.randomBytes(32).toString('base64url')}`;

function abrir(carpeta) {
  const db = new DatabaseSync(carpeta === ':memory:' ? carpeta : path.join(carpeta, 'conector.db'));
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS permisos (id TEXT PRIMARY KEY, email TEXT NOT NULL, cuentas TEXT NOT NULL,
      creado INTEGER NOT NULL, usado INTEGER, vence INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS llaves (huella TEXT PRIMARY KEY, permiso TEXT NOT NULL REFERENCES permisos(id) ON DELETE CASCADE,
      tipo TEXT NOT NULL, vence INTEGER NOT NULL, cambiada INTEGER);
    CREATE TABLE IF NOT EXISTS bitacora (n INTEGER PRIMARY KEY AUTOINCREMENT, fecha INTEGER NOT NULL, email TEXT, accion TEXT NOT NULL, detalle TEXT);
  `);
  const q = (sql) => db.prepare(sql);
  const permiso = (f) => (f ? { ...f, cuentas: JSON.parse(f.cuentas) } : null);

  function emitir(id, ahora) {
    const acceso = llave('pra');
    const refresco = llave('prr');
    q('INSERT INTO llaves VALUES (?,?,?,?,NULL)').run(huella(acceso), id, 'acceso', ahora + DURA_ACCESO);
    q('INSERT INTO llaves VALUES (?,?,?,?,NULL)').run(huella(refresco), id, 'refresco', ahora + DURA_REFRESCO);
    q('UPDATE permisos SET vence = ? WHERE id = ?').run(ahora + DURA_REFRESCO, id);
    return { acceso, refresco, segundos: DURA_ACCESO / 1000 };
  }
  function transaccion(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const r = fn();
      db.exec('COMMIT');
      return r;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  const anotar = (email, accion, detalle = '') => {
    q('INSERT INTO bitacora (fecha, email, accion, detalle) VALUES (?,?,?,?)').run(Date.now(), email || '', accion, String(detalle).slice(0, 200));
    q('DELETE FROM bitacora WHERE n <= (SELECT MAX(n) FROM bitacora) - 2000').run();
  };
  const revocar = (id) => q('DELETE FROM permisos WHERE id = ?').run(String(id)).changes > 0;

  return {
    crearPermiso: (email, cuentas, ahora = Date.now()) => transaccion(() => {
      q('DELETE FROM permisos WHERE vence < ?').run(ahora);
      const id = crypto.randomBytes(8).toString('hex');
      q('INSERT INTO permisos VALUES (?,?,?,?,NULL,?)').run(id, email, JSON.stringify(cuentas), ahora, ahora + DURA_REFRESCO);
      return { id, ...emitir(id, ahora) };
    }),
    // Llave de consulta → permiso vigente, o null.
    porAcceso(texto, ahora = Date.now()) {
      const l = q("SELECT * FROM llaves WHERE huella = ? AND tipo = 'acceso' AND vence > ?").get(huella(texto), ahora);
      if (!l) return null;
      q('UPDATE permisos SET usado = ? WHERE id = ?').run(ahora, l.permiso);
      return permiso(q('SELECT * FROM permisos WHERE id = ?').get(l.permiso));
    },
    // Cambia la llave de renovación por un par nuevo. Si alguien usa una que ya se había
    // cambiado, es señal de copia robada: se cierra el acceso completo.
    renovar: (texto, vale, ahora = Date.now()) => transaccion(() => {
      const l = q("SELECT * FROM llaves WHERE huella = ? AND tipo = 'refresco' AND vence > ?").get(huella(texto), ahora);
      const p = l && permiso(q('SELECT * FROM permisos WHERE id = ?').get(l.permiso));
      if (!p) return null;
      if (l.cambiada && ahora - l.cambiada > GRACIA) {
        revocar(p.id);
        anotar(p.email, 'acceso cerrado', 'se intentó usar una llave vieja (posible copia)');
        return null;
      }
      if (!vale(p)) {
        revocar(p.id);
        return null;
      }
      q('DELETE FROM llaves WHERE permiso = ? AND vence < ?').run(p.id, ahora);
      if (!l.cambiada) q('UPDATE llaves SET cambiada = ? WHERE huella = ?').run(ahora, l.huella);
      return emitir(p.id, ahora);
    }),
    permisos: (ahora = Date.now()) => q('SELECT * FROM permisos WHERE vence > ? ORDER BY creado DESC').all(ahora).map(permiso),
    revocar,
    anotar,
    ultimas: (n = 30) => q('SELECT * FROM bitacora ORDER BY n DESC LIMIT ?').all(n),
    cerrar: () => db.close(),
  };
}

module.exports = { abrir, huella };
