'use strict';
/* Un temario: generar preguntas, temas, simulacro e historial. */

App.detalle = null;

App.panelGeneracion = function (temarioId) {
  const d = App.detalle;
  const g = App.gen && App.gen.temarioId === temarioId ? App.gen : null;
  const panel = h('div', { id: 'panel-gen', 'data-temario': temarioId });
  if (g) {
    panel.append(
      h(
        'div',
        { class: 'tarjeta generando' },
        h('h2', null, `⏳ Creando preguntas: parte ${g.hechos + 1} de ${g.total}`),
        h('p', null, g.estado === 'esperando' ? `Google pide esperar ${g.segundos} segundos; sigue solo.` : g.tema || ''),
        UI.progreso(g.hechos, g.total),
        h('p', { class: 'suave' }, 'Puedes hacer tests con las ya creadas mientras tanto.'),
        h('button', { class: 'boton', onclick: () => api.pedir('generar:detener') }, 'Detener')
      )
    );
  } else if (d && d.id === temarioId && d.peticionesPendientes) {
    panel.append(
      h(
        'div',
        { class: 'banda' },
        h(
          'div',
          null,
          h('strong', null, d.totalPreguntas ? 'Quedan temas sin preguntas. ' : 'Este temario aún no tiene preguntas. '),
          `Crearlas usará unas ${UI.cuantos(d.peticionesPendientes, 'petición', 'peticiones')} a Gemini. Se hace una sola vez.`
        ),
        h('button', { class: 'boton primario', id: 'generar', disabled: !!App.gen, onclick: () => App.generar(temarioId, {}) }, d.totalPreguntas ? 'Continuar' : 'Crear preguntas')
      )
    );
  }
  return panel;
};

App.generar = async function (temarioId, opciones) {
  if (!App.estado.hayClave) return App.abrirAjustes('clave');
  await UI.intentar(() => api.pedir('generar:iniciar', temarioId, opciones));
};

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

async function prepararTema(temarioId, tema) {
  const n = tema.preguntas;
  const cantidades = [10, 20, 30].filter((c) => c < n).map((c) => [c, `${c}`]);
  cantidades.push([n, `Todas (${n})`]);
  const contenido = h(
    'div',
    null,
    h('h3', null, 'Número de preguntas'),
    selector('cuantas', cantidades, n > 20 ? 20 : n),
    h('h3', null, 'Cómo corregir'),
    selector('modo', [['practica', 'Práctica', 'Corrige cada respuesta al momento'], ['examen', 'Examen', 'Corrige todo al final']], 'practica')
  );
  const si = await UI.modal({
    titulo: `Tema ${tema.numero}. ${tema.titulo}`,
    contenido,
    botones: [{ texto: 'Cancelar', valor: false }, { texto: 'Empezar test', valor: true, clase: 'primario' }],
  });
  if (!si) return;
  const de = (nombre) => contenido.querySelector(`input[name=${nombre}]:checked`).value;
  await App.empezarTest(temarioId, { tipo: 'tema', temaId: tema.id, n: Number(de('cuantas')) }, { modo: de('modo') });
}

async function prepararSimulacro(d) {
  const a = App.estado.ajustes;
  const preguntas = h('input', { type: 'number', id: 'sim-preguntas', min: 1, max: d.totalPreguntas, value: Math.min(a.simulacroPreguntas, d.totalPreguntas) });
  const minutos = h('input', { type: 'number', id: 'sim-minutos', min: 0, max: 600, value: a.simulacroMinutos });
  const resta = a.resta ? `Cada ${UI.nota(Math.round((1 / a.resta) * 100) / 100)} fallos restan un acierto. ` : 'Los fallos no restan. ';
  const si = await UI.modal({
    titulo: 'Simulacro de examen',
    contenido: h(
      'div',
      null,
      h('p', null, 'Preguntas de todo el temario, repartidas entre los temas. Se corrige al final, como en el examen real.'),
      h('label', { class: 'campo' }, `Preguntas (hay ${d.totalPreguntas})`, preguntas),
      h('label', { class: 'campo' }, 'Tiempo en minutos (0 = sin límite)', minutos),
      h('p', { class: 'suave' }, `${resta}Las preguntas en blanco no restan. Aprobado desde ${UI.nota(a.aprobado)}.`)
    ),
    botones: [{ texto: 'Cancelar', valor: false }, { texto: 'Empezar simulacro', valor: true, clase: 'primario' }],
  });
  if (!si) return;
  const n = Math.min(d.totalPreguntas, Math.max(1, Number(preguntas.value) || 1));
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
    '¿Borrar este temario?',
    `Se borrarán «${d.nombre}», sus ${UI.cuantos(d.totalPreguntas, 'pregunta', 'preguntas')} y su historial de tests. No se puede deshacer.`,
    { si: 'Borrar temario', peligro: true }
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
    { class: 'tarjeta fila-tema' },
    h('span', { class: 'numero' }, tema.numero || '·'),
    h(
      'div',
      { class: 'crece' },
      h('h3', null, tema.titulo),
      h('p', { class: 'suave' }, `${UI.cuantos(tema.preguntas, 'pregunta', 'preguntas')} · páginas ${tema.desde}–${tema.hasta}${tema.pendientes ? ' · faltan preguntas' : ''}`),
      total > 0 && h('div', { class: 'linea' }, UI.progreso(aciertos, total, 'verde'), h('span', { class: 'suave' }, `${Math.round((aciertos / total) * 100)} % de aciertos (${aciertos} de ${total})`))
    ),
    h(
      'div',
      { class: 'linea' },
      h('button', { class: 'boton primario hacer-test', disabled: !tema.preguntas, onclick: () => prepararTema(d.id, tema) }, 'Hacer test'),
      !tema.pendientes &&
        h('button', { class: 'boton pequeno', title: 'Pide a Gemini preguntas nuevas de este tema', disabled: !!App.gen, onclick: () => App.generar(d.id, { temaIds: [tema.id], mas: true }) }, '＋ Más preguntas'),
      h('button', { class: 'boton pequeno', title: 'Cambiar el título', onclick: () => renombrar('Título del tema', tema.titulo, (v) => api.pedir('tema:renombrar', d.id, tema.id, v)) }, '✎')
    )
  );
}

function tablaHistorial(d) {
  if (!d.historial.length) return h('p', { class: 'suave' }, 'Todavía no has hecho ningún test de este temario.');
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
      d.historial.map((i) =>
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
            h('button', { class: 'boton pequeno', onclick: () => App.empezarTest(d.id, { tipo: 'repetir', intentoId: i.id }, { modo: i.modo, limiteSeg: 0 }) }, '↻ Repetir'),
            h(
              'button',
              {
                class: 'boton pequeno',
                title: 'Borrar del historial',
                onclick: async () => {
                  if (!(await UI.confirmar('¿Borrar este test del historial?', `${i.titulo}, ${UI.fecha(i.fecha)}.`, { si: 'Borrar', peligro: true }))) return;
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
      h('button', { class: 'boton primario grande', id: 'simulacro', disabled: !d.totalPreguntas, onclick: () => prepararSimulacro(d) }, '🎓 Simulacro de examen'),
      h('button', { class: 'boton grande', id: 'repasar-fallos', disabled: !d.falladas, onclick: () => App.empezarTest(d.id, { tipo: 'fallos' }, { modo: 'practica' }) }, `✗ Repasar mis fallos (${d.falladas})`),
      h('button', { class: 'boton grande', onclick: () => { App.borrador = null; App.ir('importar', { temarioId: d.id }); } }, '＋ Añadir PDF'),
      h('button', { class: 'boton grande', id: 'exportar', title: 'Guardar en un archivo este temario con sus preguntas y respuestas', onclick: () => App.exportar(d.id) }, '⬇ Exportar'),
      h('button', { class: 'boton grande peligro', id: 'borrar-temario', onclick: () => borrarTemario(d) }, '🗑 Borrar')
    ),
    App.bandaClave() || '',
    App.panelGeneracion(d.id),
    h('h2', null, 'Test por temas'),
    ...d.temas.map((t) => fichaTema(d, t)),
    h('h2', null, 'Historial de tests'),
    tablaHistorial(d)
  );
};
