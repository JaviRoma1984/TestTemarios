'use strict';
/* Piezas comunes de la ventana. El texto de los archivos importados se pinta siempre como texto, nunca como HTML. */

/** Crea un elemento: h('button', {class:'boton', onclick: fn}, 'Texto', otroElemento) */
function h(etiqueta, props, ...hijos) {
  const el = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const hijo of hijos.flat(Infinity)) {
    if (hijo === null || hijo === undefined || hijo === false) continue;
    el.append(hijo instanceof Node ? hijo : String(hijo));
  }
  return el;
}

/** Como el.append, pero admite listas y se salta lo vacío (append normal escribiría «false» o «[object…]»). */
function pon(el, ...hijos) {
  el.append(...hijos.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false && x !== ''));
}

const UI = {
  aviso(mensaje, tipo = '') {
    const el = h('div', { class: `aviso ${tipo}` }, mensaje);
    document.getElementById('avisos').append(el);
    setTimeout(() => el.remove(), tipo === 'error' ? 9000 : 4500);
  },

  /** Ejecuta una acción y muestra el error si falla. */
  async intentar(fn) {
    try {
      return await fn();
    } catch (e) {
      UI.aviso(e.message || String(e), 'error');
      return undefined;
    }
  },

  /**
   * Ventana emergente. Devuelve el valor del botón pulsado (o null si se cierra).
   * @param {{titulo:string, contenido?:any, botones:{texto:string, valor:any, clase?:string}[]}} o
   */
  modal({ titulo, contenido, botones }) {
    return new Promise((resolve) => {
      const cerrar = (valor) => {
        fondo.remove();
        document.removeEventListener('keydown', tecla, true);
        resolve(valor);
      };
      const tecla = (e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          cerrar(null);
        }
      };
      const fondo = h(
        'div',
        { class: 'fondo', onmousedown: (e) => e.target === fondo && cerrar(null) },
        h(
          'div',
          { class: 'modal', role: 'dialog', 'aria-label': titulo },
          h('h2', null, titulo),
          contenido,
          h('div', { class: 'modal-botones' }, botones.map((b) => h('button', { class: `boton ${b.clase || ''}`, onclick: () => cerrar(b.valor) }, b.texto)))
        )
      );
      document.getElementById('capas').append(fondo);
      document.addEventListener('keydown', tecla, true);
      // Al borrar queda preseleccionado «Cancelar»: un Intro sin querer no se lleva nada por delante.
      const primero = fondo.querySelector('.modal-botones .primario') || fondo.querySelector('.modal-botones button');
      if (primero) primero.focus();
    });
  },

  async confirmar(titulo, texto, { si = 'Aceptar', peligro = false } = {}) {
    return !!(await UI.modal({
      titulo,
      contenido: h('p', null, texto),
      botones: [{ texto: 'Cancelar', valor: false }, { texto: si, valor: true, clase: peligro ? 'peligro' : 'primario' }],
    }));
  },

  fecha(iso) {
    const d = new Date(iso);
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  },

  duracion(seg) {
    const s = Math.max(0, Math.round(seg));
    const h_ = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const p = (n) => String(n).padStart(2, '0');
    return h_ ? `${h_}:${p(m)}:${p(s % 60)}` : `${p(m)}:${p(s % 60)}`;
  },

  nota: (n) => Number(n).toLocaleString('es-ES', { maximumFractionDigits: 2 }),

  cuantos: (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`,

  progreso(valor, total, clase = '') {
    const relleno = h('div');
    relleno.style.width = `${total ? Math.round((valor / total) * 100) : 0}%`;
    return h('div', { class: `progreso ${clase}` }, relleno);
  },
};
