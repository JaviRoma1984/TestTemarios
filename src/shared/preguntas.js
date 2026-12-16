'use strict';
/*
 * Revisa las preguntas que llegan en el archivo de Claude. Las que no sirven para un test
 * (sin 4 opciones distintas, con «todas las anteriores», repetidas…) se descartan.
 */
const { normalizar } = require('./texto');

const RE_PROHIBIDAS = /\b(todas|ninguna) (de )?las (anteriores|respuestas|opciones)\b|\b(todas|ninguna) (es|son) (correctas?|ciertas?|falsas?)\b|\blas? (opcion|opciones|respuestas?) [abcd]\b|^[abcd] y [abcd]\b/;

const limpiar = (s, max = 2000) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * Dos preguntas son la misma si coinciden el enunciado y las cuatro opciones, en cualquier orden.
 * (Con el enunciado solo no basta: «Señale la respuesta correcta» se repite con opciones distintas.)
 */
function huellaDe(q) {
  return [normalizar(q.enunciado), ...[q.correcta, ...q.incorrectas].map(normalizar).sort()].join('|');
}

/**
 * @param {object[]} recibidas
 * @param {Set<string>} [vistas] huellas de las que ya se tienen; las aceptadas se añaden
 * @returns {{validas: object[], descartadas: number, repetidas: number}}
 */
function validar(recibidas, vistas = new Set()) {
  const validas = [];
  let descartadas = 0;
  let repetidas = 0;
  for (const q of Array.isArray(recibidas) ? recibidas : []) {
    const enunciado = limpiar(q && q.enunciado);
    let opciones = q ? [q.correcta, ...(Array.isArray(q.incorrectas) ? q.incorrectas : [])].map((o) => limpiar(o, 1000)) : [];
    if (opciones.every((o) => /^[a-dA-D]\)\s+/.test(o))) opciones = opciones.map((o) => o.replace(/^[a-dA-D]\)\s+/, ''));
    if (
      enunciado.length < 10 ||
      opciones.length !== 4 ||
      opciones.some((o) => !o) ||
      new Set(opciones.map(normalizar)).size !== 4 ||
      opciones.some((o) => RE_PROHIBIDAS.test(normalizar(o)))
    ) {
      descartadas++;
      continue;
    }
    const buena = {
      enunciado,
      correcta: opciones[0],
      incorrectas: opciones.slice(1),
      explicacion: limpiar(q.explicacion),
      cita: limpiar(q.cita, 1000),
      pagina: Number.isInteger(Number(q.pagina)) && Number(q.pagina) > 0 ? Number(q.pagina) : 0,
    };
    const huella = huellaDe(buena);
    if (vistas.has(huella)) {
      repetidas++;
      continue;
    }
    vistas.add(huella);
    validas.push(buena);
  }
  return { validas, descartadas, repetidas };
}

module.exports = { validar, huellaDe, limpiar };
