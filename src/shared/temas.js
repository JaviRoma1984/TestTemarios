'use strict';
/*
 * Separa un documento en temas.
 * Orden de preferencia: encabezados «Tema N» / «Unidad N» / «Lección N» → marcadores del PDF →
 * encabezados «Capítulo/Título/Bloque N» → un solo tema con el nombre del archivo.
 * Un «documento» es una lista de páginas: [{ n: 1, lineas: ['…'] }].
 */
const { normalizar } = require('./texto');

const NUMERO = '(\\d{1,3}|[IVXL]{1,7})(?![A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9])';
const RE_TEMA = new RegExp(
  '^\\s*(?:TEMA|Tema|tema|UNIDAD(?:\\s+DID[AÁ]CTICA)?|Unidad(?:\\s+[Dd]id[aá]ctica)?|LECCI[OÓ]N|Lecci[oó]n)\\s*(?:[Nn](?:[uú]m(?:ero)?)?\\.?\\s*[º°]?\\s*)?' +
    NUMERO + '\\s*[.:\\-–—)]*\\s*(.*)$'
);
const RE_CAPITULO = new RegExp(
  '^\\s*(?:CAP[IÍ]TULO|Cap[ií]tulo|BLOQUE|Bloque|T[IÍ]TULO|T[ií]tulo)\\s+' + NUMERO + '\\s*[.:\\-–—)]*\\s*(.*)$'
);
const RE_PUNTOS_INDICE = /(\.{4,}|…{2,}|(\. ){4,})\s*\d{0,4}\s*$/;

function aNumero(s) {
  if (/^\d+$/.test(s)) return Number(s);
  const v = { I: 1, V: 5, X: 10, L: 50 };
  let total = 0;
  for (let i = 0; i < s.length; i++) total += v[s[i]] < (v[s[i + 1]] || 0) ? -v[s[i]] : v[s[i]];
  return total;
}

/** Todas las líneas del documento en orden, con su página. */
function aplanar(paginas) {
  const lineas = [];
  for (const p of paginas) for (const t of p.lineas) lineas.push({ p: p.n, t });
  return lineas;
}

function buscarEncabezados(lineas, re) {
  const candidatos = [];
  const vistaPagina = new Map(); // página → nº de líneas vistas
  lineas.forEach((linea, i) => {
    const posicion = vistaPagina.get(linea.p) || 0;
    vistaPagina.set(linea.p, posicion + 1);
    if (linea.t.length > 180 || RE_PUNTOS_INDICE.test(linea.t)) return;
    const m = re.exec(linea.t);
    if (!m) return;
    const resto = m[2].trim();
    // «Tema 3 de la presente ley…» a principio de línea es texto, no un título.
    if (/^[a-záéíóúüñ,;]/.test(resto)) return;
    candidatos.push({ i, p: linea.p, numero: aNumero(m[1]), resto, fuerte: posicion < 3 || /^\s*(TEMA|UNIDAD|LECCI|CAP|BLOQUE|T[IÍ]TULO)/.test(linea.t) });
  });
  return candidatos;
}

/** De todos los candidatos, se queda con uno por número y en orden creciente (descarta índices y menciones). */
function elegirEncabezados(candidatos) {
  const porPagina = new Map();
  for (const c of candidatos) porPagina.set(c.p, (porPagina.get(c.p) || new Set()).add(c.numero));
  const indice = new Set([...porPagina].filter(([, nums]) => nums.size >= 3).map(([p]) => p));

  const numeros = [...new Set(candidatos.map((c) => c.numero))].sort((a, b) => a - b);
  const elegidos = [];
  let desde = -1;
  for (const numero of numeros) {
    const posibles = candidatos.filter((c) => c.numero === numero && c.i > desde);
    // Las páginas de índice solo valen si ese número no vuelve a aparecer fuera de ellas.
    const fuera = posibles.filter((c) => !indice.has(c.p));
    const grupo = fuera.length ? fuera : posibles;
    const elegido = grupo.find((c) => c.fuerte) || grupo[0];
    if (!elegido) continue;
    elegidos.push(elegido);
    desde = elegido.i;
  }
  return elegidos;
}

function tituloDe(lineas, encabezado, finExclusivo) {
  if (encabezado.resto.length >= 3) return encabezado.resto.replace(/\s+/g, ' ').replace(/[.:\s]+$/, '');
  for (let j = encabezado.i + 1; j < Math.min(finExclusivo, encabezado.i + 4); j++) {
    const t = lineas[j].t.trim();
    if (t.length >= 3 && t.length <= 160) return t.replace(/[.:\s]+$/, '');
  }
  return '';
}

/** Agrupa un tramo de líneas por página. */
function tramo(lineas, desde, hasta) {
  const paginas = [];
  for (let i = desde; i < hasta; i++) {
    const { p, t } = lineas[i];
    const ultima = paginas[paginas.length - 1];
    if (ultima && ultima.pagina === p) ultima.texto += '\n' + t;
    else paginas.push({ pagina: p, texto: t });
  }
  return paginas;
}

function crearTema(numero, titulo, paginas, incluir = true) {
  return {
    numero,
    titulo,
    incluir,
    desde: paginas.length ? paginas[0].pagina : 0,
    hasta: paginas.length ? paginas[paginas.length - 1].pagina : 0,
    paginas,
  };
}

function caracteres(tema) {
  return tema.paginas.reduce((s, p) => s + p.texto.length, 0);
}

function porEncabezados(lineas, encabezados) {
  const temas = [];
  const previo = tramo(lineas, 0, encabezados[0].i);
  if (previo.reduce((s, p) => s + p.texto.length, 0) > 3000) temas.push(crearTema(0, 'Introducción', previo, false));
  encabezados.forEach((e, k) => {
    const fin = k + 1 < encabezados.length ? encabezados[k + 1].i : lineas.length;
    temas.push(crearTema(e.numero, tituloDe(lineas, e, fin) || `Tema ${e.numero}`, tramo(lineas, e.i, fin)));
  });
  return temas;
}

function porMarcadores(lineas, marcadores) {
  const ordenados = marcadores
    .filter((m) => m.pagina > 0 && m.titulo && m.titulo.trim())
    .sort((a, b) => a.pagina - b.pagina)
    .filter((m, i, arr) => i === 0 || m.pagina !== arr[i - 1].pagina);
  if (ordenados.length < 2) return null;
  const cortes = ordenados.map((m) => {
    const i = lineas.findIndex((l) => l.p >= m.pagina);
    return { i: i === -1 ? lineas.length : i, titulo: m.titulo.trim() };
  });
  return cortes
    .map((c, k) => crearTema(k + 1, c.titulo, tramo(lineas, c.i, k + 1 < cortes.length ? cortes[k + 1].i : lineas.length)))
    .filter((t) => caracteres(t) > 200);
}

/**
 * @param {{paginas: {n:number, lineas:string[]}[], marcadores?: {titulo:string, pagina:number}[], nombre: string}} doc
 * @returns {{temas: object[], metodo: 'encabezados'|'marcadores'|'capitulos'|'archivo'}}
 */
function detectarTemas({ paginas, marcadores = [], nombre }) {
  const lineas = aplanar(paginas);
  const temas = elegirEncabezados(buscarEncabezados(lineas, RE_TEMA));
  if (temas.length >= 2) return { temas: porEncabezados(lineas, temas), metodo: 'encabezados' };

  if (temas.length === 1) {
    // Un PDF con un único tema (lo habitual en academias): todo el documento es ese tema.
    const e = temas[0];
    const titulo = tituloDe(lineas, e, lineas.length) || nombre;
    return { temas: [crearTema(e.numero, titulo, tramo(lineas, 0, lineas.length))], metodo: 'encabezados' };
  }

  const deMarcadores = porMarcadores(lineas, marcadores);
  if (deMarcadores && deMarcadores.length >= 2) return { temas: deMarcadores, metodo: 'marcadores' };

  const capitulos = elegirEncabezados(buscarEncabezados(lineas, RE_CAPITULO));
  if (capitulos.length >= 2) return { temas: porEncabezados(lineas, capitulos), metodo: 'capitulos' };

  return { temas: [crearTema(1, nombre, tramo(lineas, 0, lineas.length))], metodo: 'archivo' };
}

/** Parte un tema en dos empezando el segundo en la página indicada. Devuelve [a, b] o null si no se puede. */
function dividirTema(tema, pagina, titulo) {
  const antes = tema.paginas.filter((p) => p.pagina < pagina);
  const despues = tema.paginas.filter((p) => p.pagina >= pagina);
  if (!antes.length || !despues.length) return null;
  return [
    crearTema(tema.numero, tema.titulo, antes, tema.incluir),
    crearTema(tema.numero + 1, titulo || `Desde la página ${pagina}`, despues, true),
  ];
}

/** Une dos temas seguidos en uno (conserva el título y número del primero). */
function unirTemas(a, b) {
  const paginas = a.paginas.map((p) => ({ ...p }));
  for (const p of b.paginas) {
    const ultima = paginas[paginas.length - 1];
    if (ultima && ultima.pagina === p.pagina) ultima.texto += '\n' + p.texto;
    else paginas.push({ ...p });
  }
  return crearTema(a.numero, a.titulo, paginas, a.incluir);
}

module.exports = { detectarTemas, dividirTema, unirTemas, caracteres, normalizarTitulo: normalizar };
