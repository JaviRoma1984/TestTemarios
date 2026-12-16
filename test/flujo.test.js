'use strict';
/* Recorrido completo sin ventana: archivo de Claude → test → historial → exportar → borrar. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zip = require('../src/engine/zip');
const { Store } = require('../src/engine/store');
const { crearApp } = require('../src/engine/app');
const { deClaude, escribir } = require('./ayudas');

function montar() {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-'));
  const app = crearApp({ store: new Store(carpeta) });
  return {
    carpeta,
    app,
    archivo: (datos, nombre = 'preguntas.json') => escribir(path.join(carpeta, nombre), datos),
    cerrar: () => fs.rmSync(carpeta, { recursive: true, force: true }),
  };
}

const con = (fn) => () => {
  const x = montar();
  try {
    fn(x);
  } finally {
    x.cerrar();
  }
};

test('de principio a fin', con((x) => {
  const r = x.app.importarTemario(x.archivo(deClaude({ 1: 6, 2: 3, 3: 3 })));
  assert.deepStrictEqual([r.temas, r.preguntas, r.descartadas, r.anadidas], [3, 12, 0, false]);
  const id = r.id;
  const temaId = x.app.temario(id).temas[0].id;

  // Test de un tema fallando todo.
  const test1 = x.app.crearTest(id, { tipo: 'tema', temaId, n: 4 });
  assert.strictEqual(test1.items.length, 4);
  for (const i of test1.items) assert.match(i.opciones[i.correcta], /^Correcta /, 'sabe cuál es la verdadera');
  test1.items.forEach((i) => (i.respuesta = (i.correcta + 1) % 4));
  const intento = x.app.terminarTest(id, { ...test1, modo: 'examen', duracionSeg: 30 });
  assert.strictEqual(intento.resultado.nota, 0);
  assert.strictEqual(x.app.temario(id).falladas, 4);

  const repaso = x.app.crearTest(id, { tipo: 'fallos' });
  assert.strictEqual(repaso.items.length, 4);
  repaso.items.forEach((i) => (i.respuesta = i.correcta));
  assert.strictEqual(x.app.terminarTest(id, repaso).resultado.nota, 10);
  assert.strictEqual(x.app.temario(id).falladas, 0);

  const repetido = x.app.crearTest(id, { tipo: 'repetir', intentoId: intento.id });
  assert.deepStrictEqual(repetido.items.map((i) => i.qid).sort(), intento.items.map((i) => i.qid).sort());

  const simulacro = x.app.crearTest(id, { tipo: 'simulacro', n: 6 });
  assert.strictEqual(new Set(simulacro.items.map((i) => i.temaId)).size, 3);

  // Repetir un examen general vuelve a sortear (con las preguntas que pide el ajuste).
  const general = x.app.terminarTest(id, x.app.crearTest(id, { tipo: 'simulacro', n: 6 }));
  const otro = x.app.crearTest(id, { tipo: 'repetir', intentoId: general.id });
  assert.strictEqual(otro.tipo, 'simulacro');
  assert.strictEqual(otro.items.length, 12, 'pide 100 y salen las 12 que hay');
  x.app.borrarIntento(id, general.id);

  // Tests numerados de un tema: fijos, y el historial recuerda cuál fue.
  x.app.guardarAjustes({ testTema: 5 });
  assert.deepStrictEqual(x.app.temario(id).temas[0].tests, [5, 1]);
  const t2 = x.app.crearTest(id, { tipo: 'tema', temaId, parte: 2 });
  assert.match(t2.titulo, / · Test 2$/);
  assert.deepStrictEqual(
    t2.items.map((i) => i.qid).sort(),
    x.app.crearTest(id, { tipo: 'tema', temaId, parte: 2 }).items.map((i) => i.qid).sort(),
    'el Test 2 es siempre el mismo'
  );

  x.app.borrarPregunta(id, simulacro.items[0].qid);
  assert.strictEqual(x.app.temario(id).totalPreguntas, 11);
  assert.strictEqual(x.app.temario(id).historial.length, 2);
  assert.strictEqual(x.app.intento(id, intento.id).items.length, 4, 'el historial guarda su propia copia');

  x.app.borrarTemario(id);
  assert.strictEqual(x.app.estado().temarios.length, 0);
  assert.ok(!fs.existsSync(path.join(x.carpeta, 'temarios', id)));
}));

test('como máximo 50 preguntas por test de tema y 100 el examen general', con((x) => {
  const { id } = x.app.importarTemario(x.archivo(deClaude({ 1: 120, 2: 60, 3: 40 })));
  const d = x.app.temario(id);
  assert.deepStrictEqual(d.temas.map((t) => t.tests), [[50, 50, 20], [50, 10], [40]]);
  assert.strictEqual(x.app.crearTest(id, { tipo: 'simulacro' }).items.length, 100);
  assert.strictEqual(x.app.crearTest(id, { tipo: 'simulacro', n: 500 }).items.length, 100);
  assert.strictEqual(x.app.crearTest(id, { tipo: 'tema', temaId: d.temas[0].id, n: 500 }).items.length, 50);

  const ajustes = x.app.guardarAjustes({ testTema: 100, simulacroPreguntas: 300 });
  assert.deepStrictEqual([ajustes.testTema, ajustes.simulacroPreguntas], [50, 100], 'en ajustes no se puede pasar del tope');

  // El repaso de fallos también va de 50 en 50.
  const general = x.app.crearTest(id, { tipo: 'simulacro' });
  general.items.forEach((i) => (i.respuesta = null));
  x.app.terminarTest(id, general);
  assert.strictEqual(x.app.temario(id).falladas, 100);
  assert.strictEqual(x.app.crearTest(id, { tipo: 'fallos' }).items.length, 50);
}));

test('otro archivo del mismo temario suma solo lo nuevo, y avisando antes', con((x) => {
  const primero = x.archivo(deClaude({ 1: 3 }));
  const { id } = x.app.importarTemario(primero);

  const igual = x.app.importarTemario(primero);
  assert.deepStrictEqual([igual.yaExiste, igual.nuevas], ['Auxiliar de biblioteca', 0]);

  // Trae 2 preguntas nuevas del tema 1 (y 3 que ya están) y un tema 2 entero; el nombre, sin tildes ni mayúsculas.
  const mas = x.archivo(deClaude({ 1: 5, 2: 4 }, 'AUXILIAR DE BIBLIOTECA'), 'mas.json');
  const aviso = x.app.importarTemario(mas);
  assert.deepStrictEqual([aviso.yaExiste, aviso.nuevas, aviso.temasNuevos, aviso.ruta], ['Auxiliar de biblioteca', 6, 1, mas]);
  assert.strictEqual(x.app.temario(id).totalPreguntas, 3, 'sin permiso no toca nada');

  const r = x.app.importarTemario(mas, { anadir: true });
  assert.deepStrictEqual([r.id, r.preguntas, r.temas, r.anadidas], [id, 6, 2, true]);
  assert.deepStrictEqual(x.app.temario(id).temas.map((t) => [t.numero, t.preguntas]), [[1, 5], [2, 4]]);
  assert.strictEqual(x.app.estado().temarios.length, 1);
  assert.match(x.app.instrucciones(id), /- 2\. El archivo municipal \(4\)/);
}));

test('admite el archivo entre comillas de código y explica por qué rechaza los malos', con((x) => {
  const json = JSON.stringify(deClaude({ 1: 2 }, 'Envuelto'));
  assert.strictEqual(x.app.importarTemario(x.archivo(`﻿Aquí tienes:\n\`\`\`json\n${json}\n\`\`\`\n`, 'a.json')).preguntas, 2);
  assert.throws(() => x.app.importarTemario(x.archivo(json.slice(0, -40), 'b.json')), /cortado/);
  assert.throws(() => x.app.importarTemario(x.archivo({ preguntas: [] }, 'c.json')), /formato/);
  const malas = deClaude({ 1: 1 }, 'Malas');
  malas.temas[0].preguntas[0].incorrectas.pop();
  assert.throws(() => x.app.importarTemario(x.archivo(malas, 'd.json')), /ninguna pregunta válida/);
  malas.temas[0].preguntas.push(deClaude({ 1: [2, 2] }).temas[0].preguntas[0]);
  assert.strictEqual(x.app.importarTemario(x.archivo(malas, 'e.json')).descartadas, 1);
  assert.strictEqual(x.app.estado().temarios.length, 2);
}));

test('exportar e importar conserva temas, preguntas y respuestas', con((x) => {
  const { id } = x.app.importarTemario(x.archivo(deClaude({ 1: 3, 2: 3, 3: 3 })));
  x.app.terminarTest(id, x.app.crearTest(id, { tipo: 'simulacro' }));

  const ruta = path.join(x.carpeta, 'copia.zip');
  assert.strictEqual(x.app.exportarTemario(id, ruta).preguntas, 9);
  assert.strictEqual(fs.readFileSync(ruta).subarray(0, 2).toString(), 'PK', 'es un zip');

  assert.deepStrictEqual(x.app.importarTemario(ruta), { yaExiste: 'Auxiliar de biblioteca', mismoContenido: true }, 'no duplica');
  x.app.renombrarTemario(id, 'Otro nombre');
  assert.deepStrictEqual(x.app.importarTemario(ruta), { yaExiste: 'Otro nombre', mismoContenido: true }, 'lo reconoce aunque cambie el nombre');
  assert.strictEqual(x.app.estado().temarios.length, 1);

  x.app.borrarTemario(id);
  const copia = x.app.importarTemario(ruta);
  assert.strictEqual(copia.nombre, 'Auxiliar de biblioteca');
  assert.notStrictEqual(copia.id, id);
  const d = x.app.temario(copia.id);
  assert.deepStrictEqual([d.temas.length, d.totalPreguntas, d.historial.length], [3, 9, 0]);
  const test2 = x.app.crearTest(copia.id, { tipo: 'tema', temaId: d.temas[0].id });
  assert.strictEqual(test2.items.length, 3);
  for (const item of test2.items) assert.ok(item.opciones[item.correcta].startsWith('Correcta') && item.cita);
}));

test('rechaza zips que no son un temario y no se fía de sus identificadores', con((x) => {
  const malo = path.join(x.carpeta, 'malo.zip');
  const zipear = (archivos) => fs.writeFileSync(malo, zip.crear(Object.entries(archivos).map(([nombre, v]) => ({ nombre, datos: Buffer.from(JSON.stringify(v)) }))));
  fs.writeFileSync(malo, 'esto no es nada');
  assert.throws(() => x.app.importarTemario(malo), /no es un temario/);
  zipear({ 'fotos.json': [] });
  assert.throws(() => x.app.importarTemario(malo), /no es un temario/);
  zipear({ 'temario.json': { formato: 'otra-cosa' }, 'preguntas.json': [] });
  assert.throws(() => x.app.importarTemario(malo), /no es un temario/);
  zipear({
    'temario.json': { formato: 'testtemarios', version: 1, id: '..\\..\\fuera', nombre: 'Trampa', temas: [{ id: '../x', numero: 1, titulo: 'Uno' }] },
    'preguntas.json': [{ temaId: '../x', enunciado: '¿Sin opciones?', correcta: 'a', incorrectas: ['b'] }],
  });
  const r = x.app.importarTemario(malo);
  assert.match(r.id, /^[a-z0-9-]+$/);
  assert.strictEqual(r.preguntas, 0, 'las preguntas incompletas no entran');
  assert.deepStrictEqual(fs.readdirSync(path.join(x.carpeta, 'temarios')), [r.id]);
}));

test('al pasar de la versión con Gemini borra la clave guardada y conserva el resto', con((x) => {
  const ruta = path.join(x.carpeta, 'ajustes.json');
  fs.writeFileSync(ruta, JSON.stringify({ color: 'rosa', claveCifrada: 'abc', agotados: {}, modelo: 'auto', cobertura: 'maxima', simulacroPreguntas: 300 }));
  const app = crearApp({ store: new Store(x.carpeta) });
  const guardado = JSON.parse(fs.readFileSync(ruta, 'utf8'));
  assert.deepStrictEqual(Object.keys(guardado).sort(), ['color', 'simulacroPreguntas']);
  const { ajustes } = app.estado();
  assert.deepStrictEqual([ajustes.color, ajustes.simulacroPreguntas, ajustes.testTema], ['rosa', 100, 50]);
}));
