'use strict';
/* Añadir PDF → revisar los temas → guardar. */

App.borrador = null;
App.lectura = null; // {texto, hechas, total, transcribiendo} mientras se trabaja

App.avanceImportacion = function (d) {
  if (!App.lectura) return;
  const verbo = d.fase === 'transcribir' ? 'Transcribiendo' : 'Leyendo';
  Object.assign(App.lectura, { texto: `${verbo} «${d.archivo}»: página ${d.hechas} de ${d.total}`, hechas: d.hechas, total: d.total });
  const panel = document.getElementById('lectura');
  if (panel) panel.replaceWith(App.panelLectura());
};

App.panelLectura = function () {
  const l = App.lectura;
  return h(
    'div',
    { class: 'tarjeta', id: 'lectura' },
    h('h2', null, l.texto),
    UI.progreso(l.hechas, l.total),
    l.transcribiendo && h('button', { class: 'boton', onclick: () => api.pedir('borrador:detener') }, 'Detener')
  );
};

/** Lee los PDF indicados (o pide elegirlos) y muestra la revisión. */
App.importar = async function (rutas, temarioId = null) {
  if (App.lectura) return;
  if (!(await App.puedeSalir())) return;
  await UI.intentar(async () => {
    const elegidas = rutas || (await api.pedir('pdf:elegir'));
    if (!elegidas.length) return;
    App.lectura = { texto: 'Leyendo el PDF…', hechas: 0, total: 1 };
    await App.ir('importar', { temarioId });
    try {
      App.borrador = await api.pedir('pdf:importar', elegidas, temarioId);
    } finally {
      App.lectura = null;
    }
  });
  if (App.vista.nombre === 'importar') await App.pintar();
};

function soltarZona(temarioId) {
  return h(
    'div',
    { class: 'tarjeta zona', id: 'zona' },
    h('div', { class: 'portada-icono' }, '📄'),
    h('h2', null, 'Arrastra aquí tu temario en PDF'),
    h('p', { class: 'suave' }, 'Puedes añadir un PDF con todo el temario o varios (uno por tema).'),
    h('button', { class: 'boton primario grande', onclick: () => App.importar(null, temarioId) }, 'Elegir PDF…')
  );
}

async function transcribir() {
  App.lectura = { texto: 'Transcribiendo con Gemini…', hechas: 0, total: App.borrador.escaneadas, transcribiendo: true };
  await App.pintar();
  await UI.intentar(async () => {
    App.borrador = await api.pedir('borrador:transcribir', App.borrador.id);
  });
  App.lectura = null;
  await App.pintar();
}

async function cambiar(temaId, cambios) {
  await UI.intentar(async () => {
    App.borrador = await api.pedir('borrador:cambiar', App.borrador.id, temaId, cambios);
  });
  await App.pintar();
}

async function dividir(tema) {
  const campo = h('input', { type: 'number', min: tema.desde + 1, max: tema.hasta, value: tema.desde + 1 });
  const si = await UI.modal({
    titulo: 'Dividir el tema',
    contenido: h('label', { class: 'campo' }, `El tema nuevo empieza en la página (entre ${tema.desde + 1} y ${tema.hasta}):`, campo),
    botones: [{ texto: 'Cancelar', valor: false }, { texto: 'Dividir', valor: true, clase: 'primario' }],
  });
  if (si) await cambiar(tema.id, { dividirEn: Number(campo.value) });
}

async function guardar(nombre) {
  await UI.intentar(async () => {
    const { id } = await api.pedir('temario:guardar', App.borrador.id, nombre);
    App.borrador = null;
    App.estado = await api.pedir('estado');
    await App.ir('temario', { temarioId: id });
    UI.aviso('Temario guardado.', 'bien');
    // Al guardar se crean las preguntas (una sola vez).
    if (App.estado.hayClave && !App.gen) await api.pedir('generar:iniciar', id, {});
  });
}

async function descartar() {
  await api.pedir('borrador:descartar', App.borrador.id);
  const temarioId = App.borrador.temarioId;
  App.borrador = null;
  App.ir(temarioId ? 'temario' : 'inicio', temarioId ? { temarioId } : {});
}

function revision(borrador) {
  const nombre = h('input', { type: 'text', class: 'nombre', id: 'nombre-temario', value: borrador.nombre, maxlength: 120, disabled: !!borrador.temarioId, oninput: (e) => (borrador.nombre = e.target.value) });
  const marcados = borrador.temas.filter((t) => t.incluir).length;
  return [
    h('h1', null, borrador.temarioId ? 'Añadir al temario' : 'Revisa el temario'),
    h('label', { class: 'campo' }, 'Nombre del temario', nombre),
    h('p', { class: 'suave' }, borrador.archivos.map((a) => `${a.nombre} (${UI.cuantos(a.paginas, 'página', 'páginas')})`).join(' · ')),
    borrador.escaneadas > 0 &&
      h(
        'div',
        { class: 'banda' },
        h(
          'div',
          null,
          h('strong', null, `${UI.cuantos(borrador.escaneadas, 'página no tiene texto', 'páginas no tienen texto')} (imagen escaneada o en blanco). `),
          `Gemini puede leerlas: gasta unas ${Math.ceil(borrador.escaneadas / 8)} peticiones del cupo gratuito.`
        ),
        App.estado.hayClave
          ? h('button', { class: 'boton primario', onclick: transcribir }, 'Transcribir')
          : h('button', { class: 'boton', onclick: () => App.abrirAjustes('clave') }, 'Poner la clave')
      ),
    h('h2', null, `Temas encontrados: ${borrador.temas.length}`),
    h('p', { class: 'suave' }, 'Cambia los títulos si hace falta. Desmarca lo que no quieras (índices, portadas…).'),
    borrador.temas.map((t, i) =>
      h(
        'div',
        { class: `tarjeta fila-tema ${t.incluir ? '' : 'apagado'}` },
        h('input', { type: 'checkbox', checked: t.incluir, 'aria-label': 'Incluir', onchange: (e) => cambiar(t.id, { incluir: e.target.checked }) }),
        h(
          'div',
          { class: 'crece' },
          h(
            'div',
            { class: 'linea' },
            h('span', { class: 'etiqueta' }, t.numero ? `Tema ${t.numero}` : 'Previo'),
            h('input', { type: 'text', class: 'titulo-tema', value: t.titulo, onchange: (e) => api.pedir('borrador:cambiar', borrador.id, t.id, { titulo: e.target.value }) })
          ),
          h('p', { class: 'suave' }, `Páginas ${t.desde}–${t.hasta} · ${Math.ceil(t.caracteres / 1000)} mil letras`),
          h('p', { class: 'muestra' }, t.muestra)
        ),
        h(
          'div',
          { class: 'columna' },
          i > 0 && borrador.temas[i - 1].archivo === t.archivo && h('button', { class: 'boton pequeno', onclick: () => cambiar(t.id, { unir: true }) }, '⬆ Unir con el anterior'),
          t.hasta > t.desde && h('button', { class: 'boton pequeno', onclick: () => dividir(t) }, '✂ Dividir')
        )
      )
    ),
    h(
      'div',
      { class: 'acciones pie' },
      h('button', { class: 'boton primario grande', id: 'guardar-temario', disabled: !marcados, onclick: () => guardar(nombre.value) }, '💾 Guardar temario'),
      h('button', { class: 'boton grande', onclick: descartar }, 'Descartar')
    ),
  ];
}

App.vistas.importar = async function (caja, { temarioId = null }) {
  if (App.lectura) caja.append(App.panelLectura());
  else if (App.borrador && (App.borrador.temarioId || null) === temarioId) pon(caja, revision(App.borrador));
  else caja.append(h('h1', null, temarioId ? 'Añadir un PDF' : 'Nuevo temario'), App.bandaClave() || '', soltarZona(temarioId));
};
