'use strict';
/* Se ejecuta dentro del programa solo con --e2e: maneja la ventana como lo haría una persona. */
const fs = require('fs');
const path = require('path');

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = function (ventana, app) {
  const wc = ventana.webContents;
  const fase = process.env.TESTTEMARIOS_FASE;
  const carpeta = process.env.TESTTEMARIOS_CAPTURAS;
  const fallos = [];
  const errores = [];

  const ok = (cond, texto) => {
    console.log(`  ${cond ? '✔' : '✘'} ${texto}`);
    if (!cond) fallos.push(texto);
  };
  wc.on('console-message', (e) => {
    if (e.level === 'error') errores.push(e.message);
  });

  const js = (codigo) => wc.executeJavaScript(codigo, true);
  async function espera(expresion, texto, ms = 10000) {
    const fin = Date.now() + ms;
    while (Date.now() < fin) {
      if (await js(`!!(${expresion})`)) return;
      await dormir(60);
    }
    await captura('error');
    throw new Error(`No ha llegado a pasar: ${texto || expresion}`);
  }
  const $ = (sel) => `document.querySelector(${JSON.stringify(sel)})`;
  async function pulsa(sel) {
    await espera(`${$(sel)} && !${$(sel)}.disabled`, sel);
    await js(`${$(sel)}.click()`);
    await dormir(80);
  }
  async function captura(nombre) {
    // Ningún hueco de la pantalla puede enseñar restos de programación.
    const rotos = await js(`(document.body.innerText.match(/\\[object \\w+\\]|\\bundefined\\b|\\bNaN\\b|\\bfalse\\b|\\bnull\\b/g) || []).join(' ')`);
    if (rotos) ok(false, `${nombre}: texto roto en pantalla: ${rotos}`);
    await dormir(400);
    // La primera captura de una ventana fuera de pantalla puede ser la imagen anterior: se descarta.
    await wc.capturePage().catch(() => {});
    wc.invalidate();
    await dormir(300);
    for (let i = 0; i < 4; i++) {
      try {
        fs.writeFileSync(path.join(carpeta, `${nombre}.png`), (await wc.capturePage()).toPNG());
        return;
      } catch (err) {
        await dormir(300);
      }
    }
    console.log(`  (sin captura ${nombre})`);
  }

  // Las respuestas falsas del Gemini de mentira empiezan siempre así.
  const esFalsa = `/^(No se regula|Corresponde al pleno|Tiene un plazo de tres)/`;
  const contesta = (bien) =>
    js(`(() => { const o=[...document.querySelectorAll('.opcion')];
      const b=o.find((x)=> ${bien ? '!' : ''}${esFalsa}.test(x.querySelector('.crece').textContent)); b.click(); })()`);
  const nota = () => js(`${$('#nota strong')}.textContent`);
  const cerrarAvisos = () => js(`document.getElementById('avisos').replaceChildren()`);

  const todoBloqueado = () => js(`['#btn-ajustes','#nuevo-temario','#importar-temario','#exportar-temario'].every((s)=>document.querySelector(s).disabled)
    && [...document.querySelectorAll('.lateral-temario')].every((b)=>b.disabled)`);

  async function completo() {
    await espera($('.bloqueo'), 'pantalla de bloqueo');
    ok(await todoBloqueado(), 'sin clave: todo bloqueado menos ponerla');
    ok(await js(`(async () => { await App.ir('importar'); return App.vista.nombre === 'inicio'; })()`), 'sin clave no se entra en otras pantallas');
    await captura('00-bloqueado');

    await js(`${$('#clave')}.value='clave-falsa-que-google-rechaza-000'`);
    await pulsa('#guardar-clave');
    await espera(`!/^(Comprobando|Sin clave)/.test(${$('#estado-clave')}.textContent)`, 'clave rechazada');
    ok((await todoBloqueado()) && !(await js(`App.estado.hayClave`)), 'una clave que Google rechaza no desbloquea');

    await js(`${$('#clave')}.value='clave-de-prueba-0000000000'`);
    await pulsa('#guardar-clave');
    await espera(`!${$('.bloqueo')} && !${$('#nuevo-temario')}.disabled`, 'desbloqueo');
    ok(await js(`!${$('#btn-ajustes')}.disabled && !${$('#importar-temario')}.disabled`), 'con la clave se desbloquea todo');
    await cerrarAvisos();
    await captura('01-inicio');

    await pulsa('#btn-ajustes');
    await pulsa('[data-muestra="oscuro"]');
    await espera(`document.documentElement.dataset.color==='oscuro'`);
    await cerrarAvisos();
    await captura('02-ajustes');
    await pulsa('[data-muestra="claro"]');
    await pulsa('#cerrar-ajustes');

    await js(`App.importar([${JSON.stringify(process.env.TESTTEMARIOS_PDF)}]); 0`);
    await espera($('#guardar-temario'), 'revisión', 20000);
    ok((await js(`document.querySelectorAll('.fila-tema').length`)) === 3, 'encuentra los 3 temas del PDF');
    await captura('03-revision');
    await pulsa('#guardar-temario');
    await espera(`App.detalle && App.detalle.totalPreguntas===9 && !App.gen`, 'preguntas creadas', 20000);
    ok(true, 'al guardar crea 9 preguntas y las guarda');
    await cerrarAvisos();
    await captura('04-temario');

    await pulsa('#exportar');
    await espera(`document.getElementById('avisos').textContent.includes('Exportado con 9 preguntas')`, 'exportación');
    ok(fs.statSync(process.env.TESTTEMARIOS_ARCHIVO).size > 500, 'exporta el temario con sus preguntas a un archivo');
    await cerrarAvisos();
    await pulsa('#exportar-temario');
    await espera(`document.getElementById('avisos').textContent.includes('Exportado con 9 preguntas')`, 'exportación desde la barra');
    ok(!(await js(`!!${$('.modal')}`)), 'el botón de la barra exporta el temario abierto sin preguntar');
    await cerrarAvisos();

    // Test de un tema en modo práctica: una mal y dos bien.
    await pulsa('.hacer-test');
    await pulsa('.modal-botones .primario');
    await espera($('.opcion'), 'test');
    await contesta(false);
    await espera($('.opcion.mal'), 'corrección al momento');
    ok(await js(`!!${$('.opcion.bien')} && !!${$('.explicacion blockquote')}`), 'práctica: marca la mala, la buena y enseña la cita');
    await captura('05-practica');
    for (let i = 0; i < 2; i++) {
      await pulsa('#siguiente');
      await contesta(true);
    }
    await pulsa('#entregar');
    await espera($('#nota'), 'resultado');
    ok((await nota()) === '5,56', `2 bien y 1 mal con penalización = 5,56 (sale ${await nota()})`);
    ok((await js(`document.querySelectorAll('.repaso').length`)) === 1, 'el repaso muestra la fallada');
    await captura('06-resultado');

    await pulsa('#practicar-fallos');
    await espera($('.opcion'));
    await contesta(true);
    await pulsa('#entregar');
    await espera($('#nota'));
    ok((await nota()) === '10', 'practicar las falladas y acertar da un 10');

    // Simulacro con todo el temario.
    await pulsa('#marca');
    await pulsa('.ficha');
    await pulsa('#simulacro');
    await pulsa('.modal-botones .primario');
    await espera($('.opcion'));
    ok((await js(`document.querySelectorAll('.num').length`)) === 9, 'el simulacro lleva las 9 preguntas');
    ok(await js(`/⏱ (1:30:00|1:29:)/.test(${$('.reloj')}.textContent)`), 'cuenta atrás de 90 minutos');
    wc.sendInputEvent({ type: 'keyDown', keyCode: '2' });
    await espera($('.opcion.elegida'), 'contestar con el teclado');
    ok(!(await js(`!!${$('.opcion.bien')}`)), 'en examen no corrige al momento');
    await js(`document.querySelectorAll('.opcion')[1].click()`); // quita la respuesta
    await contesta(true);
    await pulsa('#siguiente');
    await contesta(false);
    await js(`[...document.querySelectorAll('.navegacion button')].find((b)=>b.textContent.includes('dudosa')).click()`);
    await pulsa('#siguiente');
    await captura('07-simulacro');
    await pulsa('#entregar');
    await pulsa('.modal-botones .primario'); // entregar con preguntas en blanco
    await espera($('#nota'));
    ok((await nota()) === '0,74', `1 bien, 1 mal y 7 en blanco = 0,74 (sale ${await nota()})`);
    await captura('08-resultado-simulacro');

    await pulsa('#repetir');
    await espera($('.opcion'));
    await contesta(true);
    await pulsa('.cabecera-test .boton');
    await pulsa('.modal-botones .peligro');
    await espera($('#simulacro'), 'vuelta al temario');
    ok((await js(`document.querySelectorAll('.tabla tbody tr').length`)) === 3, 'historial con 3 tests (el abandonado no cuenta)');
    ok(await js(`!${$('#repasar-fallos')}.disabled`), 'quedan fallos para repasar');

    // Tiempo agotado: se entrega solo.
    await js(`App.empezarTest(App.detalle.id, {tipo:'simulacro', n:3}, {modo:'examen', limiteSeg:2}); 0`);
    await espera($('.reloj'));
    await espera($('#nota'), 'entrega automática al acabar el tiempo', 8000);
    ok(true, 'al acabar el tiempo se entrega solo');
    await pulsa('#marca');
    await pulsa('.ficha');
    await espera($('#simulacro'));
    await captura('09-historial');
    await js(`${$('#principal')}.scrollTop = 99999`);
    await captura('09b-historial-abajo');

    await pulsa('#btn-ajustes');
    await pulsa('[data-muestra="rojo"]');
    await pulsa('[data-letra-boton="muygrande"]');
    await pulsa('#cerrar-ajustes');
    await cerrarAvisos();
    await captura('10-rojo-letra-grande');
    await pulsa('.hacer-test');
    await pulsa('.modal-botones .primario');
    await espera($('.opcion'));
    await contesta(false);
    await captura('11-test-rojo');
    await pulsa('.cabecera-test .boton');
    await pulsa('.modal-botones .peligro');
    await espera($('#simulacro'));
  }

  async function reabrir() {
    await espera($('.ficha'), 'temario guardado');
    ok(await js(`document.documentElement.dataset.color==='rojo' && document.documentElement.dataset.letra==='muygrande'`), 'recuerda color y letra');
    ok(await js(`App.estado.hayClave && App.estado.temarios[0].preguntas===9 && App.estado.temarios[0].tests===4`), 'conserva la clave, las 9 preguntas y los 4 tests');
    await pulsa('.ficha');
    await pulsa('.tabla tbody tr .boton');
    await espera($('#nota'), 'repasar un test antiguo');
    ok(true, 'se puede repasar un test antiguo');
    await pulsa('#marca');
    await pulsa('.ficha');
    await pulsa('#borrar-temario');
    await pulsa('.modal-botones .peligro');
    await espera($('.portada'), 'temario borrado');
    ok(await js(`App.estado.temarios.length===0`), 'borrar el temario lo quita todo');

    await pulsa('#importar-temario');
    await espera(`App.detalle && App.estado.temarios.length===1 && ${$('#simulacro')}`, 'importación');
    ok(await js(`App.detalle.totalPreguntas===9 && App.detalle.peticionesPendientes===0 && !${$('#simulacro')}.disabled`), 'importar lo recupera con las 9 preguntas, listo para hacer tests');
    await captura('12-importado');

    // Con dos temarios y ninguno abierto, la barra pregunta cuál exportar.
    await pulsa('#importar-temario');
    await espera(`App.estado.temarios.length===2 && ${$('#simulacro')}`, 'segunda importación');
    await pulsa('#marca');
    await cerrarAvisos();
    await pulsa('#exportar-temario');
    ok((await js(`document.querySelectorAll('.modal-botones button').length`)) === 3, 'con varios temarios pregunta cuál exportar');
    await captura('12b-cual-exportar');
    await pulsa('.modal-botones button:nth-child(2)');
    await espera(`document.getElementById('avisos').textContent.includes('Exportado con 9 preguntas')`, 'exportación elegida');
    ok(true, 'exporta el temario elegido');
    await cerrarAvisos();

    await pulsa('#btn-ajustes');
    await pulsa('#borrar-clave');
    await pulsa('.modal-botones .peligro');
    await espera($('.bloqueo'), 'bloqueo al borrar la clave');
    ok(await todoBloqueado(), 'al borrar la clave se vuelve a bloquear, con el temario guardado');
    await cerrarAvisos();
    await captura('13-bloqueado-con-temario');
  }

  wc.once('did-finish-load', async () => {
    ventana.setPosition(-4000, 40);
    ventana.setSize(1366, 900);
    ventana.showInactive();
    wc.setBackgroundThrottling(false); // fuera de pantalla, sin esto las capturas salen atrasadas
    try {
      await (fase === 'reabrir' ? reabrir() : completo());
    } catch (e) {
      ok(false, e.message);
    }
    ok(!errores.length, `sin errores en la consola ${errores.slice(0, 3).join(' | ')}`);
    app.exit(fallos.length ? 1 : 0);
  });
};
