'use strict';
/*
 * Prueba con la ventana real y archivos de preguntas inventados, como los que entrega Claude.
 * Usa una carpeta de datos temporal: no toca tus temarios.
 *   npm run e2e -- [--out carpeta-de-capturas] [--exe ruta\TestTemarios.exe]
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { deClaude, escribir } = require('../test/ayudas');

const arg = (nombre) => {
  const i = process.argv.indexOf(nombre);
  return i === -1 ? null : process.argv[i + 1];
};

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-e2e-'));
  const capturas = path.resolve(arg('--out') || path.join(tmp, 'capturas'));
  fs.mkdirSync(capturas, { recursive: true });
  // El segundo archivo amplía el mismo temario: 112 preguntas nuevas y un tema más.
  const primero = escribir(path.join(tmp, 'preguntas.json'), deClaude({ 1: 3, 2: 3, 3: 3 }));
  const segundo = escribir(path.join(tmp, 'mas-preguntas.json'), deClaude({ 1: [4, 58], 2: [4, 58], 4: 2 }));
  const exe = arg('--exe') || require('electron');
  const args = arg('--exe') ? ['--e2e'] : [path.join(__dirname, '..'), '--e2e'];
  let codigo = 0;
  for (const fase of ['completo', 'reabrir']) {
    console.log(`\n=== ${fase}`);
    codigo = await new Promise((resolve) => {
      const hijo = spawn(exe, args, {
        stdio: 'inherit',
        env: {
          ...process.env,
          TESTTEMARIOS_USERDATA: path.join(tmp, 'datos'),
          TESTTEMARIOS_CLAUDE: primero,
          TESTTEMARIOS_CLAUDE2: segundo,
          TESTTEMARIOS_ARCHIVO: path.join(tmp, 'exportado.zip'),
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
    if (codigo) break;
  }
  console.log(`\nCapturas en ${capturas}`);
  fs.rmSync(path.join(tmp, 'datos'), { recursive: true, force: true, maxRetries: 5 });
  console.log(codigo ? 'E2E CON FALLOS' : 'E2E CORRECTO');
  process.exit(codigo);
}

main();
