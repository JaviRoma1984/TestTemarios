'use strict';
/*
 * Crea las preguntas de un temario, trozo a trozo. Cada trozo se guarda al terminar,
 * así que si se corta (cupo, internet, cierre) se continúa donde estaba sin volver a pagar peticiones.
 */
const P = require('../shared/preguntas');

/** Trozos pendientes de un tema (se calculan una vez y quedan anotados en el temario). */
function prepararTrozos(tema, paginas) {
  const trozos = P.trocear(paginas);
  if (!Array.isArray(tema.hechos) || tema.hechos.length !== trozos.length) tema.hechos = trozos.map(() => false);
  return trozos;
}

/** Peticiones que faltan para completar los temas indicados. */
function peticionesPendientes(temario, texto) {
  let n = 0;
  for (const tema of temario.temas) n += prepararTrozos(tema, texto[tema.id] || []).filter((_, i) => !tema.hechos[i]).length;
  return n;
}

class Generador {
  constructor({ store, cliente, emitir }) {
    Object.assign(this, { store, cliente, emitir });
    this.activo = null; // {temarioId, control}
  }

  estado() {
    return this.activo ? this.activo.ultimo : null;
  }

  detener() {
    if (this.activo) this.activo.control.abort();
  }

  _emitir(datos) {
    if (this.activo) this.activo.ultimo = { temarioId: this.activo.temarioId, ...this.activo.base, ...datos };
    this.emitir({ ...(this.activo ? this.activo.ultimo : datos) });
  }

  /**
   * @param {string} temarioId
   * @param {{temaIds?: string[], mas?: boolean}} opciones «mas» = preguntas nuevas de temas ya terminados
   */
  async generar(temarioId, { temaIds = null, mas = false } = {}) {
    if (this.activo) throw new Error('Ya se están generando preguntas. Espera o detén la generación.');
    const control = new AbortController();
    this.activo = { temarioId, control, base: {}, ultimo: null };
    let creadas = 0;
    let descartadas = 0;
    try {
      const temario = this.store.temario(temarioId);
      const texto = this.store.texto(temarioId);
      const tareas = [];
      for (const tema of temario.temas) {
        if (temaIds && !temaIds.includes(tema.id)) continue;
        const trozos = prepararTrozos(tema, texto[tema.id] || []);
        if (mas) tema.hechos = trozos.map(() => false);
        trozos.forEach((trozo, i) => {
          if (!tema.hechos[i]) tareas.push({ temaId: tema.id, i, trozo });
        });
      }
      this.store.guardarTemario(temario);
      const densidad = this.store.ajustes().densidad;

      let hechos = 0;
      for (const tarea of tareas) {
        const tema = temario.temas.find((t) => t.id === tarea.temaId);
        this.activo.base = { hechos, total: tareas.length, tema: tema.titulo };
        this._emitir({ estado: 'generando', creadas });

        const existentes = this.store.preguntas(temarioId).filter((q) => q.temaId === tema.id).map((q) => q.enunciado);
        const resultado = await this._trozo({ tema, trozo: tarea.trozo, existentes, densidad, signal: control.signal });
        if (!this.store.existe(temarioId)) return { estado: 'cancelado', creadas };

        const ahora = new Date().toISOString();
        const banco = this.store.preguntas(temarioId);
        for (const q of resultado.validas) {
          banco.push({ id: this.store.nuevoId(), temaId: tema.id, ...q, modelo: resultado.modelo, creada: ahora });
        }
        this.store.guardarPreguntas(temarioId, banco);
        creadas += resultado.validas.length;
        descartadas += resultado.descartadas;

        // Se vuelve a leer: el usuario puede haber cambiado el nombre mientras tanto.
        const actual = this.store.temario(temarioId);
        const temaActual = actual.temas.find((t) => t.id === tema.id);
        if (temaActual) {
          temaActual.hechos = temaActual.hechos || [];
          temaActual.hechos[tarea.i] = true;
          tema.hechos[tarea.i] = true;
          this.store.guardarTemario(actual);
        }
        hechos++;
      }
      this.activo.base = { hechos, total: tareas.length };
      const fin = { estado: 'terminado', creadas, descartadas };
      this._emitir(fin);
      return fin;
    } catch (e) {
      const estado = e.tipo === 'cancelado' ? 'cancelado' : e.tipo === 'cupo-dia' ? 'sin-cupo' : 'error';
      const fin = { estado, creadas, mensaje: e.message, tipo: e.tipo || '' };
      this._emitir(fin);
      return fin;
    } finally {
      this.activo = null;
    }
  }

  /** Un trozo: pide las preguntas, las revisa y, si Google corta por citar, repite sin cita literal. */
  async _trozo({ tema, trozo, existentes, densidad, signal }) {
    let n = P.cuantasPreguntas(trozo, densidad);
    let sinCita = false;
    let ultimoError = null;
    for (let intento = 0; intento < 3; intento++) {
      const prompt = P.construirPrompt({ titulo: tema.titulo, trozo, n, existentes, sinCita });
      try {
        const r = await this.cliente.generar({
          partes: [{ text: prompt }],
          esquema: P.ESQUEMA,
          signal,
          alEsperar: (ms, modelo) => this._emitir({ estado: 'esperando', segundos: Math.round(ms / 1000), modelo }),
        });
        const { validas, descartadas } = P.validar(r.datos.preguntas, { trozo, existentes, sinCita });
        if (!validas.length && intento === 0) { // una segunda oportunidad antes de dar el trozo por hecho
          ultimoError = new Error('Ninguna pregunta de la respuesta ha pasado la revisión.');
          continue;
        }
        return { validas, descartadas: descartadas.length, modelo: r.modelo };
      } catch (e) {
        if (e.tipo !== 'respuesta') throw e;
        ultimoError = e;
        if (/RECITATION/.test(e.motivoFin || '')) sinCita = true;
        else n = Math.max(3, Math.ceil(n / 2));
      }
    }
    throw ultimoError;
  }
}

module.exports = { Generador, prepararTrozos, peticionesPendientes };
