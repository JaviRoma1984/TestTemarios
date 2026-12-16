'use strict';
/* Nota del test y repaso de las preguntas. */

const esFallo = (i) => i.respuesta !== i.correcta;

function porTemas(items) {
  const temas = new Map();
  for (const i of items) {
    const t = temas.get(i.temaId) || { nombre: i.tema, aciertos: 0, total: 0 };
    t.total++;
    if (!esFallo(i)) t.aciertos++;
    temas.set(i.temaId, t);
  }
  return [...temas.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
}

function preguntaRepasada(temarioId, item, n) {
  const blanco = item.respuesta === null;
  const tarjeta = h(
    'div',
    { class: `tarjeta repaso ${esFallo(item) ? (blanco ? 'en-blanco' : 'fallada') : 'acertada'}` },
    h('p', { class: 'suave' }, `Pregunta ${n} · ${item.tema}${blanco ? ' · sin contestar' : ''}${item.dudosa ? ' · marcada como dudosa' : ''}`),
    h('h3', null, item.enunciado),
    h(
      'ul',
      { class: 'opciones-repaso' },
      item.opciones.map((o, i) =>
        h(
          'li',
          { class: i === item.correcta ? 'bien' : i === item.respuesta ? 'mal' : '' },
          h('span', { class: 'letra' }, LETRAS[i]),
          h('span', { class: 'crece' }, o),
          i === item.correcta && h('strong', null, '✓ Correcta'),
          i === item.respuesta && i !== item.correcta && h('strong', null, '✗ Tu respuesta')
        )
      )
    ),
    App.explicacion(item),
    h(
      'button',
      {
        class: 'enlace',
        onclick: async (e) => {
          if (!(await UI.confirmar('¿Quitar esta pregunta?', 'Si está mal planteada, se borra de tus preguntas guardadas y no volverá a salir.', { si: 'Quitar', peligro: true }))) return;
          await UI.intentar(async () => {
            await api.pedir('pregunta:borrar', temarioId, item.qid);
            e.target.replaceWith(h('span', { class: 'suave' }, 'Quitada de tus preguntas.'));
            App.estado = await api.pedir('estado');
            App.pintarLateral();
          });
        },
      },
      'La pregunta está mal: quitarla'
    )
  );
  return tarjeta;
}

App.vistas.resultado = async function (caja, params) {
  const { temarioId, intento } = params;
  const r = intento.resultado;
  const malas = intento.items.filter(esFallo);
  const dudosas = intento.items.filter((i) => i.dudosa);
  const filtro = params.filtro === 'dudosas' && dudosas.length ? 'dudosas' : params.filtro === 'todas' || !malas.length ? 'todas' : 'falladas';
  const lista = filtro === 'todas' ? intento.items : filtro === 'dudosas' ? dudosas : malas;
  const filtrar = (f) => {
    params.filtro = f;
    App.pintar();
  };
  const temas = porTemas(intento.items);

  pon(
    caja,
    h(
      'div',
      { class: 'tarjeta resultado' },
      h('div', { class: `nota ${r.apto ? 'bien' : 'mal'}`, id: 'nota' }, h('strong', null, UI.nota(r.nota)), h('span', null, 'de 10')),
      h(
        'div',
        { class: 'crece' },
        h('h1', null, r.apto ? '¡Aprobado!' : 'No apto'),
        h('p', null, `${intento.titulo} · ${UI.fecha(intento.fecha)}`),
        h(
          'p',
          { class: 'cifras' },
          h('span', { class: 'insignia bien' }, `✓ ${UI.cuantos(r.aciertos, 'acierto', 'aciertos')}`),
          h('span', { class: 'insignia mal' }, `✗ ${UI.cuantos(r.fallos, 'fallo', 'fallos')}`),
          h('span', { class: 'insignia' }, `${r.blancos} en blanco`),
          h('span', { class: 'insignia' }, `⏱ ${UI.duracion(intento.duracionSeg)}`)
        ),
        h('p', { class: 'suave' }, `${intento.resta ? `Cada ${UI.nota(Math.round((1 / intento.resta) * 100) / 100)} fallos restan un acierto` : 'Los fallos no restan'} · aprobado desde ${UI.nota(intento.aprobado)}`)
      )
    ),
    h(
      'div',
      { class: 'acciones' },
      malas.length > 0 &&
        h(
          'button',
          { class: 'boton primario grande', id: 'practicar-fallos', onclick: () => App.empezarTest(temarioId, { tipo: 'repetir', intentoId: intento.id, soloFalladas: true }, { modo: 'practica' }) },
          malas.length === 1 ? 'Practicar la fallada' : `Practicar las ${malas.length} falladas`
        ),
      h('button', { class: 'boton grande', id: 'repetir', onclick: () => App.empezarTest(temarioId, { tipo: 'repetir', intentoId: intento.id }, { modo: intento.modo, limiteSeg: intento.limiteSeg }) }, '↻ Repetir este test'),
      h('button', { class: 'boton grande', onclick: () => App.ir('temario', { temarioId }) }, 'Volver al temario')
    ),
    temas.length > 1 &&
      h(
        'div',
        { class: 'tarjeta' },
        h('h2', null, 'Por temas'),
        temas.map((t) =>
          h('div', { class: 'fila-resumen' }, h('span', null, t.nombre), UI.progreso(t.aciertos, t.total, 'verde'), h('span', { class: 'suave' }, `${t.aciertos} de ${t.total}`))
        )
      ),
    h(
      'div',
      { class: 'filtros' },
      h('h2', null, 'Repaso'),
      h('button', { class: `boton ${filtro === 'falladas' ? 'elegido' : ''}`, disabled: !malas.length, onclick: () => filtrar('falladas') }, `Falladas (${malas.length})`),
      dudosas.length > 0 && h('button', { class: `boton ${filtro === 'dudosas' ? 'elegido' : ''}`, onclick: () => filtrar('dudosas') }, `Dudosas (${dudosas.length})`),
      h('button', { class: `boton ${filtro === 'todas' ? 'elegido' : ''}`, onclick: () => filtrar('todas') }, `Todas (${intento.items.length})`)
    ),
    !malas.length && h('p', null, '🎉 Ni un fallo.'),
    lista.map((item) => preguntaRepasada(temarioId, item, intento.items.indexOf(item) + 1))
  );
};
