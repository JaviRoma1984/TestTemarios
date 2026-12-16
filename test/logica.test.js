'use strict';
const test = require('node:test');
const assert = require('node:assert');
const P = require('../src/shared/preguntas');
const E = require('../src/shared/examen');
const { instrucciones } = require('../src/shared/instrucciones');
const { pregunta, deIA } = require('./ayudas');

const buena = (extra) => ({ ...pregunta(1, 1), ...extra });

test('revisa las preguntas: 4 opciones distintas, sin comodines ni repetidas', () => {
  const r = P.validar([
    buena(),
    buena({ enunciado: 'Pregunta con opciones iguales', incorrectas: ['Un mes', 'un mes.', 'Diez días'] }),
    buena({ enunciado: 'Pregunta con comodín prohibido', incorrectas: ['Un mes', 'Diez días', 'Todas las anteriores'] }),
    buena({ enunciado: 'Pregunta que nombra las letras', incorrectas: ['Un mes', 'Diez días', 'A y B'] }),
    buena({ enunciado: 'Le falta una opción falsa', incorrectas: ['Un mes', 'Diez días'] }),
    buena({ enunciado: 'No dice cuál es la buena', correcta: undefined }),
    buena(),
    null,
  ]);
  assert.strictEqual(r.validas.length, 1);
  assert.strictEqual(r.descartadas, 6);
  assert.strictEqual(r.repetidas, 1);
  assert.strictEqual(r.validas[0].correcta, 'Correcta 1-1');
});

test('el mismo enunciado con otras opciones es otra pregunta', () => {
  const r = P.validar([
    buena({ enunciado: 'Señale la respuesta correcta' }),
    { ...pregunta(1, 2), enunciado: 'Señale la respuesta correcta' },
  ]);
  assert.strictEqual(r.validas.length, 2);
});

test('quita las letras «a)» si vienen en todas las opciones', () => {
  const [q] = P.validar([buena({ correcta: 'a) Uno', incorrectas: ['b) Dos', 'c) Tres', 'd) Cuatro'] })]).validas;
  assert.deepStrictEqual([q.correcta, ...q.incorrectas], ['Uno', 'Dos', 'Tres', 'Cuatro']);
});

test('las instrucciones piden el formato y, al ampliar, respetan nombre y temas', () => {
  const nuevas = instrucciones({ porTest: 50 });
  assert.match(nuevas, /testtemarios-preguntas/);
  assert.match(nuevas, /"correcta"/);
  assert.match(nuevas, /guárdalas en un archivo \.json en el Escritorio de mi ordenador/);
  assert.match(nuevas, /TODAS las preguntas que dé de sí/);
  assert.match(nuevas, /tests de 50 como máximo/);
  assert.doesNotMatch(nuevas, /al menos \d+ preguntas/, 'sin número fijo de preguntas por tema');
  assert.doesNotMatch(nuevas, /YA TENGO/);
  assert.doesNotMatch(nuevas, /claude/i, 'vale para cualquier IA');
  const mas = instrucciones({ porTest: 30, temario: { nombre: 'Mi oposición', temas: [{ numero: 2, titulo: 'El archivo', preguntas: 12 }] } });
  assert.match(mas, /tests de 30 como máximo/);
  assert.match(mas, /Mi oposición/);
  assert.match(mas, /- 2\. El archivo \(12\)/);
  // El ejemplo de las propias instrucciones tiene la forma que se importa.
  assert.ok(Object.keys(deIA({ 1: 1 })).every((k) => nuevas.includes(`"${k}"`)));
});

const banco = Array.from({ length: 12 }, (_, i) => ({
  id: `q${i}`, temaId: `t${i % 3}`, enunciado: `p${i}`, correcta: 'bien', incorrectas: ['a', 'b', 'c'], explicacion: '', cita: '', pagina: 1,
}));

test('corrige con y sin penalización', () => {
  const items = [{ correcta: 0, respuesta: 0 }, { correcta: 0, respuesta: 0 }, { correcta: 0, respuesta: 1 }, { correcta: 0, respuesta: null }];
  assert.deepStrictEqual(E.corregir(items, { resta: 0 }), { aciertos: 2, fallos: 1, blancos: 1, total: 4, nota: 5, apto: true });
  const con = E.corregir(items, { resta: 1 / 3 });
  assert.strictEqual(con.nota, 4.17);
  assert.strictEqual(con.apto, false);
  assert.strictEqual(E.corregir([{ correcta: 0, respuesta: 1 }], { resta: 1 }).nota, 0, 'nunca negativa');
});

test('el examen general reparte entre temas y cambia de una vez a otra', () => {
  const distintos = new Set();
  for (let i = 0; i < 40; i++) {
    const elegidas = E.elegirSimulacro(banco, 6);
    const cuenta = {};
    for (const q of elegidas) cuenta[q.temaId] = (cuenta[q.temaId] || 0) + 1;
    assert.deepStrictEqual(cuenta, { t0: 2, t1: 2, t2: 2 });
    distintos.add(elegidas.map((q) => q.id).sort().join());
  }
  assert.ok(distintos.size > 1, 'no sale siempre el mismo examen');
  assert.strictEqual(E.elegirSimulacro(banco, 100).length, 12);
});

test('los tests de un tema no pasan del máximo y entre todos lo cubren sin repetir', () => {
  const preguntas = Array.from({ length: 120 }, (_, i) => ({ id: `q${i}` }));
  const tests = E.testsDeTema(preguntas, 50);
  assert.deepStrictEqual(tests.map((t) => t.length), [50, 50, 20]);
  assert.deepStrictEqual(tests.flat(), preguntas, 'están todas, una sola vez');
  assert.deepStrictEqual(E.testsDeTema(preguntas.slice(0, 12), 50).map((t) => t.length), [12], 'con pocas, un solo test');
  assert.deepStrictEqual(E.testsDeTema([], 50), []);
});

test('salen antes las no vistas y las falladas; el repaso coge solo los fallos vigentes', () => {
  const historial = [
    { fecha: '2026-01-01', items: [{ qid: 'q0', correcta: 0, respuesta: 1 }, { qid: 'q3', correcta: 0, respuesta: null }] },
    { fecha: '2026-01-02', items: [{ qid: 'q0', correcta: 0, respuesta: 0 }, { qid: 'q6', correcta: 0, respuesta: 0 }] },
  ];
  assert.deepStrictEqual(E.falladas(banco, historial).map((q) => q.id), ['q3']);
  const elegidas = E.elegirDeTema(banco.filter((q) => q.temaId === 't0'), historial, 2).map((q) => q.id).sort();
  assert.deepStrictEqual(elegidas, ['q3', 'q9']);
});

test('repetir un test mueve las opciones sin perder la correcta', () => {
  const items = E.montarItems(banco.slice(0, 4), new Map());
  items.forEach((i) => (i.respuesta = 2));
  for (const item of E.repetirItems(items)) {
    assert.strictEqual(item.opciones[item.correcta], 'bien');
    assert.strictEqual(item.respuesta, null);
  }
});

test('la correcta no sale siempre en la misma letra', () => {
  const letras = new Set();
  for (let i = 0; i < 60; i++) letras.add(E.montarItems(banco.slice(0, 1), new Map())[0].correcta);
  assert.ok(letras.size > 2);
});
