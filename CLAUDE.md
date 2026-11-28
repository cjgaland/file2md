# File2MD · notas para Claude Code

PWA personal (HTML + CSS + JS puro, sin frameworks ni compilación) que convierte documentos a Markdown en el navegador. Todo en español de España, con tildes. Sin logotipos institucionales (app personal).

## Arquitectura
- Módulos `F2M.*` cargados como **scripts clásicos** (orden en `index.html`), no módulos ES. Cada archivo es una IIFE que cuelga de `F2M`; los que se prueban en Node exportan con `module.exports`.
- `js/datos.js` es la capa de datos (solo opciones y tema en `localStorage`). Los documentos nunca se guardan.
- Cada conversor (`js/conversores/*.js`) cumple el contrato `convertir(bytes, ctx) -> { markdown, avisos, meta }`.
- `conversor.js` despacha **primero por firma** del contenido (PDF, ZIP de Office, OLE, RTF, HTML…) y **después por extensión**; `NO_ADMITIDOS` da el mensaje para cada formato no soportado.
- Motor PDF: `pdf.js` (carga y orquesta) + `pdf-lineas.js` (agrupa texto en líneas) + `pdf-bloques.js` (títulos, listas, tablas, columnas, márgenes). OCR en `ocr.js` (Tesseract en `vendor/`, carga diferida).

## Módulos de la v1.1
- `portada.js` (bienvenida; DOM creado en JS, estilos en `css/portada.css`), `resaltado.js` (editor con colores: capa coloreada bajo el `textarea`), `vistas.js` (pestañas Markdown / Vista previa / Original y «A la par» a partir de 1500 px; sincroniza el scroll), `original.js` (PDF y fotos página a página, solo PDF e imagen), `calidad.js` (semáforo, tokens del original, `instruccionClaude`), `panel-claude.js` (barras de ahorro, semáforo, herramientas, datos del documento), `movil.js` (barra inferior, ≤ 820 px), `compartido.js` (recoge los archivos de «Compartir»).
- `acciones.js`: `conCabecera` (campos de «Datos del documento» en el YAML sin tocar el cuerpo editado) y `dividir` (un .md por apartado con «parte N de M»).
- «Compartir» en Android: `share_target` del manifiesto → `sw.js` (`recibirCompartido`) guarda los archivos un instante en la caché `file2md-compartidos` y redirige a `?compartido=1`; `compartido.js` los lee y **borra la caché en el acto**. No funciona en iOS.

## iPhone/iPad con la app instalada (v1.2.1–v1.2.2)
- iOS abre los enlaces a páginas de la propia web dentro de la app **sin botón para volver** (aunque lleven `target=_blank`). Por eso `visor-ayuda.js` muestra el manual (iframe, CSP `frame-src 'self'`) y el historial en `#dlg-visor` con «Volver a File2MD», y `acciones.js` descarga con `navigator.share` («Guardar en Archivos»). Todo solo si `esAppInstaladaIOS()`. Cualquier enlace interno nuevo debe pasar por ahí.

## Anonimización (v1.2)
- `anonimizar-nombres.js` (listas de nombres, apellidos, lugares y palabras de parada), `anonimizar-reglas.js` (patrones con grupos «borde · etiqueta · dato», **sin lookbehind**; etiquetas de tabla/línea), `anonimizar-detector.js` (fases y propagación de nombres; devuelve tramos con clave) y `anonimizar-marcas.js` (agrupar, marcas `[PACIENTE 1]`/`[DNI]`, aplicar, restos): lógica pura, probada en `tests/anonimizar.test.js`.
- `anonimizar-revision.js` (cuadro `#dlg-anon`) y `anonimizar-panel.js` (estado por documento en `WeakMap`, deshacer, diccionario de marcas de la sesión, aviso `#dlg-aviso-datos` antes de copiar/descargar vía `antesDeEnviar`).
- Anonimizar marca el documento como `editado` (así `aplicarLimpieza` no reintroduce los datos). Nada de esto se guarda en el navegador.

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

## Lo aprendido
- La caché del service worker es **por versión** (`sw.js`): tras cambiar código hay que **subir la versión**, o los usuarios (y tú) siguen viendo los archivos antiguos.
- En desarrollo local, **desregistrar el service worker** (DevTools → Application → Service Workers → Unregister, y borrar el almacenamiento del sitio) para ver los cambios. Si se añade un archivo JS nuevo, incluirlo también en la lista de `sw.js` y en `index.html`.
- Un documento compartido o abierto nunca se guarda: lo que pasa por la caché de «Compartir» se borra al leerlo.

## Copias de seguridad locales

Sistema de respaldo local con rotación (carpeta `Backup/`, ignorada en git):

- Cada copia es una carpeta `Backup/Copia_Seguridad_File2MD_DD_MM_YYYY-HH_MM` con el
  proyecto completo (rsync -a), excluyendo `Backup`, `.git`, `node_modules` y datos
  personales/secretos (`*.csv`, `.env*`).
- Se conservan solo las **5 copias más recientes**; al crear una nueva se borra la más antigua.
- Disparadores: "Haz una copia" / "Copia de seguridad", y siempre junto a cada commit + push a GitHub.
- Script: skill `app-copia_seguridad`
  (`bash ~/.claude/skills/app-copia_seguridad/scripts/copia_seguridad.sh --root <proyecto> --name File2MD`).
