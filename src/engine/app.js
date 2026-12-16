'use strict';
/*
 * Todo lo que la ventana puede pedir. No depende de Electron (se prueba con Node):
 * main.js solo conecta estas funciones con la interfaz.
 */
const E = require('../shared/examen');
const imp = require('./importador');
const intercambio = require('./intercambio');
const { Generador, peticionesPendientes, prepararTrozos } = require('./generador');
const { ClienteGemini, BASE } = require('./gemini');
const { caracteres } = require('../shared/temas');

const COLORES = ['claro', 'oscuro', 'rosa', 'manzana', 'naranja', 'morado', 'rojo', 'lima'];
const LETRAS = ['normal', 'grande', 'muygrande'];
const DENSIDADES = ['pocas', 'normal', 'muchas'];

const acotar = (v, min, max, defecto) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : defecto);

/**
 * @param {object} o
 * @param {import('./store').Store} o.store
 * @param {{cifrar:(s:string)=>string, descifrar:(s:string)=>string}} o.caja cifrado de la clave
 * @param {(canal:string, datos:object)=>void} o.emitir avisos a la ventana
 */
function crearApp({ store, caja, emitir = () => {}, base = BASE, pausaMs, version = '' }) {
  const leerClave = () => {
    const c = store.ajustes().claveCifrada;
    if (!c) return '';
    try {
      return caja.descifrar(c);
    } catch (e) {
      return '';
    }
  };
  const cliente = new ClienteGemini({
    clave: leerClave,
    ajustes: () => store.ajustes(),
    guardarAjustes: (c) => store.guardarAjustes(c),
    base,
    ...(pausaMs === undefined ? {} : { pausaMs }),
  });
  const generador = new Generador({ store, cliente, emitir: (d) => emitir('generar:avance', d) });
  const borradores = new Map();
  let transcripcion = null;

  const borrador = (id) => {
    const b = borradores.get(id);
    if (!b) throw new Error('El borrador ya no existe. Vuelve a añadir el PDF.');
    return b;
  };

  const ajustesPublicos = () => {
    const { claveCifrada, agotados, ...resto } = store.ajustes();
    return resto;
  };

  const resumenIntento = (i) => ({
    id: i.id, tipo: i.tipo, titulo: i.titulo, temaId: i.temaId, modo: i.modo, fecha: i.fecha,
    duracionSeg: i.duracionSeg, resultado: i.resultado,
  });

  const app = {
    cliente,
    generador,

    estado() {
      return {
        version,
        ajustes: ajustesPublicos(),
        hayClave: !!leerClave(),
        generacion: generador.estado(),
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
      if (DENSIDADES.includes(c.densidad)) nuevos.densidad = c.densidad;
      if (typeof c.modelo === 'string' && /^(auto|gemini-[a-z0-9.-]+)$/.test(c.modelo)) nuevos.modelo = c.modelo;
      if (c.resta !== undefined) nuevos.resta = acotar(c.resta, 0, 1, 1 / 3);
      if (c.aprobado !== undefined) nuevos.aprobado = acotar(c.aprobado, 1, 10, 5);
      if (c.simulacroPreguntas !== undefined) nuevos.simulacroPreguntas = Math.round(acotar(c.simulacroPreguntas, 5, 300, 100));
      if (c.simulacroMinutos !== undefined) nuevos.simulacroMinutos = Math.round(acotar(c.simulacroMinutos, 0, 600, 90));
      store.guardarAjustes(nuevos);
      return ajustesPublicos();
    },

    /** Guarda la clave si Google la acepta (o si no hay internet para comprobarlo). */
    async guardarClave(clave) {
      const limpia = String(clave || '').trim();
      if (!/^\S{20,200}$/.test(limpia)) throw new Error('Eso no parece una clave de Gemini. Cópiala entera y pégala aquí.');
      let modelos = [];
      let aviso = '';
      try {
        modelos = await cliente.probarClave(limpia);
      } catch (e) {
        if (e.tipo === 'clave') throw e;
        aviso = `Clave guardada, pero no se ha podido comprobar: ${e.message}`;
      }
      store.guardarAjustes({ claveCifrada: caja.cifrar(limpia), agotados: {} });
      return { modelos, aviso };
    },

    borrarClave() {
      store.guardarAjustes({ claveCifrada: '' });
    },

    async probarClave() {
      return { modelos: await cliente.probarClave() };
    },

    async importarPdf(rutas, temarioId = null) {
      let primerNumero = 1;
      let nombre = null;
      if (temarioId) {
        const t = store.temario(temarioId);
        primerNumero = Math.max(0, ...t.temas.map((x) => x.numero)) + 1;
        nombre = t.nombre;
      }
      const b = await imp.importar(rutas, { primerNumero, avance: (d) => emitir('importar:avance', { fase: 'leer', ...d }) });
      if (temarioId) Object.assign(b, { temarioId, nombre });
      borradores.clear(); // solo hay una importación a la vez
      borradores.set(b.id, b);
      return imp.vistaBorrador(b);
    },

    async transcribir(id) {
      const b = borrador(id);
      if (transcripcion) throw new Error('Ya se está transcribiendo.');
      transcripcion = new AbortController();
      try {
        await imp.transcribir(b, cliente, {
          signal: transcripcion.signal,
          avance: (d) => emitir('importar:avance', { fase: 'transcribir', ...d }),
        });
      } catch (e) {
        if (e.tipo !== 'cancelado') throw e;
      } finally {
        transcripcion = null;
      }
      return imp.vistaBorrador(b);
    },

    detenerTranscripcion() {
      if (transcripcion) transcripcion.abort();
    },

    cambiarBorrador(id, temaId, cambios) {
      const b = borrador(id);
      if (cambios.unir) imp.unirConAnterior(b, temaId);
      else if (cambios.dividirEn) imp.dividir(b, temaId, cambios.dividirEn);
      else imp.cambiarTema(b, temaId, cambios);
      return imp.vistaBorrador(b);
    },

    descartarBorrador(id) {
      app.detenerTranscripcion();
      borradores.delete(id);
    },

    guardarTemario(borradorId, nombre) {
      const b = borrador(borradorId);
      const temas = b.temas.filter((t) => t.incluir && caracteres(t) >= 200);
      if (!temas.length) throw new Error('Marca al menos un tema con texto (si el PDF es escaneado, transcríbelo antes).');
      const ahora = new Date().toISOString();
      const t = b.temarioId
        ? store.temario(b.temarioId)
        : { id: store.nuevoId(), nombre: '', creado: ahora, temas: [] };
      t.nombre = String(nombre || b.nombre).trim().slice(0, 120) || 'Temario sin nombre';
      const texto = b.temarioId ? store.texto(t.id) : {};
      for (const tema of temas) {
        const nuevo = {
          id: tema.id,
          numero: tema.numero,
          titulo: tema.titulo.trim() || `Tema ${tema.numero}`,
          archivo: tema.archivo,
          desde: tema.desde,
          hasta: tema.hasta,
          caracteres: caracteres(tema),
        };
        prepararTrozos(nuevo, tema.paginas);
        t.temas.push(nuevo);
        texto[tema.id] = tema.paginas;
      }
      t.temas.sort((x, y) => x.numero - y.numero);
      store.guardarTexto(t.id, texto);
      store.guardarTemario(t);
      borradores.delete(borradorId);
      return { id: t.id };
    },

    temario(id) {
      const t = store.temario(id);
      const banco = store.preguntas(id);
      const historial = store.historial(id);
      const stats = E.estadisticasPorTema(historial);
      const texto = store.texto(id);
      const pendientes = peticionesPendientes(t, texto);
      return {
        id: t.id,
        nombre: t.nombre,
        totalPreguntas: banco.length,
        falladas: E.falladas(banco, historial).length,
        peticionesPendientes: pendientes,
        temas: t.temas.map((tema) => ({
          id: tema.id,
          numero: tema.numero,
          titulo: tema.titulo,
          desde: tema.desde,
          hasta: tema.hasta,
          preguntas: banco.filter((q) => q.temaId === tema.id).length,
          pendientes: tema.hechos.filter((h) => !h).length,
          partes: tema.hechos.length,
          stats: stats[tema.id] || { aciertos: 0, total: 0 },
        })),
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
      if (generador.activo && generador.activo.temarioId === id) generador.detener();
      store.borrarTemario(id);
    },

    exportarTemario: (id, ruta) => intercambio.exportar(store, id, ruta),
    importarTemario: (ruta) => intercambio.importar(store, ruta),

    /** Arranca la generación y vuelve enseguida; el avance llega por «generar:avance». */
    generar(id, opciones = {}) {
      if (!leerClave()) throw new Error('Antes pon tu clave gratuita de Gemini en la rueda dentada ⚙.');
      if (generador.activo) throw new Error('Ya se están generando preguntas. Espera o detén la generación.');
      return { promesa: generador.generar(id, { temaIds: opciones.temaIds || null, mas: !!opciones.mas }) };
    },

    detenerGeneracion() {
      generador.detener();
    },

    crearTest(id, { tipo, temaId = null, n = 0, intentoId = null, soloFalladas = false } = {}) {
      const t = store.temario(id);
      const banco = store.preguntas(id);
      const historial = store.historial(id);
      const titulos = new Map(t.temas.map((x) => [x.id, `Tema ${x.numero}. ${x.titulo}`]));
      let items;
      let titulo;
      if (tipo === 'repetir') {
        const anterior = historial.find((i) => i.id === intentoId);
        if (!anterior) throw new Error('Ese test ya no está en el historial.');
        const base = soloFalladas ? anterior.items.filter((i) => i.respuesta !== i.correcta) : anterior.items;
        if (!base.length) throw new Error('En ese test no hubo fallos.');
        return {
          tipo: soloFalladas ? 'fallos' : anterior.tipo,
          temaId: soloFalladas ? null : anterior.temaId,
          titulo: soloFalladas ? `Falladas de: ${anterior.titulo.replace(/^Falladas de: /, '')}` : anterior.titulo,
          items: E.repetirItems(base),
          repetido: true,
        };
      }
      if (tipo === 'tema') {
        const propias = banco.filter((q) => q.temaId === temaId);
        items = E.elegirDeTema(propias, historial, n || propias.length);
        titulo = titulos.get(temaId) || 'Test de tema';
      } else if (tipo === 'simulacro') {
        items = E.elegirSimulacro(banco, historial, n || banco.length);
        titulo = 'Simulacro de examen';
      } else if (tipo === 'fallos') {
        items = E.barajar(E.falladas(banco, historial)).slice(0, n || banco.length);
        titulo = 'Repaso de mis fallos';
      } else {
        throw new Error('Tipo de test desconocido.');
      }
      if (!items.length) throw new Error('No hay preguntas para este test todavía.');
      return { tipo, temaId, titulo, items: E.montarItems(items, titulos) };
    },

    terminarTest(id, datos) {
      const ajustes = store.ajustes();
      const items = (datos.items || []).map((i) => ({ ...i, respuesta: Number.isInteger(i.respuesta) ? i.respuesta : null }));
      if (!items.length) throw new Error('El test está vacío.');
      const intento = {
        id: store.nuevoId(),
        tipo: datos.tipo,
        temaId: datos.temaId || null,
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
