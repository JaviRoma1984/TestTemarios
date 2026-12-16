'use strict';

/** Lo único que se puede hacer mientras no haya clave. */
function pantallaBloqueo() {
  return h(
    'div',
    { class: 'portada tarjeta bloqueo' },
    h('div', { class: 'portada-icono' }, '🔒'),
    h('h1', null, 'Añade tu clave de Gemini para empezar'),
    h('p', null, 'El resto del programa se desbloquea en cuanto la guardes.'),
    App.formularioClave({ boton: 'Guardar y desbloquear', alGuardar: () => App.pintar() })
  );
}

App.vistas.inicio = async function (caja) {
  if (App.bloqueado()) {
    caja.append(pantallaBloqueo());
    return;
  }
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
