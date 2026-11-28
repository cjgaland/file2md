# File2MD

**Documentos a Markdown para Claude.** Aplicación web (PWA) que convierte PDF, Word, Google Docs, PowerPoint, Excel, fotos y más a Markdown limpio, para dárselo a Claude (por ejemplo, en el «Conocimiento del proyecto» de un Proyecto) gastando menos tokens y sin errores de columnas, encabezados ni pies de página.

Enlace previsto: <https://cjgaland.github.io/file2md/>

## Privacidad

Todo se procesa **en el navegador, en tu dispositivo**. Ningún documento se sube a internet ni se guarda: viven en la memoria de la pestaña. Solo se recuerdan las opciones de conversión y el tema (claro/oscuro) en `localStorage`.

Si un documento contiene datos de pacientes, anonimízalo antes de subirlo a Claude, por ejemplo con el [Anonimizador RGPD](https://cjgaland.github.io/anonimizador-rgpd-web/).

## Formatos

PDF (también escaneados, con OCR), Word (.docx y .doc antiguo), Google Docs (pegando el texto o como .docx), ODT, ODS, RTF, PowerPoint (.pptx), Excel (.xlsx), HTML, TXT/MD, CSV/TSV, JSON/XML y fotos (JPG, PNG, WebP, BMP, GIF).
No se admiten .xls, .ppt, Pages, Keynote, Numbers, EPUB, HEIC ni ZIP (la app indica qué hacer en cada caso).

## Cómo usarla

1. Abre la app y arrastra tus documentos (o usa «Pegar texto» / «Foto de un papel»).
2. Revisa el Markdown; puedes editarlo.
3. Descárgalo (.md, .zip o unido) o cópialo y súbelo a tu Proyecto de Claude.

Manual completo: [docs/manual.html](docs/manual.html) · [docs/manual.pdf](docs/manual.pdf).

## Estructura de carpetas

```
index.html          Interfaz
css/estilos.css     Estilos («papel y tinta», tema claro/oscuro)
js/                 Módulos F2M.* (app, interfaz, datos, acciones, versión...)
js/conversores/     Un conversor por formato + despachador (conversor.js)
vendor/             Librerías de terceros incluidas (sin CDN)
img/iconos/         Iconos y favicones
ejemplos/           PDF de ejemplo ficticio
docs/               Manual (HTML y PDF) y CHANGELOG
tests/              Pruebas y documentos de muestra ficticios
sw.js               Service worker (funcionamiento sin conexión)
manifest.webmanifest, version.json
```

## Tests

Solo para desarrollo; la app no necesita compilación.

```bash
npm install
npm test
```

## Servirla en local

```bash
python3 -m http.server 8765
```

y abrir <http://localhost:8765>.

## Publicar una versión nueva

Subir el número de versión en:

1. `js/version.js` (`VERSION`, `FECHA` y `NOVEDADES`)
2. `version.json`
3. `sw.js` (`VERSION`)
4. `docs/CHANGELOG.md`
5. El manual (`docs/manual.html`) y regenerar `docs/manual.pdf`

## Librerías incluidas en `vendor/`

| Librería | Versión | Licencia |
|---|---|---|
| pdf.js | 6.5.438 | Apache-2.0 |
| mammoth | 1.13.0 | BSD-2-Clause |
| turndown | 7.2.5 | MIT |
| marked | 18.3.0 | MIT |
| tesseract.js | 7.0.0 | Apache-2.0 (con modelos `spa` y `eng`) |

## Autor

Carlos J. Galán Doval · médico de familia y de Urgencias, técnico de Calidad y Seguridad del Paciente.
Sugerencias: cjgaland@gmail.com

Licencia [MIT](LICENSE).
