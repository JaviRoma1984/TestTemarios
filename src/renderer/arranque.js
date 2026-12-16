'use strict';

document.getElementById('marca').addEventListener('click', () => App.ir('inicio'));
document.getElementById('btn-ajustes').addEventListener('click', () => App.abrirAjustes());

api.al('generar:avance', (d) => App.avanceGeneracion(d));
api.al('importar:avance', (d) => App.avanceImportacion(d));

// Arrastrar un PDF sobre la ventana.
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', async (e) => {
  e.preventDefault();
  if (App.testActivo) return;
  if (App.bloqueado()) return UI.aviso('Primero añade tu clave de Gemini.', 'error');
  const exportado = [...e.dataTransfer.files].find((f) => /\.testtemario$/i.test(f.name));
  if (exportado) return App.restaurar(api.rutaDe(exportado));
  const archivos = [...e.dataTransfer.files].filter((f) => /\.pdf$/i.test(f.name));
  if (!archivos.length) return UI.aviso('Solo se pueden añadir PDF o temarios exportados (.testtemario).', 'error');
  const rutas = archivos.map((f) => api.rutaDe(f));
  let temarioId = null;
  if (App.vista.nombre === 'importar') temarioId = App.vista.params.temarioId || null;
  else if (App.vista.nombre === 'temario') {
    const destino = await UI.modal({
      titulo: '¿Dónde añado el PDF?',
      botones: [
        { texto: 'Temario nuevo', valor: 'nuevo' },
        { texto: `Añadir a «${App.detalle.nombre}»`, valor: 'este', clase: 'primario' },
      ],
    });
    if (!destino) return;
    if (destino === 'este') temarioId = App.detalle.id;
  }
  App.borrador = null;
  await App.importar(rutas, temarioId);
});

App.refrescar().catch((e) => UI.aviso(e.message, 'error'));
