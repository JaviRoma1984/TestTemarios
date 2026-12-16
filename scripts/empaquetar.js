'use strict';
/* Empaqueta TestTemarios como programa de Windows (carpeta dist\TestTemarios-win32-x64\TestTemarios.exe). */
const path = require('path');
const fs = require('fs');
const mod = require('@electron/packager');
const packager = mod.packager || mod.default || mod;

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

// Solo entra en el programa lo necesario (las pruebas y los scripts de instalación se quedan fuera).
const KEEP = [
  /^\/main\.js$/, /^\/preload\.js$/, /^\/package\.json$/,
  /^\/src(\/|$)/,
  /^\/build$/, /^\/build\/icon\.png$/,
  /^\/scripts$/, /^\/scripts\/e2e\.js$/,
  /^\/node_modules(\/|$)/, // solo las dependencias de ejecución (prune quita las de desarrollo)
];
const FUERA = [/^\/node_modules\/\.(bin|cache)(\/|$)/];

async function main() {
  console.log('[1/2] Empaquetando…');
  const t0 = Date.now();
  const out = await packager({
    dir: root,
    out: path.join(root, 'dist'),
    name: 'TestTemarios',
    executableName: 'TestTemarios',
    platform: 'win32',
    arch: 'x64',
    overwrite: true,
    asar: true,
    prune: true,
    icon: path.join(root, 'build', 'icon.ico'),
    appVersion: pkg.version,
    win32metadata: {
      CompanyName: 'TestTemarios',
      FileDescription: 'TestTemarios - tests de oposición a partir de tu temario',
      ProductName: 'TestTemarios',
      InternalName: 'TestTemarios',
      OriginalFilename: 'TestTemarios.exe',
    },
    ignore: (p) => (p === '' ? false : !KEEP.some((re) => re.test(p)) || FUERA.some((re) => re.test(p))),
    quiet: true,
  });
  console.log('[2/2] Listo en ' + Math.round((Date.now() - t0) / 1000) + ' s: ' + out.join(', '));
}

main().catch((e) => {
  console.error('ERROR al empaquetar:', e && e.stack ? e.stack : e);
  process.exit(1);
});
