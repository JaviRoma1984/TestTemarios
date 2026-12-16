'use strict';
/* PDF de prueba (inventado) y un Gemini de mentira que responde en local. */
const fs = require('fs');
const http = require('http');
const { PDFDocument, StandardFonts } = require('pdf-lib');

const DATOS = [
  {
    titulo: 'EL REGLAMENTO DE LA BIBLIOTECA',
    frases: [
      'El préstamo de libros tiene un plazo ordinario de veintiún días naturales desde su entrega.',
      'La renovación del préstamo puede solicitarse como máximo dos veces seguidas por el mismo usuario.',
      'El carné de usuario es personal, intransferible y gratuito para todos los vecinos empadronados.',
      'La sala de estudio permanece abierta de lunes a sábado en horario de mañana y tarde.',
      'El director de la biblioteca aprueba cada año la memoria de actividades antes del mes de marzo.',
      'La sanción por retraso consiste en un día sin préstamo por cada día de demora acumulado.',
    ],
  },
  {
    titulo: 'EL ARCHIVO MUNICIPAL',
    frases: [
      'El archivo municipal depende orgánicamente de la secretaría general del ayuntamiento.',
      'La consulta de documentos originales exige una solicitud previa presentada por registro.',
      'Los expedientes cerrados se transfieren al archivo central al cabo de cinco años.',
      'La comisión de valoración propone la eliminación de series documentales repetidas.',
      'El archivero levanta acta de cada transferencia de documentos recibida en el depósito.',
      'La temperatura del depósito debe mantenerse estable entre dieciséis y veinte grados.',
    ],
  },
  {
    titulo: 'ATENCIÓN AL CIUDADANO',
    frases: [
      'La oficina de atención al ciudadano expide copias auténticas de los documentos presentados.',
      'Las quejas y sugerencias se contestan en un plazo máximo de quince días hábiles.',
      'El horario de atención presencial comienza a las nueve y termina a las catorce horas.',
      'La cita previa puede pedirse por teléfono, por internet o en el propio mostrador.',
      'El registro electrónico admite solicitudes todos los días del año a cualquier hora.',
      'El personal informador no puede resolver recursos ni adoptar actos administrativos.',
    ],
  },
];

/** Páginas del temario de prueba: un índice y luego cada tema en sus páginas, con cabecera y número de página. */
function paginasDeEjemplo() {
  const paginas = [['ÍNDICE', ...DATOS.map((t, i) => `Tema ${i + 1}. ${t.titulo} ........ ${i * 2 + 2}`)]];
  DATOS.forEach((t, i) => {
    paginas.push([`TEMA ${i + 1}. ${t.titulo}`, ...t.frases.slice(0, 3)]);
    paginas.push(t.frases.slice(3));
  });
  return paginas.map((lineas, i) => ['Academia de Prueba — Oposiciones', ...lineas, `Página ${i + 1}`]);
}

async function crearPdf(ruta, paginas = paginasDeEjemplo()) {
  const doc = await PDFDocument.create();
  const fuente = await doc.embedFont(StandardFonts.Helvetica);
  for (const lineas of paginas) {
    const pagina = doc.addPage([595, 842]);
    lineas.forEach((texto, i) => {
      const esCabecera = i === 0;
      const esPie = i === lineas.length - 1;
      const y = esCabecera ? 800 : esPie ? 40 : 760 - (i - 1) * 24;
      pagina.drawText(texto, { x: 50, y, size: 11, font: fuente });
    });
  }
  fs.writeFileSync(ruta, await doc.save());
  return ruta;
}

/** Preguntas inventadas a partir de las frases del trozo que viaja en la petición. */
function responderPreguntas(prompt) {
  const n = Number((/Redacta (\d+) preguntas/.exec(prompt) || [])[1] || 3);
  const texto = prompt.slice(prompt.indexOf('<<<') + 3, prompt.lastIndexOf('>>>'));
  const ya = new Set((prompt.match(/^- ¿Qué dice el temario sobre «.+»\?$/gm) || []).map((l) => l.slice(2)));
  const preguntas = [];
  let pagina = 1;
  for (const linea of texto.split('\n')) {
    const marca = /^\[Página (\d+)\]$/.exec(linea.trim());
    if (marca) pagina = Number(marca[1]);
    if (!/\.$/.test(linea) || linea.length < 40 || preguntas.length >= n) continue;
    const palabras = linea.split(' ');
    const enunciado = `¿Qué dice el temario sobre «${palabras.slice(0, 5).join(' ')}»?`;
    if (ya.has(enunciado)) continue;
    preguntas.push({
      enunciado,
      correcta: `${palabras.slice(5).join(' ')}`.replace(/\.$/, ''),
      incorrectas: [`No se regula en ningún caso (${preguntas.length + 1})`, `Corresponde al pleno municipal (${preguntas.length + 1})`, `Tiene un plazo de tres meses (${preguntas.length + 1})`],
      explicacion: `El temario indica: ${linea}`,
      cita: linea,
      pagina,
    });
  }
  return { preguntas };
}

/**
 * @param {{alPedir?: (info:{modelo:string, cuerpo:object, n:number}) => (null|{estado:number, cuerpo:object})}} [opciones]
 */
function geminiFalso({ alPedir } = {}) {
  const peticiones = [];
  const servidor = http.createServer((req, res) => {
    let datos = '';
    req.on('data', (c) => (datos += c));
    req.on('end', () => {
      const enviar = (estado, cuerpo) => {
        res.writeHead(estado, { 'content-type': 'application/json' });
        res.end(JSON.stringify(cuerpo));
      };
      if (!/^clave-de-prueba/.test(req.headers['x-goog-api-key'] || '')) {
        return enviar(400, { error: { message: 'API key not valid. Please pass a valid API key.', details: [{ reason: 'API_KEY_INVALID' }] } });
      }
      if (req.method === 'GET') {
        return enviar(200, { models: ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'].map((m) => ({ name: `models/${m}` })) });
      }
      const modelo = /models\/([^:]+):generateContent/.exec(req.url)[1];
      const cuerpo = JSON.parse(datos);
      peticiones.push({ modelo, cuerpo });
      const especial = alPedir && alPedir({ modelo, cuerpo, n: peticiones.length });
      if (especial) return enviar(especial.estado, especial.cuerpo);
      const prompt = cuerpo.contents[0].parts.map((p) => p.text || '').join('');
      const adjunto = cuerpo.contents[0].parts.find((p) => p.inlineData);
      if (adjunto) {
        // «Transcripción»: cada página escaneada se convierte en un tema de prueba.
        const n = Number((/de las (\d+) páginas/.exec(prompt) || [])[1] || 1);
        const paginas = Array.from({ length: n }, (_, i) => ({
          numero: i + 1,
          texto: [`TEMA ${i + 1}. ${DATOS[i % DATOS.length].titulo}`, ...DATOS[i % DATOS.length].frases].join('\n'),
        }));
        return enviar(200, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ paginas }) }] } }] });
      }
      enviar(200, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(responderPreguntas(prompt)) }] } }] });
    });
  });
  return new Promise((resolve) => {
    servidor.listen(0, '127.0.0.1', () => {
      resolve({ url: `http://127.0.0.1:${servidor.address().port}/v1beta`, peticiones, cerrar: () => servidor.close() });
    });
  });
}

module.exports = { DATOS, paginasDeEjemplo, crearPdf, geminiFalso, responderPreguntas };
