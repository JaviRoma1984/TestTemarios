'use strict';
/* El test, al estilo de autoescuela: una pregunta, cuatro respuestas y el panel de números. */

const LETRAS = ['A', 'B', 'C', 'D'];

/**
 * Bloque de una respuesta, con su letra en grande (A, B, C o D).
 * @param {{clase?:string, sello?:string, onclick?:Function}} o  sin «onclick» no es un botón (repaso)
 */
App.bloque = function (i, texto, { clase = '', sello = '', onclick = null } = {}) {
  return h(
    onclick ? 'button' : 'div',
    { class: `opcion ${clase}`, 'aria-pressed': onclick ? String(clase.includes('elegida')) : null, onclick },
    h('span', { class: 'letra' }, LETRAS[i]),
    h('span', { class: 'crece' }, texto),
    sello && h('span', { class: 'sello' }, sello)
  );
};

App.vistas.test = async function (caja, { temarioId, test, modo, limiteSeg }) {
  const items = test.items;
  const practica = modo === 'practica';
  let actual = 0;
  let terminado = false;
  const inicio = Date.now();
  const segundos = () => (Date.now() - inicio) / 1000;

  const reloj = h('span', { class: 'reloj' });
  const contador = h('span', { class: 'contador' });
  const tarjeta = h('div', { class: 'tarjeta pregunta' });
  const rejilla = h('div', { class: 'numeros' });
  const resumen = h('p', { class: 'suave' });

  const contestadas = () => items.filter((i) => i.respuesta !== null).length;

  function pintarReloj() {
    if (limiteSeg) {
      const quedan = limiteSeg - segundos();
      reloj.textContent = `⏱ ${UI.duracion(quedan)}`;
      reloj.classList.toggle('poco', quedan < 120);
      if (quedan <= 0) {
        UI.aviso('Se ha acabado el tiempo.', 'error');
        document.getElementById('capas').replaceChildren();
        terminar();
      }
    } else {
      reloj.textContent = `⏱ ${UI.duracion(segundos())}`;
    }
  }

  function responder(i) {
    const item = items[actual];
    if (practica && item.respuesta !== null) return; // ya corregida
    item.respuesta = !practica && item.respuesta === i ? null : i;
    pintar();
  }

  function mover(paso) {
    actual = Math.min(items.length - 1, Math.max(0, actual + paso));
    pintar();
  }

  function pintar() {
    const item = items[actual];
    const corregida = practica && item.respuesta !== null;
    contador.textContent = `Pregunta ${actual + 1} de ${items.length}`;
    tarjeta.replaceChildren(
      ...[
        item.tema && item.tema !== test.titulo && h('p', { class: 'suave' }, item.tema),
        h('h2', { class: 'enunciado' }, item.enunciado),
        h(
          'div',
          { class: `opciones ${corregida ? 'corregida' : item.respuesta !== null ? 'marcada' : ''}` },
          item.opciones.map((opcion, i) => {
            let clase = item.respuesta === i ? 'elegida' : '';
            let sello = !corregida && item.respuesta === i ? 'Tu respuesta' : '';
            if (corregida && i === item.correcta) {
              clase = 'bien';
              sello = '✓ Correcta';
            } else if (corregida && item.respuesta === i) {
              clase = 'mal';
              sello = '✗ Tu respuesta';
            }
            return App.bloque(i, opcion, { clase, sello, onclick: () => responder(i) });
          })
        ),
        corregida && App.explicacion(item),
        h(
          'div',
          { class: 'navegacion' },
          h('button', { class: 'boton', disabled: actual === 0, onclick: () => mover(-1) }, '‹ Anterior'),
          h('button', { class: `boton ${item.dudosa ? 'dudosa' : ''}`, onclick: () => { item.dudosa = !item.dudosa; pintar(); } }, item.dudosa ? '★ Marcada como dudosa' : '☆ Marcar dudosa'),
          actual < items.length - 1
            ? h('button', { class: 'boton primario', id: 'siguiente', onclick: () => mover(1) }, 'Siguiente ›')
            : h('button', { class: 'boton primario', id: 'entregar-final', onclick: entregar }, 'Terminar test')
        ),
      ].filter(Boolean)
    );
    rejilla.replaceChildren(
      ...items.map((it, i) => {
        let clase = it.respuesta !== null ? 'contestada' : '';
        if (practica && it.respuesta !== null) clase = it.respuesta === it.correcta ? 'bien' : 'mal';
        return h(
          'button',
          { class: `num ${clase} ${it.dudosa ? 'dudosa' : ''} ${i === actual ? 'actual' : ''}`, onclick: () => { actual = i; pintar(); } },
          i + 1
        );
      })
    );
    resumen.textContent = `${UI.cuantos(contestadas(), 'contestada', 'contestadas')} · ${items.length - contestadas()} sin contestar`;
  }

  async function entregar() {
    const faltan = items.length - contestadas();
    if (faltan && !(await UI.confirmar('¿Entregar el test?', `Quedan ${UI.cuantos(faltan, 'pregunta sin contestar', 'preguntas sin contestar')}.`, { si: 'Entregar' }))) return;
    await terminar();
  }

  async function terminar() {
    if (terminado) return;
    terminado = true;
    const duracion = segundos();
    await UI.intentar(async () => {
      const intento = await api.pedir('test:terminar', temarioId, {
        tipo: test.tipo,
        temaId: test.temaId,
        parte: test.parte,
        titulo: test.titulo,
        modo,
        limiteSeg,
        duracionSeg: duracion,
        items,
      });
      cerrar();
      await App.ir('resultado', { temarioId, intento, filtro: 'falladas' });
    });
    // Si no se pudo guardar, el test sigue en pantalla para volver a intentarlo (ya sin cuenta atrás).
    if (App.testActivo) {
      terminado = false;
      clearInterval(tic);
    }
  }

  function teclado(e) {
    if (document.querySelector('.fondo, .panel-ajustes')) return;
    const k = e.key.toLowerCase();
    const i = ['1', '2', '3', '4'].indexOf(k) !== -1 ? Number(k) - 1 : ['a', 'b', 'c', 'd'].indexOf(k);
    if (i >= 0 && !e.ctrlKey && !e.altKey) responder(i);
    else if (e.key === 'ArrowRight') mover(1);
    else if (e.key === 'ArrowLeft') mover(-1);
    else return;
    e.preventDefault();
  }

  const tic = setInterval(pintarReloj, 500);
  function cerrar() {
    clearInterval(tic);
    document.removeEventListener('keydown', teclado);
    App.testActivo = null;
    api.pedir('test:enCurso', false);
  }

  document.addEventListener('keydown', teclado);
  caja.classList.add('ancho-test');
  caja.append(
    h(
      'div',
      { class: 'cabecera-test' },
      h('div', null, h('h1', null, test.titulo), contador),
      h('div', { class: 'linea' }, reloj, h('button', { class: 'boton', onclick: () => App.ir('temario', { temarioId }) }, 'Salir'))
    ),
    h(
      'div',
      { class: 'test' },
      tarjeta,
      h(
        'aside',
        { class: 'tarjeta panel-numeros' },
        rejilla,
        resumen,
        h('button', { class: 'boton primario ancho', id: 'entregar', onclick: entregar }, practica ? 'Terminar test' : 'Entregar examen')
      )
    )
  );
  pintar();
  pintarReloj();
  // Se marca después de pintar, para que esta misma pantalla llegue a mostrarse.
  setTimeout(() => {
    App.testActivo = { cerrar };
    api.pedir('test:enCurso', true);
  }, 0);
};

/** Explicación y cita del temario que justifican la respuesta correcta (si el archivo las trae). */
App.explicacion = function (item) {
  return h(
    'div',
    { class: 'explicacion' },
    item.explicacion && h('p', null, item.explicacion),
    item.cita && h('blockquote', null, `«${item.cita}»`),
    item.pagina > 0 && h('p', { class: 'suave' }, `Temario, página ${item.pagina}`)
  );
};
