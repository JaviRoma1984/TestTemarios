'use strict';
/* Utilidades de texto: comparar, limpiar lo que se repite en las páginas y unir palabras partidas. */

function sinAcentos(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Para comparar textos: minúsculas, sin tildes, solo letras y números separados por un espacio. */
function normalizar(s) {
  return sinAcentos(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

const RE_NUMERO_PAGINA = /^\s*[-–—]?\s*(p[aá]g(ina)?\.?\s*)?\d{1,4}(\s*(\/|de)\s*\d{1,4})?\s*[-–—]?\s*$/i;
const RE_PARECE_TITULO = /^\s*(tema|unidad|lecci[oó]n|cap[ií]tulo|bloque|t[ií]tulo)\b/i;

/**
 * Quita cabeceras, pies y números de página: lo que se repite en los bordes de la mitad de las páginas o más.
 * Los títulos («Tema 3…») que se repiten como cabecera se conservan la primera vez.
 * @param {string[][]} paginas líneas de cada página
 * @returns {string[][]}
 */
function quitarRepetidos(paginas) {
  const clave = (l) => normalizar(l).replace(/\d+/g, '#');
  const cuenta = new Map();
  for (const lineas of paginas) {
    const bordes = new Set([...lineas.slice(0, 2), ...lineas.slice(-2)].map(clave));
    for (const k of bordes) cuenta.set(k, (cuenta.get(k) || 0) + 1);
  }
  const umbral = Math.max(3, Math.ceil(paginas.length * 0.5));
  const titulosVistos = new Set();
  return paginas.map((lineas) =>
    lineas.filter((l, i) => {
      const enBorde = i < 2 || i >= lineas.length - 2;
      if (!enBorde) return true;
      if (RE_NUMERO_PAGINA.test(l)) return false;
      const repetida = (cuenta.get(clave(l)) || 0) >= umbral;
      if (RE_PARECE_TITULO.test(l)) {
        const exacta = normalizar(l);
        const yaVisto = titulosVistos.has(exacta);
        titulosVistos.add(exacta);
        return !(repetida && yaVisto) && !(yaVisto && i < 2);
      }
      return !repetida;
    })
  );
}

/** Une las palabras cortadas con guion al final de línea («admi-» + «nistración»). */
function unirPartidas(lineas) {
  const salida = [];
  for (const linea of lineas) {
    const anterior = salida.length ? salida[salida.length - 1] : '';
    if (/[a-záéíóúüñ]-$/.test(anterior) && /^[a-záéíóúüñ]/.test(linea)) {
      const corte = linea.indexOf(' ');
      const resto = corte === -1 ? '' : linea.slice(corte + 1);
      salida[salida.length - 1] = anterior.slice(0, -1) + (corte === -1 ? linea : linea.slice(0, corte));
      if (resto) salida.push(resto);
    } else {
      salida.push(linea);
    }
  }
  return salida;
}

module.exports = { sinAcentos, normalizar, quitarRepetidos, unirPartidas };
