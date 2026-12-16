'use strict';
/* Leer el texto y los marcadores de un PDF, y recortar páginas (para los PDF escaneados). */
const path = require('path');
const { pathToFileURL } = require('url');
const { quitarRepetidos, unirPartidas } = require('../shared/texto');

let pdfjsPromesa = null;
function cargarPdfjs() {
  if (!pdfjsPromesa) pdfjsPromesa = import('pdfjs-dist/legacy/build/pdf.mjs');
  return pdfjsPromesa;
}

function carpetaPdfjs(nombre) {
  const base = path.dirname(require.resolve('pdfjs-dist/package.json'));
  return pathToFileURL(path.join(base, nombre)).href + '/';
}

/** Reconstruye las líneas de una página a partir de los trocitos de texto que da pdf.js. */
function lineasDe(items) {
  const lineas = [];
  let actual = '';
  let y = null;
  let finX = 0;
  const cerrar = () => {
    const t = actual.replace(/\s+/g, ' ').trim();
    if (t) lineas.push(t);
    actual = '';
  };
  for (const it of items) {
    if (typeof it.str !== 'string') continue;
    const x = it.transform[4];
    const iy = it.transform[5];
    const alto = Math.abs(it.transform[3]) || it.height || 10;
    if (y !== null && Math.abs(iy - y) > alto * 0.6) cerrar();
    else if (actual && x - finX > alto * 0.15 && !actual.endsWith(' ') && !it.str.startsWith(' ')) actual += ' ';
    if (it.str) {
      actual += it.str;
      y = iy;
      finX = x + it.width;
    }
    if (it.hasEOL) {
      cerrar();
      y = null;
    }
  }
  cerrar();
  return lineas;
}

async function marcadoresDe(doc) {
  const indice = await doc.getOutline().catch(() => null);
  if (!indice) return [];
  const salida = [];
  // Si el primer nivel es un único «libro» que lo contiene todo, se usa el segundo.
  const nivel = indice.length === 1 && indice[0].items && indice[0].items.length > 1 ? indice[0].items : indice;
  for (const marca of nivel.slice(0, 200)) {
    try {
      const destino = typeof marca.dest === 'string' ? await doc.getDestination(marca.dest) : marca.dest;
      if (!destino) continue;
      const n = typeof destino[0] === 'number' ? destino[0] : await doc.getPageIndex(destino[0]);
      salida.push({ titulo: String(marca.title || '').trim(), pagina: n + 1 });
    } catch (e) {
      /* marcador roto: se ignora */
    }
  }
  return salida;
}

/**
 * @param {Buffer} datos contenido del PDF
 * @param {(hechas:number, total:number)=>void} [avance]
 * @returns {Promise<{paginas:{n:number, lineas:string[]}[], marcadores:object[], total:number, escaneadas:number[]}>}
 */
async function leerPdf(datos, avance) {
  const pdfjs = await cargarPdfjs();
  const tarea = pdfjs.getDocument({
    data: new Uint8Array(datos),
    cMapUrl: carpetaPdfjs('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: carpetaPdfjs('standard_fonts'),
    useSystemFonts: true,
    isEvalSupported: false,
    verbosity: 0,
  });
  let doc;
  try {
    doc = await tarea.promise;
  } catch (e) {
    if (e && e.name === 'PasswordException') throw new Error('El PDF está protegido con contraseña. Guárdalo sin contraseña y vuelve a intentarlo.');
    throw new Error('No se ha podido abrir el PDF (¿está dañado o no es un PDF?).');
  }
  try {
    const brutas = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const pagina = await doc.getPage(n);
      const contenido = await pagina.getTextContent();
      brutas.push(lineasDe(contenido.items));
      pagina.cleanup();
      if (avance) avance(n, doc.numPages);
    }
    // Página sin apenas texto = imagen escaneada (o en blanco).
    const escaneadas = [];
    brutas.forEach((l, i) => {
      if (l.join('').length < 60) escaneadas.push(i + 1);
    });
    const limpias = quitarRepetidos(brutas).map((l, i) => ({ n: i + 1, lineas: unirPartidas(l) }));
    return { paginas: limpias, marcadores: await marcadoresDe(doc), total: doc.numPages, escaneadas };
  } finally {
    await tarea.destroy();
  }
}

/** Devuelve un PDF con solo las páginas indicadas (numeradas desde 1). */
async function recortarPdf(datos, numeros) {
  const { PDFDocument } = require('pdf-lib');
  const origen = await PDFDocument.load(datos, { ignoreEncryption: true, updateMetadata: false });
  const nuevo = await PDFDocument.create();
  const copiadas = await nuevo.copyPages(origen, numeros.map((n) => n - 1));
  copiadas.forEach((p) => nuevo.addPage(p));
  return Buffer.from(await nuevo.save());
}

module.exports = { leerPdf, recortarPdf, lineasDe };
