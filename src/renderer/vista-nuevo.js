'use strict';
/* «Nuevo temario»: las preguntas las hace tu Claude a partir del PDF; aquí se le dan las instrucciones. */

App.vistas.nuevo = async function (caja) {
  const { temarios } = App.estado;
  const texto = h('pre', { class: 'instrucciones', id: 'texto-instrucciones' });
  const para = h(
    'select',
    { id: 'para', onchange: () => mostrar() },
    h('option', { value: '' }, 'Un temario nuevo'),
    temarios.map((t) => h('option', { value: t.id }, `Más preguntas para «${t.nombre}»`))
  );
  const elegido = () => para.value || null;
  const mostrar = async () => {
    texto.textContent = await api.pedir('instrucciones:leer', elegido());
  };
  await mostrar();

  const paso = (n, titulo, ...contenido) =>
    h('div', { class: 'tarjeta paso' }, h('span', { class: 'numero' }, n), h('div', null, h('h2', null, titulo), ...contenido));

  caja.append(
    h('h1', null, 'Nuevo temario'),
    h('p', null, 'Las preguntas las prepara tu Claude a partir del PDF, con tu suscripción. Aquí solo se importan, una vez, y quedan guardadas.'),
    paso(
      1,
      'Copia las instrucciones',
      temarios.length > 0 && h('label', { class: 'campo' }, 'Para', para),
      h(
        'button',
        {
          class: 'boton primario',
          id: 'copiar-instrucciones',
          onclick: () =>
            UI.intentar(async () => {
              await api.pedir('instrucciones:copiar', elegido());
              UI.aviso('Instrucciones copiadas. Pégalas en Claude junto al PDF.', 'bien');
            }),
        },
        '📋 Copiar instrucciones para Claude'
      ),
      h('details', null, h('summary', null, 'Ver lo que se copia'), texto)
    ),
    paso(
      2,
      'Pásaselas a Claude con el PDF',
      h('p', null, 'En claude.ai adjunta el PDF de tu temario, pega las instrucciones y envía. Al terminar, descarga el archivo .json que te entregue.'),
      h('button', { class: 'boton', onclick: () => api.pedir('claude:abrir') }, 'Abrir claude.ai ↗')
    ),
    paso(
      3,
      'Importa lo que te devuelva',
      h('p', null, 'Elige el archivo descargado (o arrástralo a esta ventana). Si te da un archivo por tema, impórtalos uno a uno: se van sumando.'),
      h('button', { class: 'boton primario', id: 'importar-claude', onclick: () => App.restaurar() }, '⬆ Importar el archivo')
    )
  );
};
