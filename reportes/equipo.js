// Base del equipo: clientes, personas, roles, accesos, documentos e historial.
//
// Los roles son propios y NO los de Postiz: en Postiz cada quien que se registra es
// administrador de su propio espacio, así que confiar en eso abriría todo. Sin acceso dado
// aquí, nadie entra. El primer administrador es el correo de REPORTES_ADMIN (.env).

const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');
const path = require('node:path');

const ROLES = { admin: 'Administrador', estratega: 'Estratega', creativo: 'Creativo' };
const clave = (s) => String(s || '').trim().toLowerCase();
const nuevoId = () => crypto.randomBytes(8).toString('hex');
const ahora = () => new Date().toISOString();

function abrir(carpeta, adminInicial = '') {
  const db = new DatabaseSync(carpeta === ':memory:' ? carpeta : path.join(carpeta, 'equipo.db'));
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS clientes (id TEXT PRIMARY KEY, nombre TEXT NOT NULL, clave TEXT NOT NULL UNIQUE, creado TEXT);
    CREATE TABLE IF NOT EXISTS miembros (email TEXT PRIMARY KEY, nombre TEXT, rol TEXT NOT NULL, postiz_id TEXT, creado TEXT);
    CREATE TABLE IF NOT EXISTS accesos (email TEXT NOT NULL REFERENCES miembros(email) ON DELETE CASCADE,
      cliente TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE, PRIMARY KEY (email, cliente));
    CREATE TABLE IF NOT EXISTS docs (id TEXT PRIMARY KEY, tipo TEXT NOT NULL, cliente TEXT NOT NULL REFERENCES clientes(id),
      datos TEXT NOT NULL, version INTEGER NOT NULL, autor TEXT, actualizado TEXT, creado TEXT, borrado INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS docs_cliente ON docs (cliente, tipo, borrado);
    CREATE UNIQUE INDEX IF NOT EXISTS docs_unicos ON docs (cliente, tipo) WHERE tipo IN ('marca','estrategia') AND borrado = 0;
    CREATE TABLE IF NOT EXISTS historial (n INTEGER PRIMARY KEY AUTOINCREMENT, fecha TEXT, autor TEXT, accion TEXT,
      tipo TEXT, doc TEXT, cliente TEXT, resumen TEXT, antes TEXT);
  `);
  const raiz = clave(adminInicial);
  const q = (sql) => db.prepare(sql);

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

  // ----- Clientes -----
  const clientes = () => q('SELECT * FROM clientes').all().sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const cliente = (id) => q('SELECT * FROM clientes WHERE id = ?').get(String(id || '')) || null;
  const clientePorNombre = (nombre) => q('SELECT * FROM clientes WHERE clave = ?').get(clave(nombre)) || null;
  function asegurarCliente(nombre) {
    const n = String(nombre || '').trim().slice(0, 80);
    if (!n) return null;
    const ya = clientePorNombre(n);
    if (ya) return ya;
    q('INSERT INTO clientes VALUES (?, ?, ?, ?)').run(nuevoId(), n, clave(n), ahora());
    return clientePorNombre(n);
  }

  // ----- Personas -----
  const miembro = (email) => q('SELECT * FROM miembros WHERE email = ?').get(clave(email)) || null;
  const accesosDe = (email) => q('SELECT cliente FROM accesos WHERE email = ?').all(clave(email)).map((a) => a.cliente);
  const miembros = () => q('SELECT * FROM miembros ORDER BY email').all().map((m) => ({ ...m, clientes: accesosDe(m.email), fijo: m.email === raiz }));

  function guardarMiembro({ email, nombre, rol, clientes: lista }) {
    const e = clave(email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 200) throw new Error('Revisa el correo.');
    if (!Object.hasOwn(ROLES, rol)) throw new Error('Elige un rol.');
    if (e === raiz && rol !== 'admin') throw new Error('El administrador principal no puede cambiar de rol.');
    transaccion(() => {
      q(`INSERT INTO miembros (email, nombre, rol, creado) VALUES (?, ?, ?, ?)
         ON CONFLICT(email) DO UPDATE SET nombre = excluded.nombre, rol = excluded.rol`).run(e, String(nombre || '').trim().slice(0, 80), rol, ahora());
      q('DELETE FROM accesos WHERE email = ?').run(e);
      for (const c of new Set(lista || [])) if (cliente(c)) q('INSERT INTO accesos VALUES (?, ?)').run(e, c);
    });
  }

  function quitarMiembro(email) {
    if (clave(email) === raiz) throw new Error('El administrador principal no se puede quitar.');
    q('DELETE FROM miembros WHERE email = ?').run(clave(email));
  }

  // Convierte la sesión de Postiz en una persona con permisos, o null si no tiene acceso.
  // La primera vez se amarra a su cuenta de Postiz: si después otra cuenta usa el mismo
  // correo, no hereda sus permisos.
  function identificar(usuario) {
    const e = clave(usuario?.email);
    if (!e || !usuario.id) return null;
    let m = miembro(e);
    if (!m && raiz && e === raiz) {
      guardarMiembro({ email: e, nombre: usuario.name, rol: 'admin', clientes: [] });
      m = miembro(e);
    }
    if (!m) return null;
    if (!m.postiz_id) q('UPDATE miembros SET postiz_id = ? WHERE email = ?').run(String(usuario.id), e);
    else if (m.postiz_id !== String(usuario.id)) return null;
    return persona(m);
  }

  // La persona con sus permisos de este momento, sin sesión (para el conector de Claude).
  function porEmail(email) {
    const m = miembro(email);
    return m ? persona(m) : null;
  }

  function persona(m) {
    const e = m.email;
    const ids = new Set(accesosDe(e));
    const esAdmin = m.rol === 'admin';
    const ve = (id) => esAdmin || ids.has(id);
    return {
      email: e,
      nombre: m.nombre || e,
      rol: m.rol,
      esAdmin,
      estratega: esAdmin || m.rol === 'estratega',
      ve,
      veNombre(nombre) {
        if (esAdmin) return true;
        const c = clientePorNombre(nombre);
        return !!c && ids.has(c.id);
      },
      clientes: () => clientes().filter((c) => ve(c.id)),
    };
  }

  // ----- Documentos con versión -----
  const fila = (d) => (d ? { ...d, datos: JSON.parse(d.datos) } : null);
  const doc = (id) => fila(q('SELECT * FROM docs WHERE id = ? AND borrado = 0').get(String(id || '')));
  const docs = (cli, tipo) => q('SELECT * FROM docs WHERE cliente = ? AND tipo = ? AND borrado = 0 ORDER BY creado, id').all(cli, tipo).map(fila);
  const titulo = (d) => d.nombre || d.titulo || '';

  function anotar(autor, accion, tipo, id, cli, resumen = '', antes = null) {
    q('INSERT INTO historial (fecha, autor, accion, tipo, doc, cliente, resumen, antes) VALUES (?,?,?,?,?,?,?,?)')
      .run(ahora(), autor, accion, tipo, id, cli || null, String(resumen).slice(0, 200), antes === null ? null : JSON.stringify(antes));
  }

  function crear(tipo, cli, datos, autor) {
    const id = nuevoId();
    transaccion(() => {
      q('INSERT INTO docs VALUES (?,?,?,?,1,?,?,?,0)').run(id, tipo, cli, JSON.stringify(datos), autor, ahora(), ahora());
      anotar(autor, 'creó', tipo, id, cli, titulo(datos));
    });
    return doc(id);
  }

  // Solo guarda si nadie cambió el documento desde que se abrió. Devuelve null si hubo choque.
  function cambiar(id, version, datos, autor, accion = 'cambió') {
    return transaccion(() => {
      const previo = doc(id);
      if (!previo || previo.version !== Number(version)) return null;
      q('UPDATE docs SET datos = ?, version = version + 1, autor = ?, actualizado = ? WHERE id = ?').run(JSON.stringify(datos), autor, ahora(), id);
      anotar(autor, accion, previo.tipo, id, previo.cliente, titulo(datos), previo.datos);
      return doc(id);
    });
  }

  function borrar(id, version, autor) {
    return transaccion(() => {
      const previo = doc(id);
      if (!previo || previo.version !== Number(version)) return false;
      q('UPDATE docs SET borrado = 1 WHERE id = ?').run(id);
      anotar(autor, 'quitó', previo.tipo, id, previo.cliente, titulo(previo.datos), previo.datos);
      return true;
    });
  }

  const historial = (limite = 100) =>
    q(`SELECT h.fecha, h.autor, h.accion, h.tipo, h.resumen, c.nombre AS cliente
       FROM historial h LEFT JOIN clientes c ON c.id = h.cliente ORDER BY h.n DESC LIMIT ?`).all(limite);

  return {
    raiz, clientes, cliente, clientePorNombre, asegurarCliente, miembro, miembros, guardarMiembro, quitarMiembro,
    identificar, porEmail, doc, docs, crear, cambiar, borrar, anotar, historial, cerrar: () => db.close(),
  };
}

module.exports = { abrir, ROLES };
