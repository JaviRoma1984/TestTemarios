'use strict';
/*
 * Importa el archivo de preguntas que hace una IA. Crea el temario o, si ya existe uno con ese
 * nombre, le suma las preguntas y temas nuevos (nunca duplica). El archivo se revisa campo a campo.
 */
const fs = require('fs');
const path = require('path');
const { validar, huellaDe, limpiar } = require('../shared/preguntas');
const { normalizar } = require('../shared/texto');

const MAX_ARCHIVO = 30 * 1024 * 1024;
const NO_ES = 'Ese archivo no tiene el formato de TestTemarios. Pídeselo a la IA con el mensaje de «¿Cómo crear preguntas de un temario?».';

/** Admite el JSON solo o envuelto en un bloque de código o en texto (por si se ha copiado y pegado). */
function leer(ruta) {
  if (fs.statSync(ruta).size > MAX_ARCHIVO) throw new Error('El archivo es demasiado grande.');
  const texto = fs.readFileSync(ruta, 'utf8').replace(/^﻿/, '');
  let datos = null;
  try {
    datos = JSON.parse(texto);
  } catch (e) {
    try {
      datos = JSON.parse(texto.slice(texto.indexOf('{'), texto.lastIndexOf('}') + 1));
    } catch (e2) {
      throw new Error('El archivo está cortado o no es un JSON válido. Pide a la IA que lo vuelva a hacer, con menos temas por archivo.');
    }
  }
  if (!datos || !Array.isArray(datos.temas) || !datos.temas.some((t) => t && Array.isArray(t.preguntas))) throw new Error(NO_ES);
  return datos;
}

/**
 * @returns {{id, nombre, temas:number, preguntas:number, descartadas:number, anadidas:boolean}}
 *   o, si el temario ya existe y no se ha dicho «anadir», {yaExiste, nuevas, ruta} sin tocar nada.
 */
function importar(store, ruta, { anadir = false } = {}) {
  const datos = leer(ruta);
  const nombre = limpiar(datos.temario, 120) || limpiar(path.basename(ruta).replace(/\.[^.]+$/, ''), 120);
  const existente = store.listar().find((t) => normalizar(t.nombre) === normalizar(nombre));
  const temario = existente
    ? store.temario(existente.id)
    : { id: store.nuevoId(), nombre, creado: new Date().toISOString(), temas: [] };
  const banco = existente ? store.preguntas(temario.id) : [];
  const vistas = new Set(banco.map(huellaDe));

  const nuevas = [];
  let descartadas = 0;
  let temasNuevos = 0;
  datos.temas.slice(0, 500).forEach((t, i) => {
    if (!t || !Array.isArray(t.preguntas)) return;
    const numero = Number.isInteger(Number(t.numero)) && Number(t.numero) > 0 ? Number(t.numero) : 0;
    const titulo = limpiar(t.titulo, 200);
    // El número del temario manda; sin número, se busca por el título.
    let tema = temario.temas.find((x) => (numero ? x.numero === numero : titulo && normalizar(x.titulo) === normalizar(titulo)));
    const r = validar(t.preguntas, vistas);
    descartadas += r.descartadas;
    if (!r.validas.length) return;
    if (!tema) {
      const n = numero || Math.max(0, ...temario.temas.map((x) => x.numero)) + 1;
      tema = { id: store.nuevoId(), numero: n, titulo: titulo || `Tema ${n || i + 1}` };
      temario.temas.push(tema);
      temasNuevos++;
    }
    const creada = new Date().toISOString();
    for (const q of r.validas) nuevas.push({ id: store.nuevoId(), temaId: tema.id, ...q, creada });
  });

  if (existente) {
    if (!nuevas.length || !anadir) return { yaExiste: temario.nombre, nuevas: nuevas.length, temasNuevos, ruta };
  } else if (!nuevas.length) {
    throw new Error('No hay ninguna pregunta válida en el archivo (cada una necesita 4 opciones distintas).');
  }

  temario.temas.sort((a, b) => a.numero - b.numero);
  store.guardarPreguntas(temario.id, banco.concat(nuevas));
  // El temario se escribe el último: hasta entonces no aparece en la lista.
  store.guardarTemario(temario);
  return { id: temario.id, nombre: temario.nombre, temas: temario.temas.length, preguntas: nuevas.length, descartadas, anadidas: !!existente };
}

module.exports = { importar };
