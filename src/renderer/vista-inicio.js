'use strict';

App.vistas.inicio = async function (caja) {
  const temarios = App.estado.temarios;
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
          h('li', null, 'Dale a tu Claude el PDF de tu temario, con las instrucciones del programa.'),
          h('li', null, 'Importa aquí el archivo que te devuelva.'),
          h('li', null, 'Haz tests por tema y el examen general de todo.')
        ),
        h('button', { class: 'boton primario grande', onclick: () => App.ir('nuevo') }, '＋ Añadir mi primer temario'),
        h('button', { class: 'enlace', onclick: () => App.restaurar() }, '¿Ya tienes el archivo? Impórtalo')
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
      h('button', { class: 'tarjeta ficha nueva', onclick: () => App.ir('nuevo') }, h('span', { class: 'mas' }, '＋'), 'Nuevo temario')
    )
  );
};
