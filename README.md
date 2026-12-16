# TestTemarios

Programa de Windows para preparar oposiciones con tests tipo autoescuela: 4 respuestas y solo una verdadera, tests por
tema y un examen general de todo el temario, con historial y repaso de los fallos.

Las preguntas las prepara **la IA que tú quieras** a partir del PDF del temario; el programa las importa una vez y las
guarda. No usa ninguna clave, y para hacer tests no necesita internet.

## Cómo se usa

1. **¿Cómo crear preguntas de un temario?** (arriba, junto a la rueda ⚙; también **＋ Nuevo temario**) abre la guía paso
   a paso. Pulsa **Copiar el mensaje**.
2. En tu IA (una que admita adjuntar PDF) adjunta el temario, pega el mensaje y envía. Descarga el archivo
   `.json` que te entregue. El mensaje le pide **todas las preguntas que dé de sí cada tema**, sin número fijo. Si el
   temario es largo, te dará varios archivos (uno o más por tema).
3. En el paso 5 de la guía, **Importar el archivo** (o arrastra el archivo a la ventana). Aparecen los temas y sus tests.

Si importas otro archivo con el mismo nombre de temario, el programa dice cuántas preguntas y temas nuevos trae y
pregunta antes de añadirlos. Lo repetido no entra. Para pedirle más preguntas de un temario que ya tienes, en
la guía elige **Más preguntas para «…»** antes de copiar el mensaje.

## Cómo sabe el programa cuál es la respuesta verdadera

El archivo lo dice, pregunta a pregunta:

```json
{
  "formato": "testtemarios-preguntas",
  "temario": "Auxiliar de biblioteca",
  "temas": [
    {
      "numero": 1,
      "titulo": "El reglamento",
      "preguntas": [
        {
          "enunciado": "¿Cuál es el plazo ordinario del préstamo?",
          "correcta": "Veintiún días naturales",
          "incorrectas": ["Quince días", "Un mes", "Diez días hábiles"],
          "explicacion": "Lo fija el reglamento.",
          "cita": "plazo ordinario de veintiún días naturales",
          "pagina": 3
        }
      ]
    }
  ]
}
```

`correcta` es la única verdadera y `incorrectas` son las tres falsas. En cada test las cuatro se barajan en A, B, C y D.
`explicacion`, `cita` y `pagina` se enseñan al repasar.

El programa deja fuera las preguntas mal hechas (sin 4 opciones distintas, o con «todas las anteriores») y dice cuántas.
Lo que no puede comprobar es si la respuesta es cierta: la escribe una IA. Si ves una mal, en el repaso hay un enlace
para quitarla.

## Los tests

- Cada tema tiene sus **Test 1, Test 2, Test 3…** de **50 preguntas como máximo**, que entre todos recorren el tema
  entero sin repetir ninguna (el último lleva las que queden). De un tema corto sale un solo test y de uno largo,
  muchos. Cada tema guarda su historial.
- El **Tema final · Examen general** son **100 preguntas como máximo** de todos los temas, a partes iguales y sorteadas
  cada vez. Tiene su propio historial.
- **Repasar mis fallos** junta lo fallado, de 50 en 50.
- En cada test se elige **Práctica** (corrige al momento) o **Examen** (corrige al final).

## Exportar e importar

- **⬇ Exportar temario**: eliges el temario y dónde guardarlo. Sale un `.zip` con sus temas, preguntas y respuestas,
  sin tu historial.
- Para recuperarlo en este o en otro PC: paso 5 de la guía, o arrastra el `.zip` a la ventana. Si ya existe (mismas preguntas o mismo nombre), avisa y no lo
  duplica.

## Privacidad

El programa no envía nada por internet. El PDF lo adjuntas tú en la IA que elijas, con las condiciones de esa cuenta.
Temarios, preguntas e historial se guardan en `%APPDATA%\TestTemarios`. Ningún PDF ni dato tuyo va en este repositorio.

## Configuración (⚙)

8 combinaciones de color (las de IntCom), 3 tamaños de letra, preguntas de cada test de un tema (hasta 50), preguntas
(hasta 100) y minutos del examen general, cuántos fallos restan un acierto (por defecto 3) y nota de aprobado.

## Fases

✅ = comprobado por el usuario · 🟡 = hecho y probado en desarrollo, pendiente de que lo compruebe · ⬜ = pendiente ·
➖ = retirada

| Fase | Qué | Estado |
|---|---|---|
| F1 | Añadir PDF y separar los temas dentro del programa | ➖ (el PDF ahora va a la IA) |
| F2 | Guardar y borrar temarios (preguntando antes) | ✅ |
| F3 | Crear preguntas con Gemini | ➖ |
| F4 | Varios tests de hasta 50 preguntas por tema (práctica y examen) | 🟡 |
| F5 | Examen general de hasta 100 preguntas, sorteadas y a partes iguales | ✅ |
| F6 | Historial, repetir tests y repaso de fallos | ✅ |
| F7 | Rueda dentada: colores de IntCom y tamaño de letra | ✅ |
| F8 | PDF escaneados con Gemini | ➖ |
| F9 | Instalador con acceso directo | ✅ |
| F10 | Exportar e importar temarios en `.zip`, sin duplicados | ✅ |
| F11 | Prueba real con tu IA y tu temario | ✅ |
| F12 | Aspecto de los tests: pregunta enmarcada y respuestas A, B, C, D del color elegido | ✅ |
| F13 | Bloqueo hasta añadir la clave de Gemini | ➖ |
| F14 | Botón «Crear preguntas» | ➖ |
| F15 | Barra de progreso de la creación | ➖ |
| F16 | Historial por tema y examen general con el suyo | ✅ |
| F17 | Preguntas hechas por una IA e importadas; sin claves y todo desbloqueado | ✅ |

## Desarrollo

```powershell
npm install
```

```powershell
npm start
```

- `npm test` — lógica (importar, tests, corrección, exportar) sin ventana.
- `npm run e2e` — recorre el programa con la ventana real y archivos de preguntas inventados.
  `-- --out carpeta` guarda capturas y `-- --exe ruta` prueba el programa ya empaquetado.
- `npm run icono`, `npm run empaquetar`, `npm run instalar`.

Con Electron 45 puede hacer falta `node node_modules/electron/install.js` después de `npm install`.
