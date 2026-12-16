'use strict';
/* Crear y leer archivos .zip, lo justo para los temarios y sin otra librería (sin ZIP64: no llegan a 4 GB). */
const zlib = require('zlib');

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const FIN = 0x06054b50;
const NOMBRES_UTF8 = 0x0800;

/** @param {{nombre:string, datos:Buffer}[]} entradas */
function crear(entradas, ahora = new Date()) {
  const hora = (ahora.getHours() << 11) | (ahora.getMinutes() << 5) | (ahora.getSeconds() >> 1);
  const dia = ((ahora.getFullYear() - 1980) << 9) | ((ahora.getMonth() + 1) << 5) | ahora.getDate();
  const partes = [];
  const indice = [];
  let desplazamiento = 0;
  for (const { nombre, datos } of entradas) {
    const n = Buffer.from(nombre, 'utf8');
    const comprimido = zlib.deflateRawSync(datos);
    // Los campos que comparten las dos cabeceras, desde «versión necesaria» hasta «largo del nombre».
    const comunes = Buffer.alloc(26);
    comunes.writeUInt16LE(20, 0);
    comunes.writeUInt16LE(NOMBRES_UTF8, 2);
    comunes.writeUInt16LE(8, 4); // deflate
    comunes.writeUInt16LE(hora, 6);
    comunes.writeUInt16LE(dia, 8);
    comunes.writeUInt32LE(zlib.crc32(datos) >>> 0, 10);
    comunes.writeUInt32LE(comprimido.length, 14);
    comunes.writeUInt32LE(datos.length, 18);
    comunes.writeUInt16LE(n.length, 22);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL, 0);
    comunes.copy(local, 4);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(CENTRAL, 0);
    central.writeUInt16LE(20, 4);
    comunes.copy(central, 6);
    central.writeUInt32LE(desplazamiento, 42);

    partes.push(local, n, comprimido);
    indice.push(central, n);
    desplazamiento += local.length + n.length + comprimido.length;
  }
  const directorio = Buffer.concat(indice);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(FIN, 0);
  fin.writeUInt16LE(entradas.length, 8);
  fin.writeUInt16LE(entradas.length, 10);
  fin.writeUInt32LE(directorio.length, 12);
  fin.writeUInt32LE(desplazamiento, 16);
  return Buffer.concat([...partes, directorio, fin]);
}

/**
 * Devuelve las entradas pedidas, por su nombre sin carpetas. Lanza un error si el zip está dañado
 * o si al descomprimir pasa de «maxTotal» bytes.
 * @returns {Map<string, Buffer>}
 */
function leer(zip, { nombres, maxTotal }) {
  let fin = zip.length - 22;
  while (fin >= 0 && fin >= zip.length - 22 - 0xffff && zip.readUInt32LE(fin) !== FIN) fin--;
  if (fin < 0 || zip.readUInt32LE(fin) !== FIN) throw new Error('No es un zip.');

  const salida = new Map();
  let total = 0;
  let p = zip.readUInt32LE(fin + 16);
  for (let i = zip.readUInt16LE(fin + 10); i > 0; i--) {
    if (zip.readUInt32LE(p) !== CENTRAL) throw new Error('El zip está dañado.');
    const metodo = zip.readUInt16LE(p + 10);
    const crc = zip.readUInt32LE(p + 16);
    const tam = zip.readUInt32LE(p + 20);
    const largoNombre = zip.readUInt16LE(p + 28);
    const local = zip.readUInt32LE(p + 42);
    const nombre = zip.toString('utf8', p + 46, p + 46 + largoNombre).split(/[\\/]/).pop();
    p += 46 + largoNombre + zip.readUInt16LE(p + 30) + zip.readUInt16LE(p + 32);
    if (!nombres.includes(nombre)) continue;

    const inicio = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const trozo = zip.subarray(inicio, inicio + tam);
    if (metodo !== 0 && metodo !== 8) throw new Error('El zip usa una compresión que no se admite.');
    const datos = metodo === 0 ? trozo : zlib.inflateRawSync(trozo, { maxOutputLength: maxTotal - total + 1 });
    total += datos.length;
    if (total > maxTotal) throw new Error('El zip es demasiado grande.');
    if (zlib.crc32(datos) >>> 0 !== crc) throw new Error('El zip está dañado.');
    salida.set(nombre, datos);
  }
  return salida;
}

module.exports = { crear, leer };
