// Quién hizo la petición en curso (para que el menú muestre solo lo que puede abrir).
const { AsyncLocalStorage } = require('node:async_hooks');

module.exports = new AsyncLocalStorage();
