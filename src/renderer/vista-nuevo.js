'use strict';
/*
 * La guía «¿Cómo crear preguntas de un temario?» (botón de arriba y «Nuevo temario»): las preguntas
 * las hace la IA que quiera el usuario a partir del PDF, y aquí está el mensaje completo para pedírselas.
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
            UI.aviso('Mensaje copiado. Pégalo en tu IA junto al PDF (Ctrl+V).', 'bien');
          }),
      },
      '📋 Copiar el mensaje'
    );

  const paso = (n, titulo, ...contenido) =>
    h('div', { class: 'tarjeta paso' }, h('span', { class: 'numero' }, n), h('div', null, h('h2', null, titulo), ...contenido));

  caja.append(
    h('h1', null, '¿Cómo crear preguntas de un temario?'),
    h('p', null, 'Las preguntas las prepara la IA que tú quieras a partir del PDF. Aquí solo se importan, una vez, y quedan guardadas.'),
    paso(
      1,
      'Copia el mensaje para la IA',
      temarios.length > 0 && h('label', { class: 'campo' }, '¿Para qué temario?', para),
      h('p', null, 'No tienes que escribir nada: copia este mensaje entero. En él se le pide a la IA que saque todas las preguntas que dé cada tema y que guarde el archivo .json en el ', h('strong', null, 'Escritorio'), ' de tu ordenador. Después el programa las reparte en tests.'),
      h('p', { class: 'suave' }, 'Si tu IA no puede guardar en tu ordenador, te dará una descarga (suele ir a «Descargas»): pásala tú al Escritorio.'),
      copiar('copiar-instrucciones'),
      mensaje
    ),
    paso(
      2,
      'Abre tu IA y adjunta el temario',
      h('p', null, 'Entra en la IA que prefieras, empieza una conversación nueva y adjunta el PDF del temario (botón del clip o «+», o arrástralo). Tiene que ser una IA que admita archivos PDF.')
    ),
    paso(
      3,
      'Pega el mensaje y envíalo',
      h('p', null, 'Pulsa en la casilla de escribir, pega con Ctrl+V y envía. La IA leerá el PDF y preparará las preguntas; puede tardar unos minutos.')
    ),
    paso(
      4,
      'Descarga el archivo .json',
      h('p', null, 'La IA te entrega un archivo con las preguntas, sus 4 respuestas y cuál es la correcta. Descárgalo.'),
      h(
        'ul',
        null,
        h('li', null, 'Si te lo escribe en pantalla en vez de darte un archivo, dile: «dámelo como archivo .json descargable».'),
        h('li', null, 'Si tu IA no puede crear archivos, copia lo que escriba y guárdalo en un archivo de texto cuyo nombre acabe en .json.'),
        h('li', null, 'Si el temario es largo, te dará varios archivos (uno o más por tema): contéstale «sigue» y descarga cada uno.')
      )
    ),
    paso(
      5,
      'Impórtalo en TestTemarios',
      h('p', null, 'Elige el archivo .json que está en tu Escritorio (o arrástralo a esta ventana). Si hay varios, impórtalos uno a uno: se van sumando y aparecen los temas y sus tests.'),
      h('p', { class: 'suave' }, 'Desde aquí se importa también un temario exportado (.zip).'),
      h('button', { class: 'boton primario', id: 'importar-archivo', onclick: () => App.restaurar() }, '⬆ Importar el archivo')
    )
  );
};
