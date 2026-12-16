'use strict';
/*
 * Exportar e importar un temario con sus preguntas y respuestas, en un .zip con dos archivos JSON.
 * No lleva el historial de tests. Lo que se importa puede venir de otra persona,
 * así que se revisa campo a campo y todos los identificadores se crean de nuevo.
 */
const fs = require('fs');
const crypto = require('crypto');
const zip = require('./zip');
const { normalizar } = require('../shared/texto');
const { huellaDe } = require('../shared/preguntas');

const FORMATO = 'testtemarios';
const VERSION = 1;
const ARCHIVOS = ['temario.json', 'preguntas.json'];
const MAX_ARCHIVO = 100 * 1024 * 1024;
const MAX_DESCOMPRIMIDO = 300 * 1024 * 1024;

const texto = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const entero = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);

function exportar(store, id, ruta) {
  const t = store.temario(id);
  const preguntas = store.preguntas(id);
  const contenido = [
    { formato: FORMATO, version: VERSION, exportado: new Date().toISOString(), nombre: t.nombre, temas: t.temas },
    preguntas,
  ];
  fs.writeFileSync(ruta, zip.crear(ARCHIVOS.map((nombre, i) => ({ nombre, datos: Buffer.from(JSON.stringify(contenido[i]), 'utf8') }))));
  return { ruta, nombre: t.nombre, temas: t.temas.length, preguntas: preguntas.length };
}

function abrir(ruta) {
  const malo = () => new Error('Ese archivo no es un temario exportado por TestTemarios, o está dañado.');
  if (fs.statSync(ruta).size > MAX_ARCHIVO) throw new Error('El archivo es demasiado grande.');
  let temario, preguntas;
  try {
    const dentro = zip.leer(fs.readFileSync(ruta), { nombres: ARCHIVOS, maxTotal: MAX_DESCOMPRIMIDO });
    [temario, preguntas] = ARCHIVOS.map((n) => JSON.parse(dentro.get(n).toString('utf8')));
  } catch (e) {
    throw malo();
  }
  if (!temario || temario.formato !== FORMATO || !Array.isArray(temario.temas) || !temario.temas.length) throw malo();
  if (temario.version !== VERSION) throw new Error('El archivo lo ha creado una versión más nueva de TestTemarios. Actualiza el programa.');
  return { temario, preguntas: Array.isArray(preguntas) ? preguntas : [] };
}

/** Lo que identifica a un temario son sus preguntas: da igual cómo se llame o el orden. */
function huella(preguntas) {
  if (!preguntas.length) return '';
  return crypto.createHash('sha256').update(preguntas.map(huellaDe).sort().join('\n')).digest('hex');
}

/**
 * Crea un temario nuevo a partir del archivo. Si ya hay uno con las mismas preguntas o el mismo
 * nombre no crea nada y devuelve {yaExiste, mismoContenido}.
 */
function importar(store, ruta) {
  const p = abrir(ruta);
  const nuevosTemas = new Map(); // id del archivo → id nuevo
  const temas = p.temario.temas.slice(0, 500).map((tema) => {
    const id = store.nuevoId();
    nuevosTemas.set(tema.id, id);
    return { id, numero: entero(tema.numero), titulo: texto(tema.titulo, 200) || 'Tema sin título' };
  });
  const nombre = texto(p.temario.nombre, 120).trim() || 'Temario importado';

  const preguntas = [];
  for (const q of p.preguntas) {
    if (!q || !nuevosTemas.has(q.temaId)) continue;
    const enunciado = texto(q.enunciado, 2000);
    const correcta = texto(q.correcta, 1000);
    const incorrectas = Array.isArray(q.incorrectas) ? q.incorrectas.map((o) => texto(o, 1000)).filter(Boolean) : [];
    if (!enunciado || !correcta || incorrectas.length !== 3) continue;
    preguntas.push({
      id: store.nuevoId(),
      temaId: nuevosTemas.get(q.temaId),
      enunciado,
      correcta,
      incorrectas,
      explicacion: texto(q.explicacion, 2000),
      cita: texto(q.cita, 1000),
      pagina: entero(q.pagina),
      creada: texto(q.creada, 40),
    });
  }

  const suya = huella(preguntas);
  const guardados = store.listar();
  const igual = suya && guardados.find((t) => huella(store.preguntas(t.id)) === suya);
  const repetido = igual || guardados.find((t) => normalizar(t.nombre) === normalizar(nombre));
  if (repetido) return { yaExiste: repetido.nombre, mismoContenido: !!igual };

  const id = store.nuevoId();
  store.guardarPreguntas(id, preguntas);
  // El temario se escribe el último: hasta entonces no aparece en la lista.
  store.guardarTemario({ id, nombre, creado: new Date().toISOString(), temas });
  return { id, nombre, temas: temas.length, preguntas: preguntas.length };
}

module.exports = { exportar, importar, FORMATO, ARCHIVOS };
