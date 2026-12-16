'use strict';
/* La rueda dentada: colores, letra, clave de Gemini y reglas de examen. Se abre encima de lo que haya. */

const COLORES = [
  ['claro', 'Claro'], ['oscuro', 'Oscuro'], ['rosa', 'Rosa'], ['manzana', 'Blanco y manzana'],
  ['naranja', 'Blanco y naranja'], ['morado', 'Blanco y morado'], ['rojo', 'Rojo y negro'], ['lima', 'Lima y negro'],
];

/** El formulario de la clave: lo usan la pantalla de bloqueo y la rueda dentada. */
App.formularioClave = function ({ boton = 'Guardar', alGuardar }) {
  const campo = h('input', { type: 'password', id: 'clave', placeholder: App.estado.hayClave ? '•••••••• (guardada)' : 'Pega aquí tu clave', autocomplete: 'off', spellcheck: 'false' });
  const estado = h('p', { class: 'suave', id: 'estado-clave' }, App.estado.hayClave ? '✓ Clave guardada (cifrada en este PC).' : 'Sin clave todavía.');
  const guardar = async () => {
    estado.textContent = 'Comprobando…';
    try {
      const r = await api.pedir('clave:guardar', campo.value);
      App.estado = await api.pedir('estado');
      await alGuardar();
      UI.aviso(r.aviso || `Clave correcta. Modelos gratuitos disponibles: ${r.modelos.join(', ')}.`, r.aviso ? 'error' : 'bien');
    } catch (e) {
      estado.textContent = e.message;
    }
  };
  campo.addEventListener('keydown', (e) => e.key === 'Enter' && guardar());
  return [
    h(
      'ol',
      { class: 'suave' },
      h('li', null, 'Pulsa «Conseguir clave» y entra con tu cuenta de Google.'),
      h('li', null, 'Crea una clave en un proyecto sin facturación (así nunca puede costarte dinero).'),
      h('li', null, 'Cópiala y pégala aquí.')
    ),
    h('button', { class: 'boton', onclick: () => api.pedir('clave:conseguir') }, 'Conseguir clave ↗'),
    h(
      'div',
      { class: 'linea' },
      campo,
      h('button', { class: 'boton', title: 'Mostrar u ocultar', onclick: () => (campo.type = campo.type === 'password' ? 'text' : 'password') }, '👁'),
      h('button', { class: 'boton primario', id: 'guardar-clave', onclick: guardar }, boton)
    ),
    estado,
  ];
};

App.abrirAjustes = function (foco) {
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

  function apartadoClave() {
    return h(
      'section',
      null,
      h('h3', null, 'Clave gratuita de Gemini'),
      App.formularioClave({ alGuardar: pintar }),
      App.estado.hayClave &&
        h(
          'button',
          {
            class: 'enlace',
            id: 'borrar-clave',
            onclick: async () => {
              const aviso = 'El programa se bloqueará hasta que pongas otra. Tus temarios y tests se conservan.';
              if (!(await UI.confirmar('¿Borrar la clave de este PC?', aviso, { si: 'Borrar clave', peligro: true }))) return;
              await api.pedir('clave:borrar');
              App.estado = await api.pedir('estado');
              cerrar(); // al cerrar se repinta, ya bloqueado
            },
          },
          'Borrar la clave'
        )
    );
  }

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
      apartadoClave(),
      h(
        'section',
        null,
        h('h3', null, 'Creación de preguntas'),
        h('label', { class: 'campo' }, 'Cuántas preguntas sacar de cada tema', lista(a.densidad, [['pocas', 'Pocas'], ['normal', 'Normal'], ['muchas', 'Muchas']], (v) => guardar({ densidad: v }))),
        h(
          'label',
          { class: 'campo' },
          'Modelo de Gemini',
          lista(
            a.modelo,
            [['auto', 'Automático (recomendado)'], ...['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'].map((m) => [m, m])],
            (v) => guardar({ modelo: v })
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
        h('label', { class: 'campo' }, 'Preguntas del simulacro', numero('simulacroPreguntas', 5, 300)),
        h('label', { class: 'campo' }, 'Minutos del simulacro (0 = sin límite)', numero('simulacroMinutos', 0, 600))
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
  if (foco === 'clave') panel.querySelector('#clave').focus();
};
