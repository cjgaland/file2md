# Historial de versiones de File2MD

## v1.2.2 · 28/11/2026

- Corregido (iPhone/iPad con la app instalada): «Ver manual» seguía abriendo el manual dentro de la app sin forma de volver. Ahora el manual y el historial de versiones se muestran en un cuadro a pantalla completa con el botón **«Volver a File2MD»**, sin salir de la app (los documentos cargados siguen ahí).
- «Descargar manual» en el iPhone abre el menú «Compartir» para guardar el PDF en Archivos.
- Por si el manual llegara a abrirse fuera del cuadro dentro de la app, ahora muestra arriba un botón «Volver a File2MD».

## v1.2.1 · 28/11/2026

- Corregido: la portada mostraba una versión antigua escrita a mano; ahora toma la versión real de la app.
- Corregido (iPhone/iPad con la app instalada en la pantalla de inicio): «Descargar manual» abría el PDF en la propia app sin forma de volver. Ahora el manual se abre en una ventana aparte con botón «OK», y las descargas de .md y .zip usan el menú «Compartir» (Guardar en Archivos).

## v1.2.0 · 28/11/2026

- **Anonimizar datos personales** (panel «Para Claude»), en el propio dispositivo y sin guardar nada:
  - Detecta nombres con su papel (paciente, familiar, profesional u otra persona) por etiqueta («Paciente:», «Fdo.:»…), tratamiento (Dña., Dr.…), tablas y columnas, y nombres de pila frecuentes seguidos de apellido; después busca cada nombre en todo el documento (mayúsculas, sin tildes, nombre del archivo) y sus partes sueltas.
  - Detecta DNI y NIE (sin etiqueta, solo con letra de control válida), NUHSA, tarjetas sanitarias (CIP-SNS, TIS, TSI, CIC), nº de historia, nº de episodio, petición o expediente, código seguro de verificación (CSV) y enlaces de verificación de firma, nº de la Seguridad Social, nº de colegiado, IBAN, tarjetas (con control Luhn), teléfonos, correos, domicilios, códigos postales, cama o habitación, matrículas y la fecha de nacimiento (con sus variantes «Fecha nac.», «F.N.», «Nacimiento:»…). Las demás fechas se proponen desmarcadas.
  - Datos indirectos, propuestos desmarcados: edad de 90 años o más (como [MÁS DE 89 AÑOS]), localidad, centros pequeños y profesión.
  - No confunde con datos personales las dosis y cifras clínicas («25000 Unidades», «15000000 c/ml»), los hospitales con nombre de persona («Hospital Reina Sofía», «Cruz Roja») ni las partes de un nombre que son palabras comunes («Dolores abdominales»).
  - Cuadro de revisión con casilla por dato, contexto, marca y número de apariciones; casillas por grupo y para los profesionales; «Añadir algo más que ocultar».
  - Marcas coherentes ([PACIENTE 1], [DNI], [TELÉFONO 2]…) en todo el documento y en todos los de la sesión; también en la cabecera, en «Datos del documento» y en el nombre del archivo.
  - Deshacer, aviso si quedan datos tras editar y pregunta antes de copiar, descargar, compartir, unir o dividir un documento con identificadores, datos de contacto o nombres (salvo de profesionales) sin revisar.
  - Textos claros: es una seudonimización (el texto sigue siendo dato de salud), las marcas solo son coherentes dentro de la sesión y, en uso profesional, hay que consultar al Delegado de Protección de Datos.
- Detector adaptado del Anonimizador RGPD (mismo autor), sin expresiones que fallen en Safari antiguos.
- Revisado con tres revisiones independientes (código, seguridad y protección de datos sanitarios). Manual actualizado (HTML y PDF) y 33 pruebas nuevas.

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
