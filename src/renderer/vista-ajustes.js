'use strict';
/* La rueda dentada: colores, letra y reglas de examen. Se abre encima de lo que haya. */

const COLORES = [
  ['claro', 'Claro'], ['oscuro', 'Oscuro'], ['rosa', 'Rosa'], ['manzana', 'Blanco y manzana'],
  ['naranja', 'Blanco y naranja'], ['morado', 'Blanco y morado'], ['rojo', 'Rojo y negro'], ['lima', 'Lima y negro'],
];

App.abrirAjustes = function () {
  document.querySelector('.panel-ajustes-fondo')?.remove();
  const cuerpo = h('div');
  const cerrar = () => {
    fondo.remove();
    document.removeEventListener('keydown', tecla);
    App.pintar();
  };
  const tecla = (e) => e.key === 'Escape' && !document.querySelector('.fondo') && cerrar();

  const guardar = async (cambios) => {
    await UI.intentar(async () => {
      App.estado.ajustes = await api.pedir('ajustes:guardar', cambios);
      App.aplicarEstilo();
      pintar();
    });
  };

  const lista = (valor, opciones, alCambiar) =>
    h('select', { onchange: (e) => alCambiar(e.target.value) }, opciones.map(([v, t]) => h('option', { value: v, selected: String(v) === String(valor) }, t)));

  const numero = (clave, min, max, paso = 1) =>
    h('input', { type: 'number', min, max, step: paso, value: App.estado.ajustes[clave], onchange: (e) => guardar({ [clave]: Number(e.target.value) }) });

  function pintar() {
    const a = App.estado.ajustes;
    const arriba = panel.scrollTop;
    cuerpo.replaceChildren(
      h(
        'section',
        null,
        h('h3', null, 'Color'),
        h(
          'div',
          { class: 'muestras' },
          COLORES.map(([id, nombre]) =>
            h(
              'button',
              { class: `muestra-color ${a.color === id ? 'elegida' : ''}`, 'data-muestra': id, onclick: () => guardar({ color: id }) },
              h('span', { class: 'vista-color', 'data-color': id }, h('i'), h('b')),
              nombre
            )
          )
        )
      ),
      h(
        'section',
        null,
        h('h3', null, 'Tamaño de letra'),
        h(
          'div',
          { class: 'linea' },
          [['normal', 'Normal'], ['grande', 'Grande'], ['muygrande', 'Muy grande']].map(([v, t]) =>
            h('button', { class: `boton ${a.letra === v ? 'elegido' : ''}`, 'data-letra-boton': v, onclick: () => guardar({ letra: v }) }, t)
          )
        )
      ),
      h(
        'section',
        null,
        h('h3', null, 'Exámenes'),
        h(
          'label',
          { class: 'campo' },
          'Fallos que restan',
          lista(
            a.resta === 0 ? 0 : Math.round(1 / a.resta),
            [[0, 'Los fallos no restan'], [2, 'Cada 2 fallos restan 1 acierto'], [3, 'Cada 3 fallos restan 1 acierto (habitual)'], [4, 'Cada 4 fallos restan 1 acierto']],
            (v) => guardar({ resta: Number(v) ? 1 / Number(v) : 0 })
          )
        ),
        h('label', { class: 'campo' }, 'Nota para aprobar (sobre 10)', numero('aprobado', 1, 10, 0.5)),
        h('label', { class: 'campo' }, 'Preguntas de cada test de un tema (máximo 50)', numero('testTema', 5, 50)),
        h('label', { class: 'campo' }, 'Preguntas del examen general (máximo 100)', numero('simulacroPreguntas', 5, 100)),
        h('label', { class: 'campo' }, 'Minutos del examen general (0 = sin límite)', numero('simulacroMinutos', 0, 600))
      ),
      h('p', { class: 'suave' }, `TestTemarios ${App.estado.version}`)
    );
    panel.scrollTop = arriba;
  }

  const panel = h(
    'aside',
    { class: 'panel-ajustes', role: 'dialog', 'aria-label': 'Configuración' },
    h('div', { class: 'cabecera' }, h('h2', null, '⚙ Configuración'), h('button', { class: 'boton', id: 'cerrar-ajustes', onclick: cerrar }, '✕ Cerrar')),
    cuerpo
  );
  const fondo = h('div', { class: 'panel-ajustes-fondo', onmousedown: (e) => e.target === fondo && cerrar() }, panel);
  document.getElementById('capas').prepend(fondo);
  document.addEventListener('keydown', tecla);
  pintar();
};
