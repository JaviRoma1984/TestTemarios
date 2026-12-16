'use strict';
/* Archivos de preguntas inventados, como los que entrega Claude. */
const fs = require('fs');

const TITULOS = ['El reglamento de la biblioteca', 'El archivo municipal', 'Atención al ciudadano', 'El registro'];

/** La respuesta verdadera empieza por «Correcta», para que las pruebas sepan cuál es. */
const pregunta = (tema, n) => ({
  enunciado: `¿Pregunta ${n} del tema ${tema}?`,
  correcta: `Correcta ${tema}-${n}`,
  incorrectas: [`Falsa uno ${tema}-${n}`, `Falsa dos ${tema}-${n}`, `Falsa tres ${tema}-${n}`],
  explicacion: `Lo dice el apartado ${n}.`,
  cita: `frase del temario que demuestra la respuesta ${tema}-${n}`,
  pagina: tema,
});

/**
 * @param {Object<number, number|[number, number]>} temas número de tema → cuántas preguntas, o [desde, hasta]
 */
function deClaude(temas, temario = 'Auxiliar de biblioteca') {
  return {
    formato: 'testtemarios-preguntas',
    temario,
    temas: Object.entries(temas).map(([numero, cuantas]) => {
      const [desde, hasta] = Array.isArray(cuantas) ? cuantas : [1, cuantas];
      return {
        numero: Number(numero),
        titulo: TITULOS[numero - 1] || `Tema ${numero}`,
        preguntas: Array.from({ length: hasta - desde + 1 }, (_, i) => pregunta(Number(numero), desde + i)),
      };
    }),
  };
}

function escribir(ruta, datos) {
  fs.writeFileSync(ruta, typeof datos === 'string' ? datos : JSON.stringify(datos, null, 2), 'utf8');
  return ruta;
}

module.exports = { deClaude, escribir, pregunta, TITULOS };
