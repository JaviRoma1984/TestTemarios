'use strict';
/* Lo que se le pega a la IA junto al PDF para que devuelva las preguntas en el formato del programa. */

const FORMATO = `{
  "formato": "testtemarios-preguntas",
  "temario": "Nombre del temario",
  "temas": [
    {
      "numero": 1,
      "titulo": "Título del tema",
      "preguntas": [
        {
          "enunciado": "¿…?",
          "correcta": "la única respuesta verdadera",
          "incorrectas": ["falsa 1", "falsa 2", "falsa 3"],
          "explicacion": "por qué es la correcta",
          "cita": "frase copiada del PDF",
          "pagina": 1
        }
      ]
    }
  ]
}`;

/**
 * @param {object} o
 * @param {number} o.porTest preguntas de cada test de un tema
 * @param {{nombre:string, temas:{numero:number, titulo:string, preguntas:number}[]}} [o.temario] para ampliar uno que ya se tiene
 */
function instrucciones({ porTest = 50, temario = null } = {}) {
  let texto = `Estoy preparando una oposición con el programa TestTemarios. Te adjunto el PDF de mi temario: prepara preguntas tipo test y guárdalas en un archivo .json en el Escritorio de mi ordenador. Si no puedes guardar archivos en mi ordenador, dame el archivo para descargar y lo guardaré yo en el Escritorio.

CÓMO HACERLO
1. Respeta los temas del temario, con su número y su título.
2. De cada tema cubre todo el contenido, apartado por apartado: definiciones, plazos, órganos, competencias, excepciones, cifras, fechas y enumeraciones. Prepara al menos ${porTest} preguntas por tema (si es tan corto que no da para tantas, las que dé), y más si el tema da para ello, mejor en grupos de ${porTest}: el programa hace tests de ${porTest} como máximo. No repitas preguntas ni rellenes con datos que no estén en el PDF.
3. Cada pregunta tiene 4 opciones y solo una es verdadera: «correcta» y 3 «incorrectas», falsas pero creíbles y de longitud parecida.
4. No uses «todas las anteriores» ni «ninguna de las anteriores», ni menciones letras u orden de las opciones: el programa las baraja.
5. Usa solo la información del PDF. «cita» es una frase copiada literalmente del PDF que demuestra la respuesta y «pagina» la página donde está. «explicacion», una o dos frases.
6. Antes de entregar, revisa cada pregunta contra el PDF: que la correcta lo sea y que ninguna de las falsas pueda serlo también.

FORMATO DEL ARCHIVO (JSON válido, sin comentarios)
${FORMATO}

SI EL TEMARIO ES LARGO
No lo hagas todo de golpe: haz un archivo por tema (tema-1.json, tema-2.json…), con el mismo nombre en «temario» en todos, guárdalo en el Escritorio y pregúntame si sigues con el siguiente. El programa los va sumando.
`;
  if (temario) {
    texto += `
YA TENGO PARTE HECHA
Usa exactamente este nombre en «temario»: ${temario.nombre}
Mantén estos números de tema (entre paréntesis, las preguntas que ya tengo de cada uno; haz preguntas nuevas, de datos que falten):
${temario.temas.map((t) => `- ${t.numero}. ${t.titulo} (${t.preguntas})`).join('\n')}
`;
  }
  return texto;
}

module.exports = { instrucciones, FORMATO };
