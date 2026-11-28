# File2MD · notas para Claude Code

PWA personal (HTML + CSS + JS puro, sin frameworks ni compilación) que convierte documentos a Markdown en el navegador. Todo en español de España, con tildes. Sin logotipos institucionales (app personal).

## Arquitectura
- Módulos `F2M.*` cargados como **scripts clásicos** (orden en `index.html`), no módulos ES. Cada archivo es una IIFE que cuelga de `F2M`; los que se prueban en Node exportan con `module.exports`.
- `js/datos.js` es la capa de datos (solo opciones y tema en `localStorage`). Los documentos nunca se guardan.
- Cada conversor (`js/conversores/*.js`) cumple el contrato `convertir(bytes, ctx) -> { markdown, avisos, meta }`.
- `conversor.js` despacha **primero por firma** del contenido (PDF, ZIP de Office, OLE, RTF, HTML…) y **después por extensión**; `NO_ADMITIDOS` da el mensaje para cada formato no soportado.
- Motor PDF: `pdf.js` (carga y orquesta) + `pdf-lineas.js` (agrupa texto en líneas) + `pdf-bloques.js` (títulos, listas, tablas, columnas, márgenes). OCR en `ocr.js` (Tesseract en `vendor/`, carga diferida).

## Convenciones
- Comentarios, textos y commits en español.
- Archivos de menos de 400 líneas y funciones de menos de 50.
- Sin dependencias externas en ejecución ni CDN (CSP estricta: `default-src 'self'`).

## Aviso importante: `\uXXXX` en regex
Al escribir secuencias `\uXXXX` dentro de expresiones regulares con la herramienta Write se convierten en caracteres literales (a veces invisibles). Tras escribirlas, comprobar con `python3` (buscar caracteres no imprimibles) o `node --check archivo.js`.

## Probar
```bash
npm install     # solo para tests (linkedom, mammoth, pdfjs-dist, turndown)
npm test        # node --test tests/
python3 -m http.server 8765   # servir en local y probar en el navegador
```

## Versionar
Subir la versión en `js/version.js` (VERSION, FECHA, NOVEDADES), `version.json`, `sw.js` (VERSION), `docs/CHANGELOG.md` y `docs/manual.html` (regenerar `docs/manual.pdf` con Chrome sin interfaz y `--print-to-pdf`).

## Copias de seguridad locales

Sistema de respaldo local con rotación (carpeta `Backup/`, ignorada en git):

- Cada copia es una carpeta `Backup/Copia_Seguridad_File2MD_DD_MM_YYYY-HH_MM` con el
  proyecto completo (rsync -a), excluyendo `Backup`, `.git`, `node_modules` y datos
  personales/secretos (`*.csv`, `.env*`).
- Se conservan solo las **5 copias más recientes**; al crear una nueva se borra la más antigua.
- Disparadores: "Haz una copia" / "Copia de seguridad", y siempre junto a cada commit + push a GitHub.
- Script: skill `app-copia_seguridad`
  (`bash ~/.claude/skills/app-copia_seguridad/scripts/copia_seguridad.sh --root <proyecto> --name File2MD`).
