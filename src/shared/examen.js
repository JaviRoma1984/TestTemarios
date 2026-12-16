'use strict';
/* Montar tests, corregirlos y sacar estadísticas del historial. */

function barajar(lista, azar = Math.random) {
  const a = lista.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Última vez que salió cada pregunta: id → true (acertada) o false (fallada o en blanco). */
function ultimasRespuestas(historial) {
  const mapa = new Map();
  for (const intento of [...historial].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    for (const item of intento.items) mapa.set(item.qid, item.respuesta === item.correcta);
  }
  return mapa;
}

/** Ordena para que salgan antes las nunca vistas, luego las falladas y al final las ya acertadas. */
function porPrioridad(preguntas, ultimas, azar) {
  const rango = (q) => (!ultimas.has(q.id) ? 0 : ultimas.get(q.id) ? 2 : 1);
  return barajar(preguntas, azar).sort((a, b) => rango(a) - rango(b));
}

function elegirDeTema(preguntas, historial, n, azar = Math.random) {
  return barajar(porPrioridad(preguntas, ultimasRespuestas(historial), azar).slice(0, n), azar);
}

/**
 * Examen general: al azar cada vez, repartido por igual entre todos los temas (una de cada tema
 * por turno). Por eso dos exámenes distintos pueden coincidir en algunas preguntas y en otras no.
 */
function elegirSimulacro(preguntas, n, azar = Math.random) {
  const porTema = new Map();
  for (const q of preguntas) {
    if (!porTema.has(q.temaId)) porTema.set(q.temaId, []);
    porTema.get(q.temaId).push(q);
  }
  const colas = barajar([...porTema.values()], azar).map((lista) => barajar(lista, azar));
  const elegidas = [];
  for (let vuelta = 0; elegidas.length < n && colas.some((c) => vuelta < c.length); vuelta++) {
    for (const cola of colas) if (vuelta < cola.length && elegidas.length < n) elegidas.push(cola[vuelta]);
  }
  return barajar(elegidas, azar);
}

/**
 * Tests fijos de un tema: Test 1, 2, 3… de «tam» preguntas como máximo, que entre todos recorren el
 * tema entero sin repetir ninguna. El último lleva las que queden.
 */
function testsDeTema(preguntas, tam) {
  const tests = [];
  for (let i = 0; i < preguntas.length; i += tam) tests.push(preguntas.slice(i, i + tam));
  return tests;
}

/** Preguntas cuya última respuesta fue un fallo o se dejó en blanco. */
function falladas(preguntas, historial) {
  const ultimas = ultimasRespuestas(historial);
  return preguntas.filter((q) => ultimas.get(q.id) === false);
}

/** Convierte preguntas del banco en preguntas de un test: opciones barajadas y sin contestar. */
function montarItems(preguntas, titulos, azar = Math.random) {
  return preguntas.map((q) => {
    const opciones = barajar([q.correcta, ...q.incorrectas], azar);
    return {
      qid: q.id,
      temaId: q.temaId,
      tema: titulos.get(q.temaId) || '',
      enunciado: q.enunciado,
      opciones,
      correcta: opciones.indexOf(q.correcta),
      explicacion: q.explicacion,
      cita: q.cita,
      pagina: q.pagina,
      respuesta: null,
      dudosa: false,
    };
  });
}

/** Repite un test anterior: las mismas preguntas, en otro orden y con las opciones movidas. */
function repetirItems(items, azar = Math.random) {
  return barajar(items, azar).map((item) => {
    const buena = item.opciones[item.correcta];
    const opciones = barajar(item.opciones, azar);
    return { ...item, opciones, correcta: opciones.indexOf(buena), respuesta: null, dudosa: false };
  });
}

/**
 * Nota sobre 10. «resta» es lo que quita cada fallo en aciertos (1/3 = tres fallos anulan un acierto).
 * Las preguntas en blanco ni suman ni restan.
 */
function corregir(items, { resta = 0, aprobado = 5 } = {}) {
  let aciertos = 0;
  let fallos = 0;
  let blancos = 0;
  for (const item of items) {
    if (item.respuesta === null || item.respuesta === undefined) blancos++;
    else if (item.respuesta === item.correcta) aciertos++;
    else fallos++;
  }
  const total = items.length;
  const netos = Math.max(0, aciertos - fallos * resta);
  const nota = total ? Math.round((netos / total) * 1000 + 1e-9) / 100 : 0;
  return { aciertos, fallos, blancos, total, nota, apto: nota >= aprobado };
}

/** Aciertos acumulados por tema en todo el historial: id de tema → {aciertos, total}. */
function estadisticasPorTema(historial) {
  const stats = {};
  for (const intento of historial) {
    for (const item of intento.items) {
      const s = stats[item.temaId] || (stats[item.temaId] = { aciertos: 0, total: 0 });
      s.total++;
      if (item.respuesta === item.correcta) s.aciertos++;
    }
  }
  return stats;
}

module.exports = {
  barajar,
  ultimasRespuestas,
  elegirDeTema,
  elegirSimulacro,
  testsDeTema,
  falladas,
  montarItems,
  repetirItems,
  corregir,
  estadisticasPorTema,
};
