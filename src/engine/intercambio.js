'use strict';
/*
 * Exportar e importar un temario con sus preguntas, en un archivo «.testtemario» (JSON comprimido).
 * No lleva la clave de Gemini ni el historial de tests. Lo que se importa puede venir de otra persona,
 * así que se revisa campo a campo y todos los identificadores se crean de nuevo.
 */
const fs = require('fs');
const zlib = require('zlib');

const FORMATO = 'testtemarios';
const VERSION = 1;
const MAX_ARCHIVO = 100 * 1024 * 1024;
const MAX_DESCOMPRIMIDO = 300 * 1024 * 1024;

const texto = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const entero = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);

function exportar(store, id, ruta) {
  const t = store.temario(id);
  const textos = store.texto(id);
  const preguntas = store.preguntas(id);
  const paquete = {
    formato: FORMATO,
    version: VERSION,
    exportado: new Date().toISOString(),
    temario: { nombre: t.nombre, temas: t.temas },
    texto: textos,
    preguntas,
  };
  fs.writeFileSync(ruta, zlib.gzipSync(Buffer.from(JSON.stringify(paquete), 'utf8')));
  return { ruta, nombre: t.nombre, temas: t.temas.length, preguntas: preguntas.length };
}

function abrir(ruta) {
  const malo = () => new Error('Ese archivo no es un temario exportado por TestTemarios, o está dañado.');
  if (fs.statSync(ruta).size > MAX_ARCHIVO) throw new Error('El archivo es demasiado grande.');
  let p;
  try {
    p = JSON.parse(zlib.gunzipSync(fs.readFileSync(ruta), { maxOutputLength: MAX_DESCOMPRIMIDO }).toString('utf8'));
  } catch (e) {
    throw malo();
  }
  if (!p || p.formato !== FORMATO || !p.temario || !Array.isArray(p.temario.temas) || !p.temario.temas.length) throw malo();
  if (p.version !== VERSION) throw new Error('El archivo lo ha creado una versión más nueva de TestTemarios. Actualiza el programa.');
  return p;
}

/** Crea un temario nuevo a partir del archivo; nunca pisa uno existente. */
function importar(store, ruta) {
  const p = abrir(ruta);
  const nuevosTemas = new Map(); // id del archivo → id nuevo
  const textos = {};
  const temas = p.temario.temas.slice(0, 500).map((tema) => {
    const id = store.nuevoId();
    nuevosTemas.set(tema.id, id);
    const paginas = (p.texto && Array.isArray(p.texto[tema.id]) ? p.texto[tema.id] : [])
      .filter((pg) => pg && typeof pg.texto === 'string')
      .map((pg) => ({ pagina: entero(pg.pagina), texto: pg.texto }));
    textos[id] = paginas;
    return {
      id,
      numero: entero(tema.numero),
      titulo: texto(tema.titulo, 200) || 'Tema sin título',
      archivo: texto(tema.archivo, 200),
      desde: entero(tema.desde),
      hasta: entero(tema.hasta),
      caracteres: entero(tema.caracteres),
      // Se conserva qué partes ya tienen preguntas, para no volver a pedirlas.
      hechos: Array.isArray(tema.hechos) ? tema.hechos.map((h) => h === true) : [],
    };
  });

  const preguntas = [];
  for (const q of Array.isArray(p.preguntas) ? p.preguntas : []) {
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
      modelo: texto(q.modelo, 60),
      creada: texto(q.creada, 40),
    });
  }

  const usados = new Set(store.listar().map((t) => t.nombre));
  const base = texto(p.temario.nombre, 110).trim() || 'Temario importado';
  let nombre = base;
  for (let n = 2; usados.has(nombre); n++) nombre = `${base} (${n})`;

  const id = store.nuevoId();
  store.guardarTexto(id, textos);
  store.guardarPreguntas(id, preguntas);
  // El temario se escribe el último: hasta entonces no aparece en la lista.
  store.guardarTemario({ id, nombre, creado: new Date().toISOString(), temas });
  return { id, nombre, temas: temas.length, preguntas: preguntas.length };
}

module.exports = { exportar, importar, FORMATO };
