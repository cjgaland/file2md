# Estado del proyecto — File2MD (v1.2.2) · actualizado 2026-11-28

## Visión y alcance
PWA personal de Carlos J. Galán Doval que convierte documentos (PDF, Word .docx/.doc, Google Docs pegado, ODT/ODS, RTF, PowerPoint, Excel, HTML, TXT/MD, CSV, fotos con OCR) a Markdown limpio para usarlo en Proyectos de Claude, ahorrando tokens y evitando errores de lectura.
Todo ocurre **en el navegador**: ningún documento se sube ni se guarda (solo opciones y tema en localStorage).
Publicada en https://cjgaland.github.io/file2md/ · repositorio público `cjgaland/file2md` · etiquetas v1.0.0, v1.1.0, v1.2.0, v1.2.1 y v1.2.2.

## Arquitectura y relaciones con otros proyectos
- HTML + CSS + JS sin frameworks ni compilación. Módulos clásicos que cuelgan de `window.F2M` (ver `CLAUDE.md`).
- Conversores en `js/conversores/` con contrato `{ markdown, avisos, meta }`; despachador `conversor.js` (firma del archivo → extensión).
- Motor PDF propio: `pdf-lineas.js` (líneas, márgenes, dos columnas) + `pdf-bloques.js` (títulos, listas, tablas, párrafos); OCR con Tesseract en `ocr.js`.
- Interfaz: `app.js` (estado y eventos), `interfaz.js`, `vistas.js` (editor con color, original, a la par), `panel-claude.js`, `calidad.js` (semáforo), `acciones.js` (copiar, descargar, zip, unir, dividir, cabecera), `portada.js`, `movil.js`, `compartido.js` + `sw.js` (share_target).
- Librerías locales en `vendor/` (pdf.js, mammoth, turndown, marked, tesseract.js).
- Anonimización (v1.2): `anonimizar-nombres.js`, `anonimizar-reglas.js`, `anonimizar-tablas.js`, `anonimizar-detector.js`, `anonimizar-marcas.js` (lógica pura, probada en Node) + `anonimizar-revision.js` (cuadro `#dlg-anon`) y `anonimizar-panel.js` (estado por documento, deshacer, aviso `#dlg-aviso-datos` antes de copiar/descargar). Ver `CLAUDE.md`.
- Relación con el **Anonimizador RGPD** (`cjgaland/anonimizador-rgpd-web`): su detector de texto del motor Word está **portado** (copia adaptada, MIT, mismo autor) en `anonimizar-reglas.js`/`anonimizar-detector.js`; si se mejora uno, portar al otro. File2MD sigue enlazándolo para conservar el formato del original, Excel por columnas, datos ficticios y tabla de correspondencia cifrada.

## Decisiones tomadas
| Fecha | Decisión | Motivo |
|---|---|---|
| 2026-11-28 | Conversión 100 % en el navegador en vez de Docling + servidor Python (propuesta de Gemini) | Funciona en Mac, PC corporativo, iPhone y Android; privacidad; Docling exige Python ≥ 3.10 y el Mac tiene 3.9 |
| 2026-11-28 | App **personal** (correo de sugerencias cjgaland@gmail.com, sin logotipos SAS) | Utilidad general; fácil de cambiar si pasa a profesional |
| 2026-11-28 | Librerías en `vendor/`, sin CDN | Sin conexión y redes corporativas que bloquean CDN |
| 2026-11-28 | Service worker con caché **por versión** y actualización solo al pulsar «Actualizar» | Nunca mezclar archivos de dos versiones |
| 2026-11-28 | No usar la API de Anthropic para contar tokens, ni Google Drive, ni historial guardado | Obligarían a enviar o guardar documentos (privacidad) |
| 2026-11-28 | Anonimización integrada aplazada («de momento no») | Decisión de Carlos al aprobar la v1.1 |
| 2026-11-28 | Anonimización integrada (v1.2): detector **portado** del Anonimizador RGPD, sin enlazarlo en tiempo de ejecución | Es otra web con CDN (la CSP de File2MD lo impide) y trabaja con archivos, no con texto |
| 2026-11-28 | Marcas entre corchetes (`[PACIENTE 1]`, `[DNI]`…), no datos ficticios; personas siempre numeradas, el resto desde el 2º valor; diccionario de marcas **de sesión y solo en memoria** | Claude sabe que ahí había un dato; coherencia al unir documentos |
| 2026-11-28 | Revisión obligatoria antes de aplicar. Por defecto: todo marcado (profesionales incluidos, con casilla de grupo), salvo «otras fechas» y datos indirectos (edad ≥ 90, localidad/centro, profesión) | Decisión de Carlos + revisión sanitaria (no perder cronología ni valor clínico) |
| 2026-11-28 | Aviso antes de copiar/descargar/compartir/unir/dividir si quedan identificadores, contacto o personas no profesionales sin revisar; una vez por texto (vuelve si se edita) | Decisión de Carlos + revisión sanitaria |
| 2026-11-28 | Se presenta como **seudonimización** (RGPD art. 4.5, cdo. 26) con mención al DPD del SAS; botones siguen llamándose «Anonimizar…» | Revisión sanitaria; renombrar botones queda a criterio de Carlos |
| 2026-11-28 | No se calcula la edad a partir de la fecha de nacimiento | Con la fecha actual, un informe antiguo daría una edad errónea (riesgo clínico) |
| 2026-11-28 | En la app instalada en iPhone/iPad, manual e historial en un cuadro dentro de la app (`visor-ayuda.js`, iframe con `frame-src 'self'`) y descargas por «Compartir» | iOS abre los enlaces internos dentro de la app sin botón para volver (v1.2.1 con `target=_blank` no bastó) |

## Secciones / sesiones dependientes
| Sección | Estado | Ficheros principales | Última sesión | Pendiente |
|---|---|---|---|---|
| Motor de conversión | Hecho (v1.0) | `js/conversores/*` | Hub 2026-11-28 | Tablas con celdas centradas en vertical; palabras partidas en columnas estrechas |
| Interfaz y PWA | Hecho (v1.1) | `index.html`, `css/*`, `js/*.js`, `sw.js` | Hub 2026-11-28 | Ver «Pendientes menores» |
| Anonimización integrada | Hecho (v1.2) | `js/anonimizar-*.js`, `css/anonimizar.css`, `tests/anonimizar.test.js` | Dependiente 2026-11-28 | Ver «Pendientes de la anonimización» |
| Manual y documentación | Hecho (v1.1) | `docs/manual.html`, `docs/manual.pdf`, `docs/CHANGELOG.md`, `README.md` | Hub 2026-11-28 | Actualizar en cada versión |

### Pendientes de la anonimización (v1.2, propuestos, no hechos)
- «Reponer los datos en la respuesta de Claude» (pegar la respuesta con [PACIENTE 1] y volver a poner los nombres, en memoria): aplazado por decisión de Carlos.
- Modo opcional de fechas relativas (D0 = ingreso, D+3…) o solo mes/año, para no perder la cronología.
- En el cuadro, desplegar todas las apariciones de un dato (hoy se ve el contexto de una).
- Código postal sin coma ni etiqueta («C/ Mayor 12 14550 Montilla»); IBAN extranjeros.
- Valorar renombrar «Anonimizar datos personales» a «Sustituir datos personales» (más exacto: seudonimización).
- Probar en iPhone y Android reales (copiar/compartir tras el aviso previo: en Safari puede requerir pulsar otra vez).

### Pendientes menores (revisión de código v1.1, no aplicados)
- Móvil: al cambiar de sección con la barra inferior se pierde el foco del teclado (enfocar el título del panel).
- `dividir`: si se cambia el título en «Datos del documento», el `# Título` antiguo del cuerpo queda en la primera parte.
- Detección de vallas de código: mezclar ``` y ~~~ en un mismo documento descuadra capítulos y resaltado.
- `share_target` del manifiesto no acepta `.docm` ni `.dotx`.
- Safari < 18.2 con barras de desplazamiento clásicas podría desalinear la capa de color del editor.
- Probar «Compartir» en un Android real (simulado en navegador: funciona).

## Convenciones o restricciones específicas
- Todo en español de España (código, comentarios, mensajes, commits).
- Protección de datos: nada de contenido de documentos en red, localStorage, URL ni consola.
- Al escribir `\uXXXX` dentro de expresiones regulares con la herramienta Write se convierten en caracteres invisibles: comprobar con `node --check` y normalizar (ver `CLAUDE.md`).
- Al publicar: subir versión en `js/version.js`, `version.json`, `sw.js` (VERSION), `docs/CHANGELOG.md` y manual; copia en `Backup/` en cada commit + push.
- En local, desregistrar el service worker para ver los cambios (sirve la caché de su versión).
- Tests: `npm install` y `npm test` (95 tests, 33 de anonimización).

## Próximos pasos
1. Carlos prueba la v1.2.2 en iPhone (Ver manual → «Volver a File2MD», Descargar manual → Compartir) y Android (anonimizar un informe ficticio, «Compartir»).
2. Pendientes de la anonimización (arriba), si Carlos los quiere.
3. Pendientes menores cuando haya una versión de mantenimiento (v1.2.1).
