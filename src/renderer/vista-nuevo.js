'use strict';
/*
 * La guía «¿Cómo crear preguntas de un temario?» (botón de arriba y «Nuevo temario»): las preguntas
 * las hace tu Claude a partir del PDF, y aquí está el mensaje completo para pedírselas.
 */

App.vistas.nuevo = async function (caja) {
  const { temarios } = App.estado;
  const mensaje = h('pre', { class: 'instrucciones', id: 'texto-instrucciones' });
  const para = h(
    'select',
    { id: 'para', onchange: () => mostrar() },
    h('option', { value: '' }, 'Un temario nuevo'),
    temarios.map((t) => h('option', { value: t.id }, `Más preguntas para «${t.nombre}»`))
  );
  const elegido = () => para.value || null;
  const mostrar = async () => {
    mensaje.textContent = await api.pedir('instrucciones:leer', elegido());
  };
  await mostrar();

  const copiar = (id) =>
    h(
      'button',
      {
        class: 'boton primario',
        id,
        onclick: () =>
          UI.intentar(async () => {
            await api.pedir('instrucciones:copiar', elegido());
            UI.aviso('Mensaje copiado. Pégalo en Claude junto al PDF (Ctrl+V).', 'bien');
          }),
      },
      '📋 Copiar el mensaje'
    );

  const paso = (n, titulo, ...contenido) =>
    h('div', { class: 'tarjeta paso' }, h('span', { class: 'numero' }, n), h('div', null, h('h2', null, titulo), ...contenido));

  caja.append(
    h('h1', null, '¿Cómo crear preguntas de un temario?'),
    h('p', null, 'Las preguntas las prepara tu Claude a partir del PDF, con tu suscripción. Aquí solo se importan, una vez, y quedan guardadas.'),
    paso(
      1,
      'Copia el mensaje para la IA',
      temarios.length > 0 && h('label', { class: 'campo' }, '¿Para qué temario?', para),
      h('p', null, 'No tienes que escribir nada: pulsa el botón. El mensaje entero está al final de esta página.'),
      copiar('copiar-instrucciones')
    ),
    paso(
      2,
      'Abre Claude y adjunta tu temario',
      h('p', null, 'Entra en claude.ai, empieza una conversación nueva y adjunta el PDF del temario (botón del clip o «+», o arrástralo).'),
      h('button', { class: 'boton', onclick: () => api.pedir('claude:abrir') }, 'Abrir claude.ai ↗')
    ),
    paso(
      3,
      'Pega el mensaje y envíalo',
      h('p', null, 'Pulsa en la casilla de escribir, pega con Ctrl+V y envía. Claude leerá el PDF y preparará las preguntas; puede tardar unos minutos.')
    ),
    paso(
      4,
      'Descarga el archivo .json',
      h('p', null, 'Claude te entrega un archivo con las preguntas, sus 4 respuestas y cuál es la correcta. Descárgalo.'),
      h(
        'ul',
        null,
        h('li', null, 'Si te lo escribe en pantalla en vez de darte un archivo, dile: «dámelo como archivo .json descargable».'),
        h('li', null, 'Si el temario es largo, te dará un archivo por tema: contéstale «sigue» y descarga cada uno.')
      )
    ),
    paso(
      5,
      'Impórtalo en TestTemarios',
      h('p', null, 'Elige el archivo descargado (o arrástralo a esta ventana). Si hay varios, impórtalos uno a uno: se van sumando y aparecen los temas y sus tests.'),
      h('button', { class: 'boton primario', id: 'importar-claude', onclick: () => App.restaurar() }, '⬆ Importar el archivo')
    ),
    h(
      'div',
      { class: 'tarjeta' },
      h('div', { class: 'cabecera' }, h('h2', null, 'Mensaje completo para la IA'), copiar('copiar-mensaje')),
      mensaje
    )
  );
};
