'use strict';

/** Aviso de que falta la clave de Gemini. */
App.bandaClave = function () {
  if (App.estado.hayClave) return null;
  return h(
    'div',
    { class: 'banda' },
    h('div', null, h('strong', null, 'Falta tu clave gratuita de Gemini. '), 'Sin ella no se pueden crear preguntas (los tests ya creados sí se pueden hacer).'),
    h('button', { class: 'boton primario', onclick: () => App.abrirAjustes('clave') }, 'Poner la clave')
  );
};

App.vistas.inicio = async function (caja) {
  const temarios = App.estado.temarios;
  caja.append(App.bandaClave() || '');
  if (!temarios.length) {
    caja.append(
      h(
        'div',
        { class: 'portada tarjeta' },
        h('div', { class: 'portada-icono' }, '📚'),
        h('h1', null, 'Convierte tu temario en exámenes tipo test'),
        h(
          'ol',
          { class: 'pasos' },
          h('li', null, 'Añade el PDF de tu temario.'),
          h('li', null, 'Revisa los temas y guárdalo.'),
          h('li', null, 'Las preguntas se crean una sola vez y quedan guardadas.'),
          h('li', null, 'Haz tests por tema y simulacros de examen.')
        ),
        h('button', { class: 'boton primario grande', onclick: () => App.ir('importar') }, '＋ Añadir mi primer temario'),
        h('p', { class: 'suave' }, 'También puedes arrastrar el PDF a esta ventana.'),
        h('button', { class: 'enlace', onclick: () => App.restaurar() }, '¿Ya tienes un temario exportado? Impórtalo')
      )
    );
    return;
  }
  caja.append(
    h('h1', null, 'Mis temarios'),
    h(
      'div',
      { class: 'rejilla' },
      temarios.map((t) =>
        h(
          'button',
          { class: 'tarjeta ficha', onclick: () => App.ir('temario', { temarioId: t.id }) },
          h('h2', null, t.nombre),
          h('p', null, `${UI.cuantos(t.temas, 'tema', 'temas')} · ${UI.cuantos(t.preguntas, 'pregunta', 'preguntas')}`),
          h('p', { class: 'suave' }, t.tests ? `${UI.cuantos(t.tests, 'test hecho', 'tests hechos')} · última nota ${UI.nota(t.ultimaNota)}` : 'Todavía sin tests')
        )
      ),
      h('button', { class: 'tarjeta ficha nueva', onclick: () => App.ir('importar') }, h('span', { class: 'mas' }, '＋'), 'Nuevo temario')
    )
  );
};
