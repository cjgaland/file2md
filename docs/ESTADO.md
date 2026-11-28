# Estado del proyecto — File2MD (v1.1.0) · actualizado 2026-11-28

## Visión y alcance
PWA personal de Carlos J. Galán Doval que convierte documentos (PDF, Word .docx/.doc, Google Docs pegado, ODT/ODS, RTF, PowerPoint, Excel, HTML, TXT/MD, CSV, fotos con OCR) a Markdown limpio para usarlo en Proyectos de Claude, ahorrando tokens y evitando errores de lectura.
Todo ocurre **en el navegador**: ningún documento se sube ni se guarda (solo opciones y tema en localStorage).
Publicada en https://cjgaland.github.io/file2md/ · repositorio público `cjgaland/file2md` · etiquetas v1.0.0 y v1.1.0.

## Arquitectura y relaciones con otros proyectos
- HTML + CSS + JS sin frameworks ni compilación. Módulos clásicos que cuelgan de `window.F2M` (ver `CLAUDE.md`).
- Conversores en `js/conversores/` con contrato `{ markdown, avisos, meta }`; despachador `conversor.js` (firma del archivo → extensión).
- Motor PDF propio: `pdf-lineas.js` (líneas, márgenes, dos columnas) + `pdf-bloques.js` (títulos, listas, tablas, párrafos); OCR con Tesseract en `ocr.js`.
- Interfaz: `app.js` (estado y eventos), `interfaz.js`, `vistas.js` (editor con color, original, a la par), `panel-claude.js`, `calidad.js` (semáforo), `acciones.js` (copiar, descargar, zip, unir, dividir, cabecera), `portada.js`, `movil.js`, `compartido.js` + `sw.js` (share_target).
- Librerías locales en `vendor/` (pdf.js, mammoth, turndown, marked, tesseract.js).
- Relación: enlaza al **Anonimizador RGPD** (`https://cjgaland.github.io/anonimizador-rgpd-web/`, repo `cjgaland/anonimizador-rgpd-web`) para anonimizar antes de subir a Claude.

## Decisiones tomadas
| Fecha | Decisión | Motivo |
|---|---|---|
| 2026-11-28 | Conversión 100 % en el navegador en vez de Docling + servidor Python (propuesta de Gemini) | Funciona en Mac, PC corporativo, iPhone y Android; privacidad; Docling exige Python ≥ 3.10 y el Mac tiene 3.9 |
| 2026-11-28 | App **personal** (correo de sugerencias cjgaland@gmail.com, sin logotipos SAS) | Utilidad general; fácil de cambiar si pasa a profesional |
| 2026-11-28 | Librerías en `vendor/`, sin CDN | Sin conexión y redes corporativas que bloquean CDN |
| 2026-11-28 | Service worker con caché **por versión** y actualización solo al pulsar «Actualizar» | Nunca mezclar archivos de dos versiones |
| 2026-11-28 | No usar la API de Anthropic para contar tokens, ni Google Drive, ni historial guardado | Obligarían a enviar o guardar documentos (privacidad) |
| 2026-11-28 | Anonimización integrada aplazada («de momento no») | Decisión de Carlos al aprobar la v1.1 |

## Secciones / sesiones dependientes
| Sección | Estado | Ficheros principales | Última sesión | Pendiente |
|---|---|---|---|---|
| Motor de conversión | Hecho (v1.0) | `js/conversores/*` | Hub 2026-11-28 | Tablas con celdas centradas en vertical; palabras partidas en columnas estrechas |
| Interfaz y PWA | Hecho (v1.1) | `index.html`, `css/*`, `js/*.js`, `sw.js` | Hub 2026-11-28 | Ver «Pendientes menores» |
| Anonimización integrada | **Pendiente** (aplazada) | `js/interfaz.js` (detector `datosPersonales`), nuevo módulo | — | Decidir alcance con Carlos |
| Manual y documentación | Hecho (v1.1) | `docs/manual.html`, `docs/manual.pdf`, `docs/CHANGELOG.md`, `README.md` | Hub 2026-11-28 | Actualizar en cada versión |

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
- Tests: `npm install` y `npm test` (62 tests).

## Próximos pasos
1. Carlos prueba la v1.1.0 en iPhone (Actualizar) y en Android («Compartir»).
2. Siguiente sección propuesta: **Anonimización integrada** (sesión dependiente).
3. Pendientes menores cuando haya una versión de mantenimiento (v1.1.1).
