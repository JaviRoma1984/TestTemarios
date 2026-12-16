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

  // En los archivos de prueba la respuesta verdadera empieza por «Correcta».
  const contesta = (bien) =>
    js(`(() => { const o=[...document.querySelectorAll('.opcion')];
      const b=o.find((x)=> ${bien ? '' : '!'}/^Correcta /.test(x.querySelector('.crece').textContent)); b.click(); })()`);
  const nota = () => js(`${$('#nota strong')}.textContent`);
  const cerrarAvisos = () => js(`document.getElementById('avisos').replaceChildren()`);

  // El diálogo de abrir o guardar no se muestra en las pruebas: se le dice qué archivo «elegir».
  const elegir = (ruta) => (process.env.TESTTEMARIOS_ARCHIVO = ruta);
  const zipExportado = process.env.TESTTEMARIOS_ARCHIVO;
  const todoAbierto = () => js(`['#btn-ajustes','#btn-guia','#nuevo-temario'].every((s)=>!document.querySelector(s).disabled) && !document.querySelector('.bloqueo, #clave')`);

  // Se importa desde el paso 5 de la guía.
  const importar = async () => {
    await pulsa('#btn-guia');
    await pulsa('#importar-archivo');
  };

  async function completo() {
    await espera($('.portada'), 'portada');
    ok(await todoAbierto(), 'al abrir está todo desbloqueado, sin pedir ninguna clave');
    ok(await js(`!/Gemini|clave/i.test(document.body.innerText)`), 'no queda rastro de Gemini en el inicio');
    ok(await js(`!/claude/i.test(document.body.innerText)`), 'el inicio tampoco nombra ninguna IA en concreto');
    ok(await js(`!${$('#importar-temario')} && !/Impórtalo|Importar temario/.test(document.body.innerText)`), 'la página principal no tiene botón de importar');
    await captura('01-inicio');

    await pulsa('#btn-ajustes');
    await pulsa('[data-muestra="oscuro"]');
    await espera(`document.documentElement.dataset.color==='oscuro'`);
    ok(await js(`!/Gemini|clave|Cobertura/i.test(${$('.panel-ajustes')}.textContent)`), 'en ajustes no queda nada de Gemini');
    await captura('02-ajustes');
    await pulsa('[data-muestra="claro"]');
    await pulsa('#cerrar-ajustes');
    ok(await js(`App.estado.ajustes.testTema===50 && App.estado.ajustes.simulacroPreguntas===100`), 'de fábrica: tests de 50 y examen general de 100');

    ok(await js(`(() => { const g=${$('#btn-guia')}.getBoundingClientRect(), r=${$('#btn-ajustes')}.getBoundingClientRect();
      return ${$('#btn-guia')}.textContent==='¿Cómo crear preguntas de un temario?' && g.right<=r.left && Math.abs((g.top+g.bottom)-(r.top+r.bottom))<8; })()`), 'el botón de la guía está a la izquierda de la rueda dentada');
    await pulsa('#btn-guia');
    await espera($('#copiar-instrucciones'), 'guía paso a paso');
    ok(await js(`api.pedir('instrucciones:leer').then((t) => { const p=${$('#texto-instrucciones')}, paso1=document.querySelector('.paso');
      return p.textContent === t && p.offsetHeight > 300 && paso1.contains(p) && paso1.contains(${$('#copiar-instrucciones')}); })`), 'el paso 1 enseña el mensaje completo y el botón de copiarlo');
    ok(await js(`/Escritorio/.test(document.querySelector('.paso').innerText) && /en el Escritorio de mi ordenador/.test(${$('#texto-instrucciones')}.textContent)`), 'el paso 1 y el mensaje dicen que el .json va al Escritorio');
    ok(await js(`document.querySelector('#principal .contenido').lastElementChild.contains(${$('#importar-archivo')}) && !/Mensaje completo para la IA/.test(${$('#principal')}.innerText)`), 'la guía acaba en el paso 5, con el botón de importar');
    await pulsa('#copiar-instrucciones');
    await espera(`document.getElementById('avisos').textContent.includes('Mensaje copiado')`);
    await cerrarAvisos();
    await pulsa('#marca');
    await pulsa('#nuevo-temario');
    await espera($('#copiar-instrucciones'), 'pantalla de nuevo temario');
    ok(await js(`document.querySelectorAll('.paso').length===5 && /testtemarios-preguntas/.test(${$('#texto-instrucciones')}.textContent) && /tests de 50 como máximo/.test(${$('#texto-instrucciones')}.textContent)`), '«Nuevo temario» lleva a la misma guía, con sus 5 pasos y el mensaje para la IA');
    ok(await js(`!/claude/i.test(document.body.innerText)`), 'la guía habla de «IA», sin nombrar ninguna en concreto');
    await pulsa('#copiar-instrucciones');
    await espera(`document.getElementById('avisos').textContent.includes('Mensaje copiado')`);
    await cerrarAvisos();
    await captura('03-nuevo-temario');

    elegir(process.env.TESTTEMARIOS_PREGUNTAS);
    await pulsa('#importar-archivo');
    await espera(`App.detalle && App.detalle.totalPreguntas===9 && ${$('#simulacro')}`, 'importación del archivo de la IA');
    ok((await js(`document.querySelectorAll('.bloque-tema:not(.general)').length`)) === 3, 'importa los 3 temas con sus 9 preguntas y monta los tests');
    ok(
      await js(`![...document.querySelectorAll('#principal button')].some((b)=>/Añadir PDF|Exportar|Crear preguntas|Más preguntas/.test(b.textContent))`),
      'el temario no tiene botones de crear preguntas ni de exportar'
    );
    await cerrarAvisos();
    await captura('04-temario');

    elegir(zipExportado);
    await pulsa('#exportar-temario');
    ok((await js(`document.querySelectorAll('.modal-botones button').length`)) === 2, 'exportar deja escoger el temario');
    await captura('04d-exportar');
    await pulsa('.modal-botones .primario');
    await espera(`document.getElementById('avisos').textContent.includes('Exportado con 9 preguntas')`, 'exportación');
    ok(fs.readFileSync(zipExportado).subarray(0, 2).toString() === 'PK', 'exporta el temario con sus preguntas a un .zip');
    await cerrarAvisos();

    // Test de un tema en modo práctica: una mal y dos bien.
    ok(await js(`/Test 1/.test(${$('.hacer-test')}.textContent) && /3 preguntas/.test(${$('.hacer-test')}.textContent)`), 'cada tema enseña sus tests numerados');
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
    ok((await js(`document.querySelector('.bloque-tema').querySelectorAll('tbody tr').length`)) === 2, 'el tema 1 guarda su test y el repaso de sus falladas');
    ok((await js(`document.querySelectorAll('.bloque-tema.general tbody tr').length`)) === 1, 'el examen general tiene su propio historial');
    ok(await js(`[...document.querySelectorAll('.bloque-tema')].at(-1).classList.contains('general')`), 'el examen general es el último tema');
    ok(await js(`/última nota/.test(${$('.hacer-test')}.textContent)`), 'el botón del test recuerda la última nota');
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
    await js(`document.querySelectorAll('.historial').forEach((d)=>(d.open=true))`);
    await js(`${$('#principal')}.scrollTop = 99999`);
    await captura('09b-historial-abajo');

    await pulsa('#btn-ajustes');
    await pulsa('[data-muestra="rojo"]');
    await pulsa('[data-letra-boton="muygrande"]');
    await pulsa('#cerrar-ajustes');
    await cerrarAvisos();
    await captura('10-rojo-letra-grande');
    // Con la letra muy grande y la ventana al mínimo, el botón sigue cabiendo en la barra.
    ventana.setSize(920, 640);
    await dormir(300);
    ok(await js(`${$('#btn-guia')}.offsetHeight < 80 && ${$('#btn-ajustes')}.getBoundingClientRect().right <= window.innerWidth`), 'la barra de arriba cabe en la ventana más pequeña');
    await captura('10b-barra-pequena');
    ok(await js(`(() => { const p=${$('#principal')}; return p.scrollWidth <= p.clientWidth; })()`), 'con la letra muy grande nada se sale por la derecha');
    ventana.setSize(1366, 900);
    await dormir(300);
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
    ok(await js(`App.estado.temarios[0].preguntas===9 && App.estado.temarios[0].tests===4`), 'conserva las 9 preguntas y los 4 tests');
    await pulsa('.ficha');
    await pulsa('.tabla tbody tr .boton');
    await espera($('#nota'), 'repasar un test antiguo');
    ok(true, 'se puede repasar un test antiguo');
    await pulsa('#marca');
    await pulsa('.ficha');
    await pulsa('#borrar-temario');
    ok(await js(`/Seguro que quieres borrar/.test(${$('.modal')}.textContent) && document.activeElement.textContent==='Cancelar'`), 'antes de borrar pregunta, con «Cancelar» preseleccionado');
    await captura('11b-confirmar-borrado');
    await pulsa('.modal-botones button');
    ok(await js(`!${$('.modal')} && App.estado.temarios.length===1`), 'cancelar no borra nada');
    await pulsa('#borrar-temario');
    await pulsa('.modal-botones .peligro');
    await espera($('.portada'), 'temario borrado');
    ok(await js(`App.estado.temarios.length===0`), 'borrar el temario lo quita todo');

    await importar();
    await espera(`App.detalle && App.estado.temarios.length===1 && ${$('#simulacro')}`, 'importación');
    ok(await js(`App.detalle.totalPreguntas===9 && !${$('#simulacro')}.disabled`), 'importar el .zip lo recupera con las 9 preguntas, listo para hacer tests');
    await captura('12-importado');

    // Importar lo que ya se tiene: avisa y no lo duplica (ni el .zip ni el archivo de la IA).
    for (const [ruta, que, texto] of [[zipExportado, 'el .zip', 'ya existe'], [process.env.TESTTEMARIOS_PREGUNTAS, 'el archivo de la IA', 'todas las preguntas']]) {
      await cerrarAvisos();
      elegir(ruta);
      await importar();
      await espera($('.modal'), 'aviso de duplicado');
      ok(await js(`/ya existe/i.test(${$('.modal')}.textContent) && ${$('.modal')}.textContent.includes(${JSON.stringify(texto)})`), `avisa de que ya lo tienes (${que})`);
      await pulsa('.modal-botones .primario');
      ok(await js(`App.estado.temarios.length===1 && App.estado.temarios[0].preguntas===9`), `no lo duplica (${que})`);
    }

    // Un segundo archivo amplía el temario, preguntando antes.
    elegir(process.env.TESTTEMARIOS_PREGUNTAS2);
    await importar();
    await espera($('.modal'), 'pregunta para ampliar');
    ok(await js(`/112 preguntas nuevas y 1 tema nuevo/.test(${$('.modal')}.textContent)`), 'dice cuántas preguntas y temas nuevos trae');
    await captura('13-ampliar');
    await pulsa('.modal-botones .primario');
    await espera(`App.detalle && App.detalle.totalPreguntas===121 && !${$('.modal')}`, 'ampliación');
    ok(await js(`App.detalle.temas.length===4 && App.detalle.temas.every((t)=>t.tests.every((n)=>n<=50)) && App.detalle.temas[0].tests.join()==='50,8'`), 'con 58 preguntas en un tema salen un test de 50 y otro con las 8 restantes');
    await cerrarAvisos();
    await captura('14-ampliado');
    await pulsa('#simulacro');
    ok(await js(`/100 preguntas/.test(${$('.modal')}.textContent)`), 'el examen general anuncia 100 preguntas');
    await pulsa('.modal-botones .primario');
    await espera($('.opcion'));
    ok((await js(`document.querySelectorAll('.num').length`)) === 100, 'el examen general lleva 100 preguntas como máximo');
    await captura('15-examen-100');
    await pulsa('.cabecera-test .boton');
    await pulsa('.modal-botones .peligro');
    await espera($('#simulacro'));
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
