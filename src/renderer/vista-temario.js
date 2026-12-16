'use strict';
/* Un temario: test y historial de cada tema, y el examen general. */

App.detalle = null;

App.empezarTest = async function (temarioId, opciones, { modo = 'examen', limiteSeg = 0 } = {}) {
  await UI.intentar(async () => {
    const test = await api.pedir('test:crear', temarioId, opciones);
    await App.ir('test', { temarioId, test, modo, limiteSeg });
  });
};

function selector(nombre, opciones, elegido) {
  return h(
    'div',
    { class: 'selector' },
    opciones.map(([valor, texto, detalle]) =>
      h(
        'label',
        null,
        h('input', { type: 'radio', name: nombre, value: valor, checked: String(valor) === String(elegido) }),
        h('span', null, h('strong', null, texto), detalle && h('small', null, detalle))
      )
    )
  );
}

/** parte = número de test del tema. */
async function prepararTema(temarioId, tema, parte) {
  const n = tema.tests[parte - 1];
  const contenido = h(
    'div',
    null,
    h('p', null, `${UI.cuantos(n, 'pregunta', 'preguntas')}.`),
    h('h3', null, 'Cómo corregir'),
    selector('modo', [['practica', 'Práctica', 'Corrige cada respuesta al momento'], ['examen', 'Examen', 'Corrige todo al final']], 'practica')
  );
  const si = await UI.modal({
    titulo: `Tema ${tema.numero}. ${tema.titulo} · Test ${parte}`,
    contenido,
    botones: [{ texto: 'Cancelar', valor: false }, { texto: 'Empezar test', valor: true, clase: 'primario' }],
  });
  if (!si) return;
  const modo = contenido.querySelector('input[name=modo]:checked').value;
  await App.empezarTest(temarioId, { tipo: 'tema', temaId: tema.id, parte }, { modo });
}

async function prepararSimulacro(d) {
  const a = App.estado.ajustes;
  const n = Math.min(d.totalPreguntas, a.simulacroPreguntas);
  const minutos = h('input', { type: 'number', id: 'sim-minutos', min: 0, max: 600, value: a.simulacroMinutos });
  const resta = a.resta ? `Cada ${UI.nota(Math.round((1 / a.resta) * 100) / 100)} fallos restan un acierto. ` : 'Los fallos no restan. ';
  const si = await UI.modal({
    titulo: 'Examen general de todo el temario',
    contenido: h(
      'div',
      null,
      h('p', null, `${UI.cuantos(n, 'pregunta', 'preguntas')} de todo el temario, sorteadas ahora y repartidas por igual entre los temas. Se corrige al final, como en el examen real.`),
      n < a.simulacroPreguntas &&
        h('p', { class: 'suave' }, `El examen es de ${a.simulacroPreguntas}, pero este temario tiene de momento ${d.totalPreguntas}: saldrán todas.`),
      h('label', { class: 'campo' }, 'Tiempo en minutos (0 = sin límite)', minutos),
      h('p', { class: 'suave' }, `${resta}Las preguntas en blanco no restan. Aprobado desde ${UI.nota(a.aprobado)}.`)
    ),
    botones: [{ texto: 'Cancelar', valor: false }, { texto: 'Empezar examen', valor: true, clase: 'primario' }],
  });
  if (!si) return;
  const limiteSeg = Math.max(0, Number(minutos.value) || 0) * 60;
  await App.empezarTest(d.id, { tipo: 'simulacro', n }, { modo: 'examen', limiteSeg });
}

async function renombrar(titulo, valor, guardar) {
  const campo = h('input', { type: 'text', value: valor, maxlength: 200 });
  const si = await UI.modal({
    titulo,
    contenido: h('label', { class: 'campo' }, 'Nombre', campo),
    botones: [{ texto: 'Cancelar', valor: false }, { texto: 'Guardar', valor: true, clase: 'primario' }],
  });
  if (!si) return;
  await UI.intentar(() => guardar(campo.value));
  await App.refrescarDatos();
}

async function borrarTemario(d) {
  const si = await UI.confirmar(
    '¿Seguro que quieres borrar este temario?',
    `Se borrarán «${d.nombre}», sus ${UI.cuantos(d.totalPreguntas, 'pregunta', 'preguntas')} y su historial de tests. No se puede deshacer.`,
    { si: 'Sí, borrar temario', peligro: true }
  );
  if (!si) return;
  await UI.intentar(() => api.pedir('temario:borrar', d.id));
  App.vista = { nombre: 'inicio', params: {} };
  await App.refrescarDatos();
  UI.aviso('Temario borrado.');
}

function fichaTema(d, tema) {
  const { aciertos, total } = tema.stats;
  return h(
    'div',
    { class: 'tarjeta bloque-tema' },
    h(
      'div',
      { class: 'fila-tema' },
      h('span', { class: 'numero' }, tema.numero || '·'),
      h(
        'div',
        { class: 'crece' },
        h('h3', null, tema.titulo),
        h('p', { class: 'suave' }, UI.cuantos(tema.preguntas, 'pregunta', 'preguntas')),
        total > 0 && h('div', { class: 'linea' }, UI.progreso(aciertos, total, 'verde'), h('span', { class: 'suave' }, `${Math.round((aciertos / total) * 100)} % de aciertos (${aciertos} de ${total})`))
      ),
      h(
        'div',
        { class: 'linea' },
        h('button', { class: 'boton pequeno', title: 'Cambiar el título', onclick: () => renombrar('Título del tema', tema.titulo, (v) => api.pedir('tema:renombrar', d.id, tema.id, v)) }, '✎')
      )
    ),
    botonesDeTests(d, tema),
    historial(d, d.historial.filter((i) => i.temaId === tema.id), tema.id, 'Historial de este tema')
  );
}

/** Test 1, Test 2… del tema, cada uno con la nota de la última vez que se hizo. */
function botonesDeTests(d, tema) {
  if (!tema.tests.length) return h('div', { class: 'tests-tema' }, h('button', { class: 'boton hacer-test', disabled: true }, 'Sin preguntas todavía'));
  return h(
    'div',
    { class: 'tests-tema' },
    tema.tests.map((n, i) => {
      const parte = i + 1;
      const ultimo = d.historial.find((x) => x.temaId === tema.id && x.parte === parte); // viene de reciente a antiguo
      return h(
        'button',
        { class: 'boton hacer-test', onclick: () => prepararTema(d.id, tema, parte) },
        h('strong', null, `Test ${parte}`),
        h('small', null, ultimo ? `última nota ${UI.nota(ultimo.resultado.nota)}` : UI.cuantos(n, 'pregunta', 'preguntas'))
      );
    })
  );
}

/** El último «tema»: el examen de todo el temario, con su propio historial (también los repasos de fallos). */
function fichaGeneral(d) {
  const delTema = new Set(d.temas.map((t) => t.id));
  return h(
    'div',
    { class: 'tarjeta bloque-tema general' },
    h(
      'div',
      { class: 'fila-tema' },
      h('span', { class: 'numero' }, '🎓'),
      h(
        'div',
        { class: 'crece' },
        h('h3', null, 'Tema final · Examen general de todo el temario'),
        h('p', { class: 'suave' }, `${App.estado.ajustes.simulacroPreguntas} preguntas de todos los temas, sorteadas cada vez · ${UI.cuantos(d.totalPreguntas, 'pregunta disponible', 'preguntas disponibles')}`)
      ),
      h('button', { class: 'boton primario', id: 'simulacro', disabled: !d.totalPreguntas, onclick: () => prepararSimulacro(d) }, 'Hacer examen general')
    ),
    historial(d, d.historial.filter((i) => !delTema.has(i.temaId)), `general-${d.id}`, 'Historial de exámenes generales')
  );
}

/** Historial plegado, con la última nota a la vista. «lista» viene de lo más reciente a lo más antiguo. */
function historial(d, lista, clave, titulo) {
  if (!lista.length) return h('p', { class: 'suave sin-tests' }, `${titulo}: todavía sin tests.`);
  return h(
    'details',
    { class: 'historial', open: App.abiertos.has(clave), ontoggle: (e) => (e.target.open ? App.abiertos.add(clave) : App.abiertos.delete(clave)) },
    h('summary', null, `${titulo} (${lista.length}) · última nota ${UI.nota(lista[0].resultado.nota)}`),
    tablaHistorial(d, lista)
  );
}

function tablaHistorial(d, lista) {
  const ver = (i, filtro) =>
    UI.intentar(async () => {
      const intento = await api.pedir('intento:leer', d.id, i.id);
      await App.ir('resultado', { temarioId: d.id, intento, filtro });
    });
  return h(
    'table',
    { class: 'tabla' },
    h('thead', null, h('tr', null, ['Fecha', 'Test', 'Aciertos', 'Nota', ''].map((t) => h('th', null, t)))),
    h(
      'tbody',
      null,
      lista.map((i) =>
        h(
          'tr',
          null,
          h('td', null, UI.fecha(i.fecha)),
          h('td', null, i.titulo),
          h('td', null, `${i.resultado.aciertos} de ${i.resultado.total}`),
          h('td', null, h('span', { class: `insignia ${i.resultado.apto ? 'bien' : 'mal'}` }, `${UI.nota(i.resultado.nota)} · ${i.resultado.apto ? 'Apto' : 'No apto'}`)),
          h(
            'td',
            { class: 'derecha' },
            h('button', { class: 'boton pequeno', onclick: () => ver(i, 'falladas') }, 'Repasar'),
            h('button', { class: 'boton pequeno', title: i.tipo === 'simulacro' ? 'Sortea preguntas nuevas' : 'Las mismas preguntas en otro orden', onclick: () => App.empezarTest(d.id, { tipo: 'repetir', intentoId: i.id }, { modo: i.modo, limiteSeg: i.limiteSeg }) }, '↻ Repetir'),
            h(
              'button',
              {
                class: 'boton pequeno',
                title: 'Borrar del historial',
                onclick: async () => {
                  if (!(await UI.confirmar('¿Seguro que quieres borrar este test del historial?', `${i.titulo}, ${UI.fecha(i.fecha)}. No se puede deshacer.`, { si: 'Sí, borrar', peligro: true }))) return;
                  await UI.intentar(() => api.pedir('intento:borrar', d.id, i.id));
                  await App.refrescarDatos();
                },
              },
              '🗑'
            )
          )
        )
      )
    )
  );
}

App.vistas.temario = async function (caja, { temarioId }) {
  const d = await api.pedir('temario:leer', temarioId);
  App.detalle = d;
  caja.append(
    h(
      'div',
      { class: 'cabecera' },
      h('h1', null, d.nombre),
      h('button', { class: 'boton pequeno', title: 'Cambiar el nombre', onclick: () => renombrar('Nombre del temario', d.nombre, (v) => api.pedir('temario:renombrar', d.id, v)) }, '✎')
    ),
    h('p', { class: 'suave' }, `${UI.cuantos(d.temas.length, 'tema', 'temas')} · ${UI.cuantos(d.totalPreguntas, 'pregunta guardada', 'preguntas guardadas')}`),
    h(
      'div',
      { class: 'acciones' },
      h('button', { class: 'boton grande', id: 'repasar-fallos', disabled: !d.falladas, title: `Como máximo ${App.estado.ajustes.testTema} cada vez, elegidas al azar`, onclick: () => App.empezarTest(d.id, { tipo: 'fallos' }, { modo: 'practica' }) }, `✗ Repasar mis fallos (${d.falladas})`),
      h('button', { class: 'boton grande peligro', id: 'borrar-temario', onclick: () => borrarTemario(d) }, '🗑 Borrar')
    ),
    h('h2', null, 'Test por temas'),
    ...d.temas.map((t) => fichaTema(d, t)),
    fichaGeneral(d)
  );
};
