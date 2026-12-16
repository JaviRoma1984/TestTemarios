'use strict';
/*
 * Todo lo que se guarda en el PC:
 *   ajustes.json
 *   temarios/<id>/temario.json    (nombre y temas)
 *   temarios/<id>/preguntas.json  (banco de preguntas: se importan una vez y se reutilizan)
 *   temarios/<id>/historial.json  (tests hechos)
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const RE_ID = /^[a-z0-9-]{1,60}$/;

const AJUSTES_POR_DEFECTO = {
  color: 'claro',
  letra: 'normal',
  resta: 1 / 3,
  aprobado: 5,
  simulacroPreguntas: 100,
  simulacroMinutos: 90,
  testTema: 50, // preguntas de cada test de un tema
};
// Lo que guardaban las versiones que creaban las preguntas con Gemini (incluida la clave).
const AJUSTES_VIEJOS = ['claveCifrada', 'agotados', 'modelo', 'cobertura'];

class Store {
  constructor(carpeta) {
    this.carpeta = carpeta;
    fs.mkdirSync(path.join(carpeta, 'temarios'), { recursive: true });
  }

  _leer(ruta, porDefecto) {
    let texto;
    try {
      texto = fs.readFileSync(ruta, 'utf8');
    } catch (e) {
      if (e.code === 'ENOENT') return porDefecto;
      throw e;
    }
    try {
      return JSON.parse(texto);
    } catch (e) {
      // No se pisa un archivo estropeado: se aparta para poder recuperarlo a mano.
      fs.copyFileSync(ruta, `${ruta}.danado-${Date.now()}`);
      return porDefecto;
    }
  }

  _escribir(ruta, datos) {
    fs.mkdirSync(path.dirname(ruta), { recursive: true });
    const temporal = `${ruta}.tmp`;
    fs.writeFileSync(temporal, JSON.stringify(datos), 'utf8');
    for (let intento = 0; ; intento++) {
      try {
        fs.renameSync(temporal, ruta);
        return;
      } catch (e) {
        if (intento >= 5 || (e.code !== 'EPERM' && e.code !== 'EBUSY' && e.code !== 'EACCES')) throw e;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 80); // antivirus con el archivo abierto
      }
    }
  }

  ajustes() {
    return { ...AJUSTES_POR_DEFECTO, ...this._leer(path.join(this.carpeta, 'ajustes.json'), {}) };
  }

  guardarAjustes(cambios) {
    const nuevos = { ...this.ajustes(), ...cambios };
    this._escribir(path.join(this.carpeta, 'ajustes.json'), nuevos);
    return nuevos;
  }

  quitarAjustesViejos() {
    const ruta = path.join(this.carpeta, 'ajustes.json');
    const guardados = this._leer(ruta, {});
    if (!AJUSTES_VIEJOS.some((k) => k in guardados)) return;
    for (const k of AJUSTES_VIEJOS) delete guardados[k];
    this._escribir(ruta, guardados);
  }

  nuevoId() {
    return `${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
  }

  _dir(id) {
    if (!RE_ID.test(String(id))) throw new Error('Identificador de temario no válido.');
    return path.join(this.carpeta, 'temarios', id);
  }

  existe(id) {
    return fs.existsSync(path.join(this._dir(id), 'temario.json'));
  }

  temario(id) {
    const t = this._leer(path.join(this._dir(id), 'temario.json'), null);
    if (!t) throw new Error('Ese temario ya no existe.');
    return t;
  }

  guardarTemario(t) {
    this._escribir(path.join(this._dir(t.id), 'temario.json'), t);
  }

  preguntas(id) {
    return this._leer(path.join(this._dir(id), 'preguntas.json'), []);
  }

  guardarPreguntas(id, lista) {
    this._escribir(path.join(this._dir(id), 'preguntas.json'), lista);
  }

  historial(id) {
    return this._leer(path.join(this._dir(id), 'historial.json'), []);
  }

  guardarHistorial(id, lista) {
    this._escribir(path.join(this._dir(id), 'historial.json'), lista);
  }

  /** Temarios guardados, el más reciente primero. */
  listar() {
    const base = path.join(this.carpeta, 'temarios');
    const salida = [];
    for (const id of fs.readdirSync(base)) {
      if (!RE_ID.test(id)) continue;
      const t = this._leer(path.join(base, id, 'temario.json'), null);
      if (t) salida.push(t);
    }
    return salida.sort((a, b) => b.creado.localeCompare(a.creado));
  }

  borrarTemario(id) {
    fs.rmSync(this._dir(id), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

module.exports = { Store, AJUSTES_POR_DEFECTO };
