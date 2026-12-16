'use strict';
/*
 * Todo lo que la ventana puede pedir. No depende de Electron (se prueba con Node):
 * main.js solo conecta estas funciones con la interfaz.
 */
const E = require('../shared/examen');
const intercambio = require('./intercambio');
const preguntasDeClaude = require('./importar-preguntas');
const { instrucciones } = require('../shared/instrucciones');

const COLORES = ['claro', 'oscuro', 'rosa', 'manzana', 'naranja', 'morado', 'rojo', 'lima'];
const LETRAS = ['normal', 'grande', 'muygrande'];

// Topes pedidos: un test de tema tiene como máximo 50 preguntas y el examen general, 100.
const MAX_TEMA = 50;
const MAX_GENERAL = 100;

const acotar = (v, min, max, defecto) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : defecto);

/**
 * @param {object} o
 * @param {import('./store').Store} o.store
 */
function crearApp({ store, version = '' }) {
  store.quitarAjustesViejos();

  // Los ajustes guardados por versiones anteriores pueden pasar de los topes.
  const ajustesActuales = () => {
    const a = store.ajustes();
    return { ...a, testTema: Math.min(a.testTema, MAX_TEMA), simulacroPreguntas: Math.min(a.simulacroPreguntas, MAX_GENERAL) };
  };

  const resumenIntento = (i) => ({
    id: i.id, tipo: i.tipo, titulo: i.titulo, temaId: i.temaId, parte: i.parte || null, modo: i.modo, fecha: i.fecha,
    duracionSeg: i.duracionSeg, limiteSeg: i.limiteSeg || 0, resultado: i.resultado,
  });

  const app = {
    estado() {
      return {
        version,
        ajustes: ajustesActuales(),
        temarios: store.listar().map((t) => {
          const historial = store.historial(t.id);
          const ultimo = historial[historial.length - 1];
          return {
            id: t.id,
            nombre: t.nombre,
            temas: t.temas.length,
            preguntas: store.preguntas(t.id).length,
            tests: historial.length,
            ultimaNota: ultimo ? ultimo.resultado.nota : null,
          };
        }),
      };
    },

    guardarAjustes(c = {}) {
      const nuevos = {};
      if (COLORES.includes(c.color)) nuevos.color = c.color;
      if (LETRAS.includes(c.letra)) nuevos.letra = c.letra;
      if (c.testTema !== undefined) nuevos.testTema = Math.round(acotar(c.testTema, 5, MAX_TEMA, 50));
      if (c.resta !== undefined) nuevos.resta = acotar(c.resta, 0, 1, 1 / 3);
      if (c.aprobado !== undefined) nuevos.aprobado = acotar(c.aprobado, 1, 10, 5);
      if (c.simulacroPreguntas !== undefined) nuevos.simulacroPreguntas = Math.round(acotar(c.simulacroPreguntas, 5, MAX_GENERAL, 100));
      if (c.simulacroMinutos !== undefined) nuevos.simulacroMinutos = Math.round(acotar(c.simulacroMinutos, 0, 600, 90));
      store.guardarAjustes(nuevos);
      return ajustesActuales();
    },

    /** El texto que se le pega a Claude; con un temario, para ampliarlo con preguntas nuevas. */
    instrucciones(id = null) {
      let temario = null;
      if (id) {
        const t = store.temario(id);
        const banco = store.preguntas(id);
        temario = {
          nombre: t.nombre,
          temas: t.temas.map((x) => ({ numero: x.numero, titulo: x.titulo, preguntas: banco.filter((q) => q.temaId === x.id).length })),
        };
      }
      return instrucciones({ porTest: ajustesActuales().testTema, temario });
    },

    temario(id) {
      const t = store.temario(id);
      const banco = store.preguntas(id);
      const historial = store.historial(id);
      const stats = E.estadisticasPorTema(historial);
      const { testTema } = ajustesActuales();
      return {
        id: t.id,
        nombre: t.nombre,
        totalPreguntas: banco.length,
        falladas: E.falladas(banco, historial).length,
        temas: t.temas.map((tema) => {
          const propias = banco.filter((q) => q.temaId === tema.id);
          return {
            id: tema.id,
            numero: tema.numero,
            titulo: tema.titulo,
            preguntas: propias.length,
            tests: E.testsDeTema(propias, testTema).map((x) => x.length),
            stats: stats[tema.id] || { aciertos: 0, total: 0 },
          };
        }),
        historial: historial.map(resumenIntento).reverse(),
      };
    },

    renombrarTemario(id, nombre) {
      const t = store.temario(id);
      const limpio = String(nombre || '').trim().slice(0, 120);
      if (limpio) t.nombre = limpio;
      store.guardarTemario(t);
    },

    renombrarTema(id, temaId, titulo) {
      const t = store.temario(id);
      const tema = t.temas.find((x) => x.id === temaId);
      const limpio = String(titulo || '').trim().slice(0, 200);
      if (tema && limpio) tema.titulo = limpio;
      store.guardarTemario(t);
    },

    borrarTemario(id) {
      store.borrarTemario(id);
    },

    exportarTemario: (id, ruta) => intercambio.exportar(store, id, ruta),

    /** Un .zip exportado por el programa o el archivo de preguntas de Claude. */
    importarTemario: (ruta, opciones) =>
      /\.zip$/i.test(ruta) ? intercambio.importar(store, ruta) : preguntasDeClaude.importar(store, ruta, opciones),

    crearTest(id, { tipo, temaId = null, n = 0, parte = 0, intentoId = null, soloFalladas = false } = {}) {
      const ajustes = ajustesActuales();
      const t = store.temario(id);
      const banco = store.preguntas(id);
      const historial = store.historial(id);
      const titulos = new Map(t.temas.map((x) => [x.id, `Tema ${x.numero}. ${x.titulo}`]));
      let items;
      let titulo;
      if (tipo === 'repetir') {
        const anterior = historial.find((i) => i.id === intentoId);
        if (!anterior) throw new Error('Ese test ya no está en el historial.');
        // Repetir un examen general sortea preguntas nuevas: cada vez es distinto.
        if (anterior.tipo === 'simulacro' && !soloFalladas) return app.crearTest(id, { tipo: 'simulacro' });
        const base = soloFalladas ? anterior.items.filter((i) => i.respuesta !== i.correcta) : anterior.items;
        if (!base.length) throw new Error('En ese test no hubo fallos.');
        return {
          tipo: soloFalladas ? 'fallos' : anterior.tipo,
          temaId: anterior.temaId, // las falladas de un tema siguen en el historial de ese tema
          titulo: soloFalladas ? `Falladas de: ${anterior.titulo.replace(/^Falladas de: /, '')}` : anterior.titulo,
          parte: soloFalladas ? null : anterior.parte || null,
          items: E.repetirItems(base),
          repetido: true,
        };
      }
      if (tipo === 'tema') {
        const propias = banco.filter((q) => q.temaId === temaId);
        titulo = titulos.get(temaId) || 'Test de tema';
        if (parte) {
          items = E.barajar(E.testsDeTema(propias, ajustes.testTema)[parte - 1] || []);
          titulo = `${titulo} · Test ${parte}`;
        } else items = E.elegirDeTema(propias, historial, Math.min(n || ajustes.testTema, MAX_TEMA));
      } else if (tipo === 'simulacro') {
        items = E.elegirSimulacro(banco, Math.min(n || ajustes.simulacroPreguntas, MAX_GENERAL));
        titulo = 'Examen general';
      } else if (tipo === 'fallos') {
        items = E.barajar(E.falladas(banco, historial)).slice(0, Math.min(n || ajustes.testTema, MAX_TEMA));
        titulo = 'Repaso de mis fallos';
      } else {
        throw new Error('Tipo de test desconocido.');
      }
      if (!items.length) throw new Error('No hay preguntas para este test todavía.');
      return { tipo, temaId, titulo, parte: parte || null, items: E.montarItems(items, titulos) };
    },

    terminarTest(id, datos) {
      const ajustes = store.ajustes();
      const items = (datos.items || []).map((i) => ({ ...i, respuesta: Number.isInteger(i.respuesta) ? i.respuesta : null }));
      if (!items.length) throw new Error('El test está vacío.');
      const intento = {
        id: store.nuevoId(),
        tipo: datos.tipo,
        temaId: datos.temaId || null,
        parte: Number.isInteger(datos.parte) ? datos.parte : null,
        titulo: String(datos.titulo || 'Test'),
        modo: datos.modo === 'practica' ? 'practica' : 'examen',
        fecha: new Date().toISOString(),
        duracionSeg: Math.round(acotar(datos.duracionSeg, 0, 86400, 0)),
        limiteSeg: Math.round(acotar(datos.limiteSeg, 0, 86400, 0)),
        resta: ajustes.resta,
        aprobado: ajustes.aprobado,
        items,
        resultado: E.corregir(items, { resta: ajustes.resta, aprobado: ajustes.aprobado }),
      };
      const historial = store.historial(id);
      store.temario(id); // falla si el temario se borró mientras tanto
      historial.push(intento);
      store.guardarHistorial(id, historial);
      return intento;
    },

    intento(id, intentoId) {
      const i = store.historial(id).find((x) => x.id === intentoId);
      if (!i) throw new Error('Ese test ya no está en el historial.');
      return i;
    },

    borrarIntento(id, intentoId) {
      store.guardarHistorial(id, store.historial(id).filter((x) => x.id !== intentoId));
    },

    borrarPregunta(id, qid) {
      store.guardarPreguntas(id, store.preguntas(id).filter((q) => q.id !== qid));
    },
  };
  return app;
}

module.exports = { crearApp };
