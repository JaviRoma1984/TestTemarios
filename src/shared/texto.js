'use strict';
/* Utilidades para comparar textos. */

function sinAcentos(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Minúsculas, sin tildes, solo letras y números separados por un espacio. */
function normalizar(s) {
  return sinAcentos(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

module.exports = { sinAcentos, normalizar };
