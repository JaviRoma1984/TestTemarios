'use strict';
/* Del PDF al borrador de temario que el usuario revisa antes de guardar. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { leerPdf, recortarPdf } = require('./pdf');
const { detectarTemas, dividirTema, unirTemas, caracteres } = require('../shared/temas');

const PAGINAS_POR_PETICION = 8;
const MAX_BYTES = 200 * 1024 * 1024;

const nuevoId = () => crypto.randomBytes(5).toString('hex');

const nombreLimpio = (ruta) => path.basename(ruta).replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Calcula los temas de todos los archivos del borrador. */
function montarTemas(borrador) {
  const temas = [];
  let ultimo = borrador.primerNumero - 1;
  for (const archivo of borrador.archivos) {
    const { temas: hallados, metodo } = detectarTemas({
      paginas: archivo.paginas,
      marcadores: archivo.marcadores,
      nombre: archivo.nombre,
    });
    for (const tema of hallados) {
      if (!tema.paginas.length || !caracteres(tema)) continue;
      let numero = tema.numero;
      if (numero !== 0) {
        // El número del encabezado manda; si se repite o no lo hay, sigue la numeración.
        if (metodo === 'archivo' || metodo === 'marcadores' || numero <= ultimo) numero = ultimo + 1;
        ultimo = numero;
      }
      temas.push({ ...tema, numero, id: nuevoId(), archivo: archivo.nombre });
    }
  }
  return temas;
}

async function importar(rutas, { primerNumero = 1, avance } = {}) {
  const ordenadas = [...rutas].sort((a, b) => path.basename(a).localeCompare(path.basename(b), 'es', { numeric: true }));
  if (!ordenadas.length) throw new Error('No se ha elegido ningún PDF.');
  const archivos = [];
  for (const ruta of ordenadas) {
    if (!/\.pdf$/i.test(ruta)) throw new Error(`«${path.basename(ruta)}» no es un PDF.`);
    if (fs.statSync(ruta).size > MAX_BYTES) throw new Error(`«${path.basename(ruta)}» pesa más de 200 MB.`);
    const nombre = nombreLimpio(ruta);
    const leido = await leerPdf(fs.readFileSync(ruta), (hechas, total) => avance && avance({ archivo: nombre, hechas, total }));
    archivos.push({ nombre, ruta, ...leido });
  }
  const borrador = { id: nuevoId(), nombre: archivos[0].nombre, archivos, primerNumero, temas: [] };
  borrador.temas = montarTemas(borrador);
  return borrador;
}

/** Páginas escaneadas que quedan por transcribir. */
function escaneadasDe(borrador) {
  return borrador.archivos.reduce((s, a) => s + a.escaneadas.length, 0);
}

/** Pide a Gemini el texto de las páginas escaneadas, de 8 en 8, y vuelve a separar los temas. */
async function transcribir(borrador, cliente, { avance, signal } = {}) {
  const total = escaneadasDe(borrador);
  let hechas = 0;
  const esquema = {
    type: 'object',
    properties: {
      paginas: {
        type: 'array',
        items: { type: 'object', properties: { numero: { type: 'integer' }, texto: { type: 'string' } }, required: ['numero', 'texto'] },
      },
    },
    required: ['paginas'],
  };
  for (const archivo of borrador.archivos) {
    if (!archivo.escaneadas.length) continue;
    const datos = fs.readFileSync(archivo.ruta);
    const pendientes = [...archivo.escaneadas];
    while (pendientes.length) {
      const grupo = pendientes.slice(0, PAGINAS_POR_PETICION);
      const recorte = await recortarPdf(datos, grupo);
      const texto =
        `Transcribe el texto de cada una de las ${grupo.length} páginas de este PDF escaneado, tal cual, sin resumir ni comentar. ` +
        'Numera las páginas desde 1 en el orden del PDF adjunto. Separa las líneas con saltos de línea. ' +
        'Si una página está en blanco, deja su texto vacío. Responde en JSON: {"paginas":[{"numero":1,"texto":"…"}]}';
      const r = await cliente.generar({
        partes: [{ inlineData: { mimeType: 'application/pdf', data: recorte.toString('base64') } }, { text: texto }],
        esquema,
        signal,
      });
      for (const p of r.datos.paginas || []) {
        const original = grupo[Number(p.numero) - 1];
        if (!original) continue;
        const lineas = String(p.texto || '').split('\n').map((l) => l.trim()).filter(Boolean);
        if (lineas.length) archivo.paginas[original - 1].lineas = lineas;
      }
      archivo.escaneadas = archivo.escaneadas.filter((n) => !grupo.includes(n));
      pendientes.splice(0, grupo.length);
      hechas += grupo.length;
      if (avance) avance({ archivo: archivo.nombre, hechas, total });
    }
  }
  borrador.temas = montarTemas(borrador);
}

/** Lo que ve la pantalla de revisión (sin el texto completo). */
function vistaBorrador(borrador) {
  return {
    id: borrador.id,
    nombre: borrador.nombre,
    temarioId: borrador.temarioId || null,
    archivos: borrador.archivos.map((a) => ({ nombre: a.nombre, paginas: a.total, escaneadas: a.escaneadas.length })),
    escaneadas: escaneadasDe(borrador),
    temas: borrador.temas.map((t) => ({
      id: t.id,
      numero: t.numero,
      titulo: t.titulo,
      incluir: t.incluir,
      archivo: t.archivo,
      desde: t.desde,
      hasta: t.hasta,
      caracteres: caracteres(t),
      muestra: (t.paginas[0] ? t.paginas[0].texto : '').slice(0, 220),
    })),
  };
}

function cambiarTema(borrador, temaId, { titulo, incluir }) {
  const t = borrador.temas.find((x) => x.id === temaId);
  if (!t) return;
  if (typeof titulo === 'string') t.titulo = titulo.slice(0, 200);
  if (typeof incluir === 'boolean') t.incluir = incluir;
}

function unirConAnterior(borrador, temaId) {
  const i = borrador.temas.findIndex((x) => x.id === temaId);
  if (i < 1) return;
  const a = borrador.temas[i - 1];
  const b = borrador.temas[i];
  if (a.archivo !== b.archivo) throw new Error('Solo se pueden unir temas del mismo PDF.');
  borrador.temas.splice(i - 1, 2, { ...unirTemas(a, b), id: a.id, archivo: a.archivo });
}

function dividir(borrador, temaId, pagina) {
  const i = borrador.temas.findIndex((x) => x.id === temaId);
  if (i === -1) return;
  const t = borrador.temas[i];
  const partes = dividirTema(t, Number(pagina));
  if (!partes) throw new Error(`Escribe una página entre ${t.desde + 1} y ${t.hasta}.`);
  borrador.temas.splice(i, 1, { ...partes[0], id: t.id, archivo: t.archivo }, { ...partes[1], id: nuevoId(), archivo: t.archivo });
  // Renumera los siguientes para que no queden dos temas con el mismo número.
  for (let k = i + 1; k < borrador.temas.length; k++) {
    const previo = borrador.temas[k - 1].numero;
    if (borrador.temas[k].numero <= previo) borrador.temas[k].numero = previo + 1;
  }
}

module.exports = { importar, transcribir, vistaBorrador, cambiarTema, unirConAnterior, dividir, escaneadasDe };
