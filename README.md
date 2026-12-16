# TestTemarios

Programa de Windows que convierte un temario en PDF en tests tipo oposición: 4 respuestas y solo una verdadera,
tests por tema y simulacros de todo el temario, con historial y repaso de los fallos (como en una autoescuela).

## Cómo se usa

1. Abre **TestTemarios**. Hasta que pongas tu clave gratuita de Gemini, todo está bloqueado 🔒 salvo el hueco para ponerla.
2. Pulsa **Conseguir clave** (abre <https://aistudio.google.com/apikey>), crea una clave **en un proyecto sin facturación**, cópiala, pégala y pulsa **Guardar y desbloquear**. Solo se hace una vez (después se cambia o se borra desde la rueda ⚙).
3. **＋ Nuevo temario**: elige el PDF (o arrástralo a la ventana). Puede ser uno con todo el temario o varios, uno por tema.
4. Revisa los temas encontrados (puedes cambiar títulos, desmarcar, unir o dividir) y pulsa **Guardar temario**.
5. Las preguntas se crean en ese momento. Mientras tanto se puede usar el programa.
6. **Hacer test** en cada tema (modo práctica o examen), **Simulacro de examen** de todo el temario y **Repasar mis fallos**.

## Exportar e importar

- **⬇ Exportar temario** (barra de la izquierda, o **⬇ Exportar** dentro de un temario) guarda en un archivo `.testtemario` el temario con sus preguntas y respuestas.
- **⬆ Importar temario** (barra de la izquierda, o arrastrando el archivo) lo recupera en este o en otro PC, sin volver
  a llamar a Gemini (aunque en ese PC también hace falta una clave para desbloquear el programa). Nunca pisa un temario que ya tengas.

El archivo no lleva tu clave ni tu historial de tests. Sí lleva el texto del temario: compártelo solo si puedes hacerlo.

## Las preguntas se crean una sola vez

Cada pregunta, con sus respuestas, explicación y cita del temario, **se guarda en el PC**. Hacer, repetir y repasar
tests no usa Gemini, no gasta cupo y funciona sin internet. Solo se llama a Gemini al crear las preguntas de un tema
nuevo, al pulsar **＋ Más preguntas** y al transcribir páginas escaneadas.

Antes de guardar una pregunta se comprueba que la frase que cita está de verdad en el temario y que las 4 opciones
son distintas. Aun así, la escribe una IA: si ves una mal planteada, en el repaso hay un enlace para quitarla.

## Cupo gratuito

- Cada petición cubre unas 8–10 páginas y devuelve unas 30 preguntas.
- Google limita las peticiones por minuto y por día, **por modelo**. En los modelos Flash gratuitos eran unas 20 al día
  (noviembre de 2026); las cifras de tu cuenta se ven en Google AI Studio.
- Cuando un modelo se agota, el programa pasa solo al siguiente. Si se agotan todos, lo creado queda guardado y
  **Continuar** sigue otro día donde se quedó.

## Privacidad

El texto del temario se envía a Google para crear las preguntas. Según las
[condiciones de la API de Gemini](https://aistudio.google.com/docs/terms), en el Espacio Económico Europeo, Suiza y
Reino Unido no se usa para mejorar sus productos, tampoco en la capa gratuita. Las mismas condiciones dicen que una
aplicación que se ofrezca a usuarios de esas zonas debe usar el servicio de pago: este programa está pensado para uso
personal, con la clave de cada uno.

La clave se guarda cifrada con tu cuenta de Windows. Temarios, preguntas e historial están en `%APPDATA%\TestTemarios`
y no salen de tu PC (salvo lo que se envía a Gemini al crear preguntas). Ningún PDF ni dato tuyo va en este repositorio.

## Configuración (⚙)

8 combinaciones de color (las de IntCom), 3 tamaños de letra, clave y modelo de Gemini, cantidad de preguntas por tema,
cuántos fallos restan un acierto (por defecto 3), nota de aprobado, preguntas y minutos del simulacro.

## Fases

✅ = comprobado por el usuario · 🟡 = hecho y probado en desarrollo, pendiente de que lo compruebe · ⬜ = pendiente

| Fase | Qué | Estado |
|---|---|---|
| F1 | Añadir PDF y separar los temas (varios PDF, arrastrar, revisar) | 🟡 |
| F2 | Guardar y borrar temarios | 🟡 |
| F3 | Crear preguntas con Gemini gratis y guardarlas para siempre | 🟡 (con un Gemini simulado) |
| F4 | Test por temas (práctica y examen) | 🟡 |
| F5 | Simulacro de todo el temario (tiempo y penalización) | 🟡 |
| F6 | Historial, repetir tests y repaso de fallos | 🟡 |
| F7 | Rueda dentada: colores de IntCom y tamaño de letra | 🟡 |
| F8 | PDF escaneados (transcripción con Gemini) | 🟡 (con un Gemini simulado) |
| F9 | Instalador con acceso directo | 🟡 |
| F10 | Exportar e importar temarios con sus preguntas | 🟡 |
| F11 | Prueba real con tu clave y tu temario | ⬜ |
| F12 | Aspecto de los tests: pregunta enmarcada y respuestas A, B, C, D en bloques del color elegido | ✅ |
| F13 | Programa bloqueado hasta añadir la clave de Gemini | 🟡 |

## Desarrollo

```powershell
npm install
```

```powershell
npm start
```

- `npm test` — lógica (temas, preguntas, corrección, cupos, PDF) sin ventana.
- `npm run e2e` — recorre el programa con la ventana real y un Gemini de mentira, sin claves ni internet.
  `-- --out carpeta` guarda capturas y `-- --exe ruta` prueba el programa ya empaquetado.
- `npm run icono`, `npm run empaquetar`, `npm run instalar`.

Con Electron 45 puede hacer falta `node node_modules/electron/install.js` después de `npm install`.
