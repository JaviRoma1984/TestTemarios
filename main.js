'use strict';
/* Ventana de TestTemarios y puente con la lógica (src/engine/app.js). */
const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, Menu } = require('electron');
const path = require('path');
const { Store } = require('./src/engine/store');
const { crearApp } = require('./src/engine/app');

const e2e = process.argv.includes('--e2e');
if (process.env.TESTTEMARIOS_USERDATA) app.setPath('userData', process.env.TESTTEMARIOS_USERDATA);
app.setAppUserModelId('TestTemarios');

let ventana = null;
let testEnCurso = false;

/** La clave se guarda cifrada con la cuenta de Windows del usuario (DPAPI). */
const caja = {
  cifrar(texto) {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows no permite cifrar la clave ahora mismo.');
    return safeStorage.encryptString(texto).toString('base64');
  },
  descifrar: (dato) => safeStorage.decryptString(Buffer.from(dato, 'base64')),
};

const FILTRO_TEMARIO = [{ name: 'Temario de TestTemarios', extensions: ['testtemario'] }];
// En las pruebas no se abren cuadros de diálogo: se usa este archivo.
const archivoDePruebas = () => (e2e ? process.env.TESTTEMARIOS_ARCHIVO : '');

async function dondeExportar(nombre) {
  if (archivoDePruebas()) return archivoDePruebas();
  const limpio = nombre.replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').trim().slice(0, 80) || 'temario';
  const r = await dialog.showSaveDialog(ventana, {
    title: 'Exportar temario y preguntas',
    defaultPath: path.join(app.getPath('documents'), `${limpio}.testtemario`),
    filters: FILTRO_TEMARIO,
  });
  return r.canceled ? '' : r.filePath;
}

async function queImportar() {
  if (archivoDePruebas()) return archivoDePruebas();
  const r = await dialog.showOpenDialog(ventana, { title: 'Importar temario y preguntas', filters: FILTRO_TEMARIO, properties: ['openFile'] });
  return r.canceled ? '' : r.filePaths[0];
}

function emitir(canal, datos) {
  if (ventana && !ventana.isDestroyed()) ventana.webContents.send(canal, datos);
}

function registrar(logica) {
  const canales = {
    estado: () => logica.estado(),
    'ajustes:guardar': (c) => logica.guardarAjustes(c),
    'clave:guardar': (c) => logica.guardarClave(c),
    'clave:borrar': () => logica.borrarClave(),
    'clave:probar': () => logica.probarClave(),
    'clave:conseguir': () => shell.openExternal('https://aistudio.google.com/apikey'),
    'pdf:elegir': async () => {
      const r = await dialog.showOpenDialog(ventana, {
        title: 'Elige el temario en PDF (puedes elegir varios)',
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
        properties: ['openFile', 'multiSelections'],
      });
      return r.canceled ? [] : r.filePaths;
    },
    'pdf:importar': (rutas, temarioId) => logica.importarPdf(rutas, temarioId),
    'borrador:transcribir': (id) => logica.transcribir(id),
    'borrador:detener': () => logica.detenerTranscripcion(),
    'borrador:cambiar': (id, temaId, cambios) => logica.cambiarBorrador(id, temaId, cambios),
    'borrador:descartar': (id) => logica.descartarBorrador(id),
    'temario:guardar': (borradorId, nombre) => logica.guardarTemario(borradorId, nombre),
    'temario:leer': (id) => logica.temario(id),
    'temario:renombrar': (id, nombre) => logica.renombrarTemario(id, nombre),
    'temario:borrar': (id) => logica.borrarTemario(id),
    'tema:renombrar': (id, temaId, titulo) => logica.renombrarTema(id, temaId, titulo),
    'temario:exportar': async (id) => {
      const ruta = await dondeExportar(logica.temario(id).nombre);
      return ruta ? logica.exportarTemario(id, ruta) : null;
    },
    // Sin ruta se pide con el cuadro de diálogo; con ruta, es un archivo arrastrado a la ventana.
    'temario:importar': async (ruta) => {
      const elegida = ruta || (await queImportar());
      return elegida ? logica.importarTemario(elegida) : null;
    },
    'generar:iniciar': (id, opciones) => {
      const { promesa } = logica.generar(id, opciones);
      promesa.catch((e) => emitir('generar:avance', { temarioId: id, estado: 'error', mensaje: e.message }));
    },
    'generar:detener': () => logica.detenerGeneracion(),
    'test:crear': (id, opciones) => logica.crearTest(id, opciones),
    'test:terminar': (id, datos) => logica.terminarTest(id, datos),
    'test:enCurso': (si) => {
      testEnCurso = !!si;
    },
    'intento:leer': (id, intentoId) => logica.intento(id, intentoId),
    'intento:borrar': (id, intentoId) => logica.borrarIntento(id, intentoId),
    'pregunta:borrar': (id, qid) => logica.borrarPregunta(id, qid),
  };
  for (const [canal, fn] of Object.entries(canales)) {
    ipcMain.handle(canal, async (evento, ...args) => {
      // Los errores se devuelven como dato para que la ventana los muestre tal cual.
      try {
        return { ok: true, valor: await fn(...args) };
      } catch (e) {
        return { ok: false, error: e && e.message ? e.message : String(e) };
      }
    });
  }
}

function crearVentana() {
  ventana = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 920,
    minHeight: 640,
    show: false,
    title: 'TestTemarios',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  ventana.webContents.on('will-navigate', (e) => e.preventDefault());
  ventana.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  ventana.on('close', (e) => {
    if (!testEnCurso || e2e) return;
    const r = dialog.showMessageBoxSync(ventana, {
      type: 'question',
      buttons: ['Seguir con el test', 'Cerrar sin guardar'],
      defaultId: 0,
      cancelId: 0,
      message: 'Hay un test a medias',
      detail: 'Si cierras ahora, ese test no quedará en el historial.',
    });
    if (r === 0) e.preventDefault();
  });
  ventana.loadFile(path.join(__dirname, 'src', 'renderer', 'index.html'));
  if (!e2e) {
    ventana.once('ready-to-show', () => {
      ventana.maximize();
      ventana.show();
    });
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!ventana) return;
    if (ventana.isMinimized()) ventana.restore();
    ventana.focus();
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    const store = new Store(app.getPath('userData'));
    const pruebas = e2e ? { base: process.env.TESTTEMARIOS_GEMINI, pausaMs: 0 } : {};
    const logica = crearApp({ store, caja, emitir, version: app.getVersion(), ...pruebas });
    registrar(logica);
    crearVentana();
    if (e2e) require('./scripts/e2e.js')(ventana, app);
  });
  app.on('window-all-closed', () => app.quit());
}
