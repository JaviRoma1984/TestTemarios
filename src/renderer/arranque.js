'use strict';

document.getElementById('marca').addEventListener('click', () => App.ir('inicio'));
document.getElementById('btn-ajustes').addEventListener('click', () => App.abrirAjustes());
document.getElementById('btn-guia').addEventListener('click', () => App.ir('nuevo'));

// Arrastrar sobre la ventana el archivo de la IA o un temario exportado.
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', async (e) => {
  e.preventDefault();
  if (App.testActivo) return;
  const archivo = [...e.dataTransfer.files].find((f) => /\.(json|zip)$/i.test(f.name));
  if (archivo) return App.restaurar(api.rutaDe(archivo));
  const pdf = [...e.dataTransfer.files].some((f) => /\.pdf$/i.test(f.name));
  UI.aviso(pdf ? 'El PDF se lo das a la IA: pulsa «¿Cómo crear preguntas de un temario?» y sigue los pasos.' : 'Solo se pueden importar archivos .json de la IA o temarios exportados (.zip).', 'error');
});

App.refrescar().catch((e) => UI.aviso(e.message, 'error'));
