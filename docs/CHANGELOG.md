# Historial de versiones de File2MD

## v1.1.0 · 28/11/2026

- Portada de bienvenida: sale la primera vez y vuelve al pulsar el logotipo de la cabecera.
- Editor de Markdown con colores (títulos, listas, tablas, cabecera…), que sigue siendo editable.
- Pestaña «Original» en PDF y fotos, página a página. Botón «A la par» en pantallas de 1.500 px o más: Markdown a la izquierda y original (o vista previa) a la derecha; al desplazar el Markdown o pulsar un título de «Estructura», el original salta a esa página.
- Semáforo de fiabilidad (alta, media o baja) con motivos y consejo: páginas escaneadas, OCR, tablas reconstruidas, dos columnas, imágenes, .doc antiguo.
- Barras de ahorro de tokens frente al original (PDF: 1.500–3.000 tokens por página; foto: ancho×alto/750, con la reducción de Claude).
- Botón «Que lo transcriba Claude»: copia una instrucción para pegarla en Claude junto al documento original.
- «Datos del documento»: título, servicio o unidad, versión y vigente hasta, en la cabecera YAML y respetando lo editado a mano. El servicio se recuerda durante la sesión.
- «Dividir por capítulos (.zip)»: un .md por apartado, cada uno con su cabecera y su «parte N de M».
- Móvil: cada sección (Documentos, Markdown, Para Claude) a pantalla completa, con barra inferior.
- Colores por tipo de archivo en la lista de documentos.
- Android: tras instalar la app aparece en el menú «Compartir» de otras apps; el archivo se convierte solo y no queda guardado. No disponible en iPhone (Safari no lo permite).
- Manual actualizado (HTML y PDF).

## v1.0.0 · 28/11/2026

Primera versión.

- Conversión a Markdown de PDF, Word (.docx y .doc antiguo), Google Docs (pegando el texto o descargando como .docx), ODT, ODS, RTF, PowerPoint (con notas del orador), Excel (por hojas), HTML, TXT/MD, CSV/TSV, JSON/XML e imágenes.
- PDF: títulos, listas, tablas y detección de dos columnas; elimina encabezados, pies y números de página.
- Reconocimiento de texto (OCR) en PDF escaneados y fotos, en español e inglés, en el propio dispositivo.
- Pegar texto (botón o Ctrl/⌘+V en cualquier parte, también capturas de pantalla) y «Foto de un papel» en el móvil.
- Editor de Markdown con vista previa y panel de estructura.
- Panel «Para Claude»: tokens estimados, comparación con el PDF, avisos y detección de posibles datos personales.
- Descarga individual, copia, compartir, descarga de todos en .zip y unión en un solo .md.
- Aplicación instalable (PWA), funciona sin conexión, tema claro y oscuro, aviso de nueva versión con botón «Actualizar».
- Manual de usuario en HTML y PDF.
