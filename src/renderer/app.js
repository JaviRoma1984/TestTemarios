'use strict';
/* Estado de la ventana y cambio de pantallas. */

const App = {
  estado: null,
  vista: { nombre: 'inicio', params: {} },
  vistas: {},
  gen: null, // último aviso de la generación de preguntas
  testActivo: null,
  turno: 0, // evita que una pantalla lenta pise a otra posterior

  async refrescar() {
    App.estado = await api.pedir('estado');
    App.gen = App.estado.generacion;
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
    if (App.testActivo) return; // un test en pantalla no se repinta por avisos de fondo
    const turno = ++App.turno;
    App.pintarLateral();
    App.pintarChip();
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
      h('button', { class: 'boton primario ancho', id: 'nuevo-temario', onclick: () => App.ir('importar') }, '＋ Nuevo temario'),
      h('button', { class: 'boton ancho', id: 'importar-temario', title: 'Añadir un temario exportado, con sus preguntas', onclick: () => App.restaurar() }, '⬆ Importar temario'),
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

  /** Importa un «.testtemario» (el de la ruta, o el que se elija). */
  async restaurar(ruta = null) {
    if (!(await App.puedeSalir())) return;
    await UI.intentar(async () => {
      const r = await api.pedir('temario:importar', ruta);
      if (!r) return;
      App.estado = await api.pedir('estado');
      await App.ir('temario', { temarioId: r.id });
      UI.aviso(`Importado «${r.nombre}»: ${UI.cuantos(r.temas, 'tema', 'temas')} y ${UI.cuantos(r.preguntas, 'pregunta', 'preguntas')}.`, 'bien');
    });
  },

  async exportar(temarioId) {
    await UI.intentar(async () => {
      const r = await api.pedir('temario:exportar', temarioId);
      if (r) UI.aviso(`Exportado con ${UI.cuantos(r.preguntas, 'pregunta', 'preguntas')} en ${r.ruta}`, 'bien');
    });
  },

  pintarChip() {
    const chip = document.getElementById('chip-gen');
    const g = App.gen;
    const activo = g && (g.estado === 'generando' || g.estado === 'esperando');
    chip.hidden = !activo;
    if (!activo) return;
    chip.textContent = `⏳ Creando preguntas ${g.hechos + 1} de ${g.total}`;
    chip.onclick = () => App.ir('temario', { temarioId: g.temarioId });
  },

  async avanceGeneracion(d) {
    App.gen = d;
    App.pintarChip();
    if (d.estado === 'generando' || d.estado === 'esperando') {
      const panel = document.getElementById('panel-gen');
      // El panel se repinta solo; la pantalla entera solo cuando cambia de parte (hay preguntas nuevas).
      if (panel && panel.dataset.temario === d.temarioId) {
        if (d.estado === 'generando') await App.refrescarDatos();
        else panel.replaceWith(App.panelGeneracion(d.temarioId));
      }
      return;
    }
    App.gen = null;
    App.pintarChip();
    if (d.estado === 'terminado') UI.aviso(`Listo: ${UI.cuantos(d.creadas, 'pregunta creada y guardada', 'preguntas creadas y guardadas')}.`, 'bien');
    else if (d.estado === 'sin-cupo') UI.aviso(d.mensaje, 'error');
    else if (d.estado === 'error') UI.aviso(`La generación se ha parado: ${d.mensaje}`, 'error');
    else UI.aviso('Generación detenida. Lo ya creado está guardado.');
    await App.refrescarDatos();
  },

  async refrescarDatos() {
    App.estado = await api.pedir('estado');
    if (App.testActivo) return;
    await App.pintar();
  },
};
