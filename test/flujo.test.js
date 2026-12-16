'use strict';
/* Recorrido completo sin ventana: PDF → guardar → generar → test → historial → borrar. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { Store } = require('../src/engine/store');
const { crearApp } = require('../src/engine/app');
const { crearPdf, geminiFalso, paginasDeEjemplo } = require('./ayudas');

const caja = { cifrar: (t) => Buffer.from(t).toString('base64'), descifrar: (d) => Buffer.from(d, 'base64').toString() };

async function montar(opciones) {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-'));
  const falso = await geminiFalso(opciones);
  const avisos = [];
  const app = crearApp({ store: new Store(carpeta), caja, base: falso.url, pausaMs: 0, emitir: (c, d) => avisos.push([c, d]) });
  return { carpeta, falso, app, avisos, cerrar: () => { falso.cerrar(); fs.rmSync(carpeta, { recursive: true, force: true }); } };
}

async function temarioGuardado(x) {
  const pdf = await crearPdf(path.join(x.carpeta, 'Temario de prueba.pdf'));
  const borrador = await x.app.importarPdf([pdf]);
  assert.strictEqual(borrador.temas.length, 3);
  return x.app.guardarTemario(borrador.id, 'Auxiliar de biblioteca').id;
}

test('de principio a fin', async () => {
  const x = await montar();
  try {
    await assert.rejects(x.app.guardarClave('clave-equivocada-0000000000'), /no acepta la clave/);
    assert.strictEqual(x.app.estado().hayClave, false);
    await x.app.guardarClave('clave-de-prueba-0000000000');
    assert.strictEqual(x.app.estado().hayClave, true);
    assert.ok(!('claveCifrada' in x.app.estado().ajustes), 'la clave no llega a la ventana');

    const id = await temarioGuardado(x);
    assert.strictEqual(x.app.temario(id).peticionesPendientes, 3);
    const fin = await x.app.generar(id).promesa;
    assert.strictEqual(fin.estado, 'terminado');
    assert.strictEqual(fin.creadas, 9, '3 preguntas por tema corto');
    assert.strictEqual(x.falso.peticiones.length, 3);

    // Ya creadas: volver a «generar» no gasta ni una petición.
    await x.app.generar(id).promesa;
    assert.strictEqual(x.falso.peticiones.length, 3);

    // «Generar más» sí pide, con preguntas nuevas.
    const temaId = x.app.temario(id).temas[0].id;
    const mas = await x.app.generar(id, { temaIds: [temaId], mas: true }).promesa;
    assert.strictEqual(mas.creadas, 3);
    assert.strictEqual(x.app.temario(id).temas[0].preguntas, 6);

    // Test de un tema fallando todo.
    const test1 = x.app.crearTest(id, { tipo: 'tema', temaId, n: 4 });
    assert.strictEqual(test1.items.length, 4);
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

    x.app.borrarPregunta(id, simulacro.items[0].qid);
    assert.strictEqual(x.app.temario(id).totalPreguntas, 11);
    assert.strictEqual(x.app.temario(id).historial.length, 2);
    assert.strictEqual(x.app.intento(id, intento.id).items.length, 4, 'el historial guarda su propia copia');

    x.app.borrarTemario(id);
    assert.strictEqual(x.app.estado().temarios.length, 0);
    assert.ok(!fs.existsSync(path.join(x.carpeta, 'temarios', id)));
  } finally {
    x.cerrar();
  }
});

test('cupo diario agotado: cambia de modelo y, si no queda ninguno, continúa otro día', async () => {
  const sinCupo = new Set(['gemini-3.8-flash']);
  const x = await montar({
    alPedir: ({ modelo }) =>
      sinCupo.has(modelo)
        ? { estado: 429, cuerpo: { error: { message: 'quota', details: [{ violations: [{ quotaId: 'RequestsPerDayPerProject' }] }] } } }
        : null,
  });
  try {
    await x.app.guardarClave('clave-de-prueba-0000000000');
    const id = await temarioGuardado(x);
    const fin = await x.app.generar(id).promesa;
    assert.strictEqual(fin.estado, 'terminado');
    assert.strictEqual(x.falso.peticiones.filter((p) => p.modelo === 'gemini-3.8-flash').length, 1, 'no insiste en el agotado');
    assert.strictEqual(x.falso.peticiones.at(-1).modelo, 'gemini-3.6-flash');

    for (const m of ['gemini-3.6-flash', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']) sinCupo.add(m);
    const temaId = x.app.temario(id).temas[1].id;
    const otro = await x.app.generar(id, { temaIds: [temaId], mas: true }).promesa;
    assert.strictEqual(otro.estado, 'sin-cupo');
    assert.strictEqual(x.app.temario(id).peticionesPendientes, 1, 'queda pendiente para otro día');
    assert.strictEqual(x.app.temario(id).totalPreguntas, 9, 'lo creado no se pierde');
  } finally {
    x.cerrar();
  }
});

test('espera cuando se pide demasiado rápido y sigue', async () => {
  let fallado = false;
  const x = await montar({
    alPedir: () => {
      if (fallado) return null;
      fallado = true;
      return { estado: 429, cuerpo: { error: { message: 'rate', details: [{ violations: [{ quotaId: 'PerMinute' }] }, { retryDelay: '0s' }] } } };
    },
  });
  try {
    await x.app.guardarClave('clave-de-prueba-0000000000');
    const id = await temarioGuardado(x);
    const fin = await x.app.generar(id).promesa;
    assert.strictEqual(fin.estado, 'terminado');
    assert.ok(x.avisos.some(([c, d]) => c === 'generar:avance' && d.estado === 'esperando'));
  } finally {
    x.cerrar();
  }
});

test('un PDF escaneado se transcribe con Gemini antes de guardar', async () => {
  const x = await montar();
  try {
    await x.app.guardarClave('clave-de-prueba-0000000000');
    // Páginas sin texto, como las de un escaneo.
    const pdf = await crearPdf(path.join(x.carpeta, 'Escaneado.pdf'), [[' '], [' '], [' ']]);
    const borrador = await x.app.importarPdf([pdf]);
    assert.strictEqual(borrador.escaneadas, 3);
    assert.throws(() => x.app.guardarTemario(borrador.id, 'x'), /transcríbelo/);
    const leido = await x.app.transcribir(borrador.id);
    assert.strictEqual(leido.escaneadas, 0);
    assert.deepStrictEqual(leido.temas.map((t) => t.numero), [1, 2, 3]);
    assert.strictEqual(x.falso.peticiones.length, 1, 'tres páginas caben en una petición');
    assert.strictEqual(x.falso.peticiones[0].cuerpo.contents[0].parts[0].inlineData.mimeType, 'application/pdf');
    x.app.guardarTemario(leido.id, 'Escaneado');
  } finally {
    x.cerrar();
  }
});

test('exportar e importar conserva temas, preguntas y respuestas sin volver a pedirlas', async () => {
  const x = await montar();
  try {
    await x.app.guardarClave('clave-de-prueba-0000000000');
    const id = await temarioGuardado(x);
    await x.app.generar(id).promesa;
    const test1 = x.app.crearTest(id, { tipo: 'simulacro' });
    x.app.terminarTest(id, test1);

    const ruta = path.join(x.carpeta, 'copia.testtemario');
    assert.strictEqual(x.app.exportarTemario(id, ruta).preguntas, 9);
    const contenido = zlib.gunzipSync(fs.readFileSync(ruta)).toString('utf8');
    assert.ok(!contenido.includes('clave-de-prueba') && !contenido.includes('claveCifrada'), 'la clave no viaja');

    const antes = x.falso.peticiones.length;
    const copia = x.app.importarTemario(ruta);
    assert.strictEqual(copia.nombre, 'Auxiliar de biblioteca (2)', 'no pisa el que ya había');
    assert.notStrictEqual(copia.id, id);
    x.app.borrarTemario(id);
    const d = x.app.temario(copia.id);
    assert.deepStrictEqual([d.temas.length, d.totalPreguntas, d.peticionesPendientes, d.historial.length], [3, 9, 0, 0]);
    await x.app.generar(copia.id).promesa;
    assert.strictEqual(x.falso.peticiones.length, antes, 'no gasta cupo');

    const test2 = x.app.crearTest(copia.id, { tipo: 'tema', temaId: d.temas[0].id });
    assert.strictEqual(test2.items.length, 3);
    for (const item of test2.items) assert.ok(item.opciones[item.correcta] && item.cita);
  } finally {
    x.cerrar();
  }
});

test('rechaza archivos que no son un temario y no se fía de sus identificadores', async () => {
  const x = await montar();
  try {
    const malo = path.join(x.carpeta, 'malo.testtemario');
    fs.writeFileSync(malo, 'esto no es nada');
    assert.throws(() => x.app.importarTemario(malo), /no es un temario/);
    fs.writeFileSync(malo, zlib.gzipSync(JSON.stringify({ formato: 'otra-cosa' })));
    assert.throws(() => x.app.importarTemario(malo), /no es un temario/);
    fs.writeFileSync(
      malo,
      zlib.gzipSync(JSON.stringify({
        formato: 'testtemarios', version: 1,
        temario: { id: '..\\..\\fuera', nombre: 'Trampa', temas: [{ id: '../x', numero: 1, titulo: 'Uno', hechos: [true] }] },
        texto: { '../x': [{ pagina: 1, texto: 'hola' }] },
        preguntas: [{ temaId: '../x', enunciado: '¿Sin opciones?', correcta: 'a', incorrectas: ['b'] }],
      }))
    );
    const r = x.app.importarTemario(malo);
    assert.match(r.id, /^[a-z0-9-]+$/);
    assert.strictEqual(r.preguntas, 0, 'las preguntas incompletas no entran');
    assert.deepStrictEqual(fs.readdirSync(path.join(x.carpeta, 'temarios')), [r.id]);
  } finally {
    x.cerrar();
  }
});

test('añadir otro PDF a un temario sigue la numeración', async () => {
  const x = await montar();
  try {
    const id = await temarioGuardado(x);
    const extra = await crearPdf(path.join(x.carpeta, 'Tema suelto.pdf'), [paginasDeEjemplo()[1]]);
    const borrador = await x.app.importarPdf([extra], id);
    assert.strictEqual(borrador.temas[0].numero, 4);
    x.app.guardarTemario(borrador.id, borrador.nombre);
    assert.deepStrictEqual(x.app.temario(id).temas.map((t) => t.numero), [1, 2, 3, 4]);
    assert.strictEqual(x.app.estado().temarios.length, 1);
  } finally {
    x.cerrar();
  }
});
