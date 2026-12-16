'use strict';
/*
 * Cliente de la API gratuita de Gemini.
 * El cupo gratuito es por modelo y por día: cuando uno se agota se pasa al siguiente.
 */

const BASE = 'https://generativelanguage.googleapis.com/v1beta';

/** Por orden de preferencia. Todos tienen capa gratuita (diciembre de 2026). */
const MODELOS = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];

class GeminiError extends Error {
  constructor(tipo, mensaje, extra = {}) {
    super(mensaje);
    this.tipo = tipo; // clave | cupo-dia | cupo-minuto | modelo | saturado | red | peticion | respuesta | cancelado
    Object.assign(this, extra);
  }
}

/** Milisegundos hasta las 00:00 del Pacífico, que es cuando Google repone el cupo diario. */
function msHastaReposicion(ahora = new Date()) {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(ahora);
  const v = Object.fromEntries(partes.map((p) => [p.type, Number(p.value)]));
  return (86400 - (v.hour * 3600 + v.minute * 60 + v.second)) * 1000;
}

/** Traduce una respuesta de error de la API. */
function clasificar(estado, cuerpo) {
  const error = (cuerpo && cuerpo.error) || {};
  const mensaje = String(error.message || `HTTP ${estado}`);
  const detalles = Array.isArray(error.details) ? error.details : [];
  const motivo = detalles.map((d) => d.reason).find(Boolean) || '';

  if (estado === 401 || estado === 403 || motivo === 'API_KEY_INVALID' || /api key (not valid|expired)|API_KEY_INVALID/i.test(mensaje)) {
    return new GeminiError('clave', `Google no acepta la clave: ${mensaje}`);
  }
  if (estado === 404) return new GeminiError('modelo', mensaje);
  if (estado === 429) {
    const violaciones = detalles.flatMap((d) => d.violations || []);
    const diario = violaciones.some((v) => /PerDay/i.test(v.quotaId || '') || String(v.quotaValue) === '0') || /per day|limit: 0\b/i.test(mensaje);
    if (diario) return new GeminiError('cupo-dia', mensaje);
    const retraso = detalles.map((d) => d.retryDelay).find(Boolean);
    const segundos = retraso ? parseFloat(retraso) : 30;
    return new GeminiError('cupo-minuto', mensaje, { esperaMs: Math.min(120, Math.max(1, segundos + 1)) * 1000 });
  }
  if (estado >= 500) return new GeminiError('saturado', mensaje);
  if (/location is not supported/i.test(mensaje)) return new GeminiError('clave', 'Google no permite la capa gratuita desde esta ubicación con esta clave.');
  return new GeminiError('peticion', mensaje);
}

/** Saca el JSON de la respuesta; si llegó cortada, recupera las preguntas completas. */
function leerJson(texto) {
  const limpio = texto.trim().replace(/^```(json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(limpio);
  } catch (e) {
    const inicio = limpio.indexOf('[');
    if (inicio === -1) return null;
    const objetos = [];
    let nivel = 0;
    let desde = -1;
    let enCadena = false;
    for (let i = inicio + 1; i < limpio.length; i++) {
      const c = limpio[i];
      if (enCadena) {
        if (c === '\\') i++;
        else if (c === '"') enCadena = false;
      } else if (c === '"') enCadena = true;
      else if (c === '{') {
        if (nivel === 0) desde = i;
        nivel++;
      } else if (c === '}') {
        nivel--;
        if (nivel === 0) {
          try {
            objetos.push(JSON.parse(limpio.slice(desde, i + 1)));
          } catch (err) {
            /* objeto estropeado */
          }
        }
      }
    }
    return objetos.length ? { preguntas: objetos, paginas: objetos } : null;
  }
}

const dormirReal = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal && signal.aborted) return reject(new GeminiError('cancelado', 'Cancelado.'));
    const parar = () => {
      clearTimeout(t);
      reject(new GeminiError('cancelado', 'Cancelado.'));
    };
    const t = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', parar);
      resolve();
    }, ms);
    if (signal) signal.addEventListener('abort', parar, { once: true });
  });

class ClienteGemini {
  /**
   * @param {object} o
   * @param {() => string} o.clave
   * @param {() => object} o.ajustes  devuelve {modelo, agotados}
   * @param {(cambios:object) => void} o.guardarAjustes
   */
  constructor({ clave, ajustes, guardarAjustes, base = BASE, fetchImpl = fetch, dormir = dormirReal, pausaMs = 12500, plazoMs = 300000 }) {
    Object.assign(this, { clave, ajustes, guardarAjustes, base, fetchImpl, dormir, pausaMs, plazoMs });
    this.ultimaPeticion = 0;
    this.noDisponibles = new Set();
  }

  /** Modelos que se pueden probar ahora, por orden. */
  candidatos() {
    const { modelo, agotados = {} } = this.ajustes();
    const orden = modelo && modelo !== 'auto' ? [modelo, ...MODELOS.filter((m) => m !== modelo)] : MODELOS;
    const ahora = Date.now();
    return orden.filter((m) => !this.noDisponibles.has(m) && !(agotados[m] > ahora));
  }

  _agotar(modelo) {
    const agotados = { ...(this.ajustes().agotados || {}) };
    agotados[modelo] = Date.now() + msHastaReposicion();
    this.guardarAjustes({ agotados });
  }

  async _pedir(url, opciones, signal) {
    const control = new AbortController();
    const parar = () => control.abort();
    if (signal) signal.addEventListener('abort', parar, { once: true });
    const plazo = setTimeout(parar, this.plazoMs);
    try {
      const r = await this.fetchImpl(url, { ...opciones, signal: control.signal });
      const cuerpo = await r.json().catch(() => null);
      if (!r.ok) throw clasificar(r.status, cuerpo);
      return cuerpo;
    } catch (e) {
      if (e instanceof GeminiError) throw e;
      if (signal && signal.aborted) throw new GeminiError('cancelado', 'Cancelado.');
      throw new GeminiError('red', control.signal.aborted ? 'Gemini ha tardado demasiado en contestar.' : 'No hay conexión con Google. Revisa internet.');
    } finally {
      clearTimeout(plazo);
      if (signal) signal.removeEventListener('abort', parar);
    }
  }

  /** Comprueba la clave sin gastar cupo y dice qué modelos gratuitos puede usar. */
  async probarClave(clave = this.clave()) {
    if (!clave) throw new GeminiError('clave', 'Falta la clave de Gemini.');
    const r = await this._pedir(`${this.base}/models?pageSize=200`, { headers: { 'x-goog-api-key': clave } });
    const nombres = new Set((r.models || []).map((m) => String(m.name || '').replace(/^models\//, '')));
    this.noDisponibles = new Set();
    return MODELOS.filter((m) => nombres.has(m));
  }

  /**
   * Pide una respuesta en JSON. Reintenta, espera y cambia de modelo según haga falta.
   * @returns {Promise<{datos:object, modelo:string, motivoFin:string}>}
   */
  async generar({ partes, esquema, signal, alEsperar }) {
    const clave = this.clave();
    if (!clave) throw new GeminiError('clave', 'Falta la clave de Gemini. Ponla en la rueda dentada ⚙.');
    let sinEsquema = false;
    const fallosPorModelo = new Map();
    const saltados = new Set();
    let ultimoError = null;

    for (let intento = 0; intento < 30; intento++) {
      const modelo = this.candidatos().find((m) => !saltados.has(m));
      if (!modelo) break;

      const falta = this.ultimaPeticion + this.pausaMs - Date.now();
      if (falta > 0) await this.dormir(falta, signal);
      this.ultimaPeticion = Date.now();

      const generationConfig = { responseMimeType: 'application/json' };
      if (!sinEsquema && esquema) generationConfig.responseJsonSchema = esquema;
      try {
        const r = await this._pedir(
          `${this.base}/models/${encodeURIComponent(modelo)}:generateContent`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-goog-api-key': clave },
            body: JSON.stringify({ contents: [{ role: 'user', parts: partes }], generationConfig }),
          },
          signal
        );
        const candidato = (r.candidates || [])[0];
        const motivoFin = (candidato && candidato.finishReason) || (r.promptFeedback && r.promptFeedback.blockReason) || '';
        const texto = ((candidato && candidato.content && candidato.content.parts) || [])
          .filter((p) => !p.thought && typeof p.text === 'string')
          .map((p) => p.text)
          .join('');
        const datos = texto ? leerJson(texto) : null;
        if (!datos) throw new GeminiError('respuesta', `Gemini no ha devuelto preguntas (${motivoFin || 'respuesta vacía'}).`, { motivoFin, modelo });
        return { datos, modelo, motivoFin };
      } catch (e) {
        if (!(e instanceof GeminiError)) throw e;
        ultimoError = e;
        if (e.tipo === 'modelo') this.noDisponibles.add(modelo);
        else if (e.tipo === 'cupo-dia') this._agotar(modelo);
        else if (e.tipo === 'cupo-minuto') {
          const n = (fallosPorModelo.get(modelo) || 0) + 1;
          fallosPorModelo.set(modelo, n);
          if (n > 3) saltados.add(modelo);
          else {
            if (alEsperar) alEsperar(e.esperaMs, modelo);
            await this.dormir(e.esperaMs, signal);
          }
        } else if (e.tipo === 'saturado' || e.tipo === 'red') {
          const n = (fallosPorModelo.get(modelo) || 0) + 1;
          fallosPorModelo.set(modelo, n);
          if (n > 1) {
            if (e.tipo === 'red') throw e;
            saltados.add(modelo);
          } else {
            if (alEsperar) alEsperar(8000, modelo);
            await this.dormir(Math.min(8000, this.pausaMs || 0), signal);
          }
        } else if (e.tipo === 'peticion' && !sinEsquema && /schema|responseJsonSchema|Unknown name/i.test(e.message)) {
          sinEsquema = true;
        } else {
          throw e;
        }
      }
    }

    if (ultimoError && ultimoError.tipo !== 'cupo-dia' && ultimoError.tipo !== 'modelo' && this.candidatos().length) throw ultimoError;
    if (MODELOS.every((m) => this.noDisponibles.has(m))) {
      this.noDisponibles.clear();
      throw new GeminiError('modelo', 'Tu clave no tiene acceso a ninguno de los modelos gratuitos que conoce el programa.');
    }
    throw new GeminiError('cupo-dia', 'Se ha agotado el cupo gratuito de hoy. Vuelve a pulsar «Continuar» mañana: lo ya creado está guardado.');
  }
}

module.exports = { ClienteGemini, GeminiError, MODELOS, BASE, clasificar, leerJson, msHastaReposicion };
