'use strict';
/* Único puente entre la ventana y el programa. */
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const CANALES = [
  'estado', 'ajustes:guardar',
  'instrucciones:leer', 'instrucciones:copiar', 'claude:abrir',
  'temario:leer', 'temario:renombrar', 'temario:borrar', 'tema:renombrar',
  'temario:exportar', 'temario:importar',
  'test:crear', 'test:terminar', 'test:enCurso',
  'intento:leer', 'intento:borrar', 'pregunta:borrar',
];

contextBridge.exposeInMainWorld('api', {
  async pedir(canal, ...args) {
    if (!CANALES.includes(canal)) throw new Error('Canal no permitido: ' + canal);
    const r = await ipcRenderer.invoke(canal, ...args);
    if (!r.ok) throw new Error(r.error);
    return r.valor;
  },
  rutaDe: (archivo) => webUtils.getPathForFile(archivo),
});
