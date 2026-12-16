'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { quitarRepetidos, unirPartidas } = require('../src/shared/texto');
const { detectarTemas, dividirTema, unirTemas } = require('../src/shared/temas');
const P = require('../src/shared/preguntas');
const E = require('../src/shared/examen');
const { clasificar, leerJson, msHastaReposicion } = require('../src/engine/gemini');
const { paginasDeEjemplo, DATOS } = require('./ayudas');

const doc = (paginas) => paginas.map((lineas, i) => ({ n: i + 1, lineas }));

test('quita cabeceras, pies y números de página', () => {
  const limpias = quitarRepetidos(paginasDeEjemplo());
  for (const p of limpias) assert.ok(!p.some((l) => /Academia|^Página/.test(l)), p.join('|'));
  assert.ok(limpias[1][0].startsWith('TEMA 1.'));
});

test('un título repetido como cabecera se queda la primera vez', () => {
  const paginas = Array.from({ length: 6 }, (_, i) => ['TEMA 4. LOS PLAZOS', `contenido ${'abcdef'[i]} de la página`, 'otra línea']);
  const limpias = quitarRepetidos(paginas);
  assert.strictEqual(limpias.flat().filter((l) => l.startsWith('TEMA 4')).length, 1);
});

test('une palabras partidas con guion', () => {
  assert.deepStrictEqual(unirPartidas(['la admi-', 'nistración local']), ['la administración', 'local']);
});

test('separa los temas e ignora el índice', () => {
  const paginas = doc(quitarRepetidos(paginasDeEjemplo()));
  const { temas, metodo } = detectarTemas({ paginas, nombre: 'temario' });
  assert.strictEqual(metodo, 'encabezados');
  assert.deepStrictEqual(temas.map((t) => t.numero), [1, 2, 3]);
  assert.deepStrictEqual(temas.map((t) => t.titulo), DATOS.map((t) => t.titulo));
  assert.deepStrictEqual(temas.map((t) => [t.desde, t.hasta]), [[2, 3], [4, 5], [6, 7]]);
});

test('una mención «tema 3 de la ley» no abre un tema', () => {
  const paginas = doc([['TEMA 1. Uno', 'x'.repeat(100), 'Tema 3 de la presente ley regula esto.', 'y'.repeat(100)], ['TEMA 2. Dos', 'z'.repeat(100)]]);
  const { temas } = detectarTemas({ paginas, nombre: 'a' });
  assert.deepStrictEqual(temas.map((t) => t.numero), [1, 2]);
});

test('un PDF con un solo tema usa su número y su título', () => {
  const { temas } = detectarTemas({ paginas: doc([['Tema 7', 'El procedimiento administrativo', 'texto '.repeat(50)]]), nombre: 'archivo' });
  assert.strictEqual(temas.length, 1);
  assert.strictEqual(temas[0].numero, 7);
  assert.strictEqual(temas[0].titulo, 'El procedimiento administrativo');
});

test('sin encabezados usa los marcadores y, si no, el nombre del archivo', () => {
  const paginas = doc([['a'.repeat(300)], ['b'.repeat(300)]]);
  const conMarcas = detectarTemas({ paginas, nombre: 'x', marcadores: [{ titulo: 'Primero', pagina: 1 }, { titulo: 'Segundo', pagina: 2 }] });
  assert.deepStrictEqual(conMarcas.temas.map((t) => t.titulo), ['Primero', 'Segundo']);
  const sin = detectarTemas({ paginas, nombre: 'Mi temario' });
  assert.strictEqual(sin.temas.length, 1);
  assert.strictEqual(sin.temas[0].titulo, 'Mi temario');
});

test('dividir y unir temas', () => {
  const { temas } = detectarTemas({ paginas: doc([['a'.repeat(300)], ['b'.repeat(300)], ['c'.repeat(300)]]), nombre: 'x' });
  const [a, b] = dividirTema(temas[0], 3);
  assert.deepStrictEqual([a.hasta, b.desde], [2, 3]);
  assert.strictEqual(unirTemas(a, b).hasta, 3);
  assert.strictEqual(dividirTema(temas[0], 1), null);
});

test('trocea respetando el máximo sin perder texto', () => {
  const paginas = [{ pagina: 1, texto: 'a'.repeat(900) }, { pagina: 2, texto: 'b'.repeat(2500) }, { pagina: 3, texto: 'c'.repeat(900) }];
  const trozos = P.trocear(paginas, 1000);
  assert.ok(trozos.length >= 4);
  const todo = trozos.flat().map((p) => p.texto.replace(/\n/g, '')).join('');
  assert.strictEqual(todo.length, 900 + 2500 + 900);
});

const TROZO = [{ pagina: 4, texto: DATOS[0].frases.join('\n') }];
const buena = (extra) => ({
  enunciado: '¿Cuál es el plazo ordinario del préstamo?',
  correcta: 'Veintiún días naturales',
  incorrectas: ['Quince días', 'Un mes', 'Diez días'],
  explicacion: 'Lo dice el reglamento.',
  cita: 'plazo ordinario de veintiún días naturales desde su entrega',
  pagina: 99,
  ...extra,
});

test('revisa las preguntas: cita, opciones y repetidas', () => {
  const r = P.validar(
    [
      buena(),
      buena({ enunciado: '¿Qué pregunta inventada es esta?', cita: 'el préstamo dura cuarenta semanas lunares exactas' }),
      buena({ enunciado: 'Pregunta con opciones iguales', incorrectas: ['Un mes', 'un mes.', 'Diez días'] }),
      buena({ enunciado: 'Pregunta con comodín prohibido', incorrectas: ['Un mes', 'Diez días', 'Todas las anteriores'] }),
      buena({ enunciado: '¿Cuál es el plazo ordinario del préstamo?' }),
      buena({ enunciado: 'Le falta una opción falsa', incorrectas: ['Un mes', 'Diez días'] }),
    ],
    { trozo: TROZO }
  );
  assert.strictEqual(r.validas.length, 1);
  assert.strictEqual(r.validas[0].pagina, 4, 'la página sale de donde está la cita');
  assert.strictEqual(r.descartadas.length, 5);
});

test('la cita admite tildes, mayúsculas y pequeñas diferencias', () => {
  assert.ok(P.citaEnTexto('PLAZO ORDINARIO DE VEINTIUN DIAS NATURALES', TROZO[0].texto));
  assert.ok(!P.citaEnTexto('plazo', TROZO[0].texto));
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

test('el simulacro reparte entre temas', () => {
  const elegidas = E.elegirSimulacro(banco, [], 6);
  const cuenta = {};
  for (const q of elegidas) cuenta[q.temaId] = (cuenta[q.temaId] || 0) + 1;
  assert.deepStrictEqual(cuenta, { t0: 2, t1: 2, t2: 2 });
  assert.strictEqual(E.elegirSimulacro(banco, [], 100).length, 12);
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

test('clasifica los errores de Google', () => {
  assert.strictEqual(clasificar(400, { error: { message: 'API key not valid' } }).tipo, 'clave');
  assert.strictEqual(clasificar(404, {}).tipo, 'modelo');
  assert.strictEqual(clasificar(503, {}).tipo, 'saturado');
  assert.strictEqual(clasificar(429, { error: { details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] } }).tipo, 'cupo-dia');
  const minuto = clasificar(429, { error: { details: [{ violations: [{ quotaId: 'PerMinute' }] }, { retryDelay: '12s' }] } });
  assert.strictEqual(minuto.tipo, 'cupo-minuto');
  assert.strictEqual(minuto.esperaMs, 13000);
});

test('recupera las preguntas completas de una respuesta cortada', () => {
  const cortada = '{"preguntas":[{"enunciado":"a {llave}","x":1},{"enunciado":"b"},{"enunciado":"cort';
  assert.strictEqual(leerJson(cortada).preguntas.length, 2);
  assert.strictEqual(leerJson('```json\n{"preguntas":[]}\n```').preguntas.length, 0);
  assert.strictEqual(leerJson('nada'), null);
});

test('el cupo se repone a medianoche del Pacífico', () => {
  const ms = msHastaReposicion(new Date('2026-12-16T12:00:00Z')); // 04:00 en el Pacífico
  assert.strictEqual(ms, 20 * 3600 * 1000);
});
