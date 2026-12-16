'use strict';
/* Único puente entre la ventana y el programa. */
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const CANALES = [
  'estado', 'ajustes:guardar',
  'clave:guardar', 'clave:borrar', 'clave:probar', 'clave:conseguir',
  'pdf:elegir', 'pdf:importar',
  'borrador:transcribir', 'borrador:detener', 'borrador:cambiar', 'borrador:descartar',
  'temario:guardar', 'temario:leer', 'temario:renombrar', 'temario:borrar', 'tema:renombrar',
  'temario:exportar', 'temario:importar',
  'generar:iniciar', 'generar:detener',
  'test:crear', 'test:terminar', 'test:enCurso',
  'intento:leer', 'intento:borrar', 'pregunta:borrar',
];
const AVISOS = ['generar:avance', 'importar:avance'];

contextBridge.exposeInMainWorld('api', {
  async pedir(canal, ...args) {
    if (!CANALES.includes(canal)) throw new Error('Canal no permitido: ' + canal);
    const r = await ipcRenderer.invoke(canal, ...args);
    if (!r.ok) throw new Error(r.error);
    return r.valor;
  },
  al(canal, fn) {
    if (AVISOS.includes(canal)) ipcRenderer.on(canal, (e, datos) => fn(datos));
  },
  rutaDe: (archivo) => webUtils.getPathForFile(archivo),
});
