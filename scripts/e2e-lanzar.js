'use strict';
/*
 * Prueba con la ventana real y un Gemini de mentira (no usa ninguna clave ni internet).
 *   npm run e2e -- [--out carpeta-de-capturas] [--exe ruta\TestTemarios.exe]
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { crearPdf, geminiFalso } = require('../test/ayudas');

const arg = (nombre) => {
  const i = process.argv.indexOf(nombre);
  return i === -1 ? null : process.argv[i + 1];
};

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-e2e-'));
  const capturas = path.resolve(arg('--out') || path.join(tmp, 'capturas'));
  fs.mkdirSync(capturas, { recursive: true });
  const pdf = await crearPdf(path.join(tmp, 'Temario de prueba.pdf'));
  const falso = await geminiFalso();
  const exe = arg('--exe') || require('electron');
  const args = arg('--exe') ? ['--e2e'] : [path.join(__dirname, '..'), '--e2e'];
  let codigo = 0;
  for (const fase of ['completo', 'reabrir']) {
    console.log(`\n=== ${fase}`);
    const antes = falso.peticiones.length;
    codigo = await new Promise((resolve) => {
      const hijo = spawn(exe, args, {
        stdio: 'inherit',
        env: {
          ...process.env,
          TESTTEMARIOS_USERDATA: path.join(tmp, 'datos'),
          TESTTEMARIOS_GEMINI: falso.url,
          TESTTEMARIOS_PDF: pdf,
          TESTTEMARIOS_ARCHIVO: path.join(tmp, 'exportado.testtemario'),
          TESTTEMARIOS_CAPTURAS: capturas,
          TESTTEMARIOS_FASE: fase,
        },
      });
      const plazo = setTimeout(() => hijo.kill(), 120000);
      hijo.on('exit', (c) => {
        clearTimeout(plazo);
        resolve(c === null ? 1 : c);
      });
    });
    console.log(`Peticiones a Gemini en esta fase: ${falso.peticiones.length - antes}`);
    if (fase === 'reabrir' && falso.peticiones.length !== antes) {
      console.log('  ✘ al reabrir no debe pedirse nada a Gemini');
      codigo = 1;
    }
    if (codigo) break;
  }
  falso.cerrar();
  console.log(`\nCapturas en ${capturas}`);
  fs.rmSync(path.join(tmp, 'datos'), { recursive: true, force: true, maxRetries: 5 });
  console.log(codigo ? 'E2E CON FALLOS' : 'E2E CORRECTO');
  process.exit(codigo);
}

main();
