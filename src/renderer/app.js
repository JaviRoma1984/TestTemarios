'use strict';
/* Estado de la ventana y cambio de pantallas. */

const App = {
  estado: null,
  vista: { nombre: 'inicio', params: {} },
  vistas: {},
  abiertos: new Set(), // historiales desplegados
  testActivo: null,
  turno: 0, // evita que una pantalla lenta pise a otra posterior

  async refrescar() {
    App.estado = await api.pedir('estado');
    App.aplicarEstilo();
    await App.pintar();
  },

  aplicarEstilo() {
    const { color, letra } = App.estado.ajustes;
    document.documentElement.dataset.color = color;
    document.documentElement.dataset.letra = letra;
  },

  /** Si hay un test a medias, pide permiso antes de salir de él. */
  async puedeSalir() {
    if (!App.testActivo) return true;
    const si = await UI.confirmar('¿Salir del test?', 'Si sales ahora, este test no quedará guardado en el historial.', { si: 'Salir del test', peligro: true });
    if (si) App.testActivo.cerrar();
    return si;
  },

  async ir(nombre, params = {}) {
    if (!(await App.puedeSalir())) return;
    App.vista = { nombre, params };
    document.getElementById('principal').scrollTop = 0;
    await App.pintar();
  },

  async pintar() {
    if (App.testActivo) return; // un test en pantalla no se repinta por detrás
    const turno = ++App.turno;
    App.pintarLateral();
    document.body.classList.toggle('modo-test', App.vista.nombre === 'test');
    const principal = document.getElementById('principal');
    const caja = h('div', { class: 'contenido' });
    try {
      await App.vistas[App.vista.nombre](caja, App.vista.params);
    } catch (e) {
      UI.aviso(e.message, 'error');
      if (App.vista.nombre !== 'inicio') {
        App.vista = { nombre: 'inicio', params: {} };
        return App.pintar();
      }
    }
    if (turno !== App.turno) return;
    const arriba = principal.scrollTop;
    principal.replaceChildren(caja);
    principal.scrollTop = arriba;
  },

  pintarLateral() {
    const actual = App.vista.params.temarioId;
    const lateral = document.getElementById('lateral');
    lateral.replaceChildren();
    pon(
      lateral,
      h('button', { class: 'boton primario ancho', id: 'nuevo-temario', onclick: () => App.ir('nuevo') }, '＋ Nuevo temario'),
      h('button', { class: 'boton ancho', id: 'importar-temario', title: 'Añadir las preguntas de Claude o un temario exportado', onclick: () => App.restaurar() }, '⬆ Importar temario'),
      h('button', { class: 'boton ancho', id: 'exportar-temario', disabled: !App.estado.temarios.length, title: 'Guardar en un archivo un temario con sus preguntas', onclick: () => App.exportarElegido() }, '⬇ Exportar temario'),
      h('h3', null, 'Mis temarios'),
      App.estado.temarios.length
        ? App.estado.temarios.map((t) =>
            h(
              'button',
              { class: `lateral-temario ${actual === t.id ? 'activo' : ''}`, onclick: () => App.ir('temario', { temarioId: t.id }) },
              h('strong', null, t.nombre),
              h('span', null, `${UI.cuantos(t.temas, 'tema', 'temas')} · ${UI.cuantos(t.preguntas, 'pregunta', 'preguntas')}`)
            )
          )
        : h('p', { class: 'suave' }, 'Aún no hay ninguno.')
    );
  },

  /** Importa las preguntas de Claude (.json) o un temario exportado (.zip): el de la ruta, o el que se elija. */
  async restaurar(ruta = null) {
    if (!(await App.puedeSalir())) return;
    await UI.intentar(async () => {
      let r = await api.pedir('temario:importar', ruta);
      if (!r) return;
      if (r.yaExiste && r.nuevas) {
        const temas = r.temasNuevos ? ` y ${UI.cuantos(r.temasNuevos, 'tema nuevo', 'temas nuevos')}` : '';
        const texto = `Ya tienes «${r.yaExiste}». El archivo trae ${UI.cuantos(r.nuevas, 'pregunta nueva', 'preguntas nuevas')}${temas}. ¿Las añado? Lo que ya tienes no se toca.`;
        if (!(await UI.confirmar('Ese temario ya existe', texto, { si: 'Sí, añadirlas' }))) return;
        r = await api.pedir('temario:importar', r.ruta, { anadir: true });
      } else if (r.yaExiste) {
        let texto = `Ya tienes un temario llamado «${r.yaExiste}». No se ha importado, para no duplicarlo. Si son temarios distintos, cambia antes el nombre del tuyo con ✎.`;
        if (r.mismoContenido) texto = `Ya tienes este temario guardado como «${r.yaExiste}». No se ha importado, para no duplicarlo. Si prefieres el del archivo, borra antes el tuyo.`;
        else if (r.nuevas === 0) texto = `Ya tienes «${r.yaExiste}» con todas las preguntas de ese archivo. No se ha añadido nada, para no duplicarlas.`;
        await UI.modal({ titulo: 'Ese temario ya existe', contenido: h('p', null, texto), botones: [{ texto: 'Entendido', valor: true, clase: 'primario' }] });
        return;
      }
      App.estado = await api.pedir('estado');
      await App.ir('temario', { temarioId: r.id });
      const preguntas = r.anadidas ? UI.cuantos(r.preguntas, 'pregunta añadida', 'preguntas añadidas') : UI.cuantos(r.preguntas, 'pregunta', 'preguntas');
      const fuera = r.descartadas ? ` Se han dejado fuera ${UI.cuantos(r.descartadas, 'pregunta mal hecha', 'preguntas mal hechas')}.` : '';
      UI.aviso(`Importado «${r.nombre}»: ${UI.cuantos(r.temas, 'tema', 'temas')} y ${preguntas}.${fuera}`, 'bien');
    });
  },

  /** Desde la barra: se elige el temario y después dónde guardar el .zip. */
  async exportarElegido() {
    const { temarios } = App.estado;
    const abierto = temarios.find((t) => t.id === App.vista.params.temarioId) || temarios[0];
    const contenido = selector(
      'exportar',
      temarios.map((t) => [
        t.id,
        t.nombre,
        `${UI.cuantos(t.temas, 'tema', 'temas')} · ${t.preguntas ? UI.cuantos(t.preguntas, 'pregunta con sus respuestas', 'preguntas con sus respuestas') : 'sin preguntas todavía'}`,
      ]),
      abierto.id
    );
    const si = await UI.modal({
      titulo: '¿Qué temario exporto?',
      contenido,
      botones: [{ texto: 'Cancelar', valor: false }, { texto: 'Elegir dónde guardarlo…', valor: true, clase: 'primario' }],
    });
    if (si) await App.exportar(contenido.querySelector('input:checked').value);
  },

  async exportar(temarioId) {
    await UI.intentar(async () => {
      const r = await api.pedir('temario:exportar', temarioId);
      if (r) UI.aviso(`Exportado con ${UI.cuantos(r.preguntas, 'pregunta', 'preguntas')} en ${r.ruta}`, 'bien');
    });
  },

  async refrescarDatos() {
    App.estado = await api.pedir('estado');
    if (App.testActivo) return;
    await App.pintar();
  },
};
