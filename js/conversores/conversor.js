// ============================================================
//  conversor.js — File2MD · despachador de formatos
//
//  Decide qué conversor usar mirando primero el CONTENIDO del archivo
//  (firma: %PDF, ZIP de Office, OLE de Word antiguo, {\rtf, <html…) y
//  después la extensión. Así funciona aunque el archivo esté mal
//  renombrado (un .doc que en realidad es un .docx, por ejemplo).
//  También monta el resultado final: limpieza + cabecera de metadatos.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  const U = () => F2M.utilidades;
  const C = () => F2M.conversores || {};

  const MAX_MB = 150;

  const NO_ADMITIDOS = {
    xls: "Es un Excel antiguo (.xls). Ábrelo en Excel o Numbers y guárdalo como .xlsx; después conviértelo aquí.",
    ppt: "Es un PowerPoint antiguo (.ppt). Ábrelo y guárdalo como .pptx; después conviértelo aquí.",
    pages: "Es un documento de Pages. En Pages: Archivo → Exportar a → Word (o PDF) y convierte ese archivo.",
    key: "Es una presentación de Keynote. En Keynote: Archivo → Exportar a → PowerPoint (o PDF).",
    numbers: "Es una hoja de Numbers. En Numbers: Archivo → Exportar a → Excel (o CSV).",
    epub: "Los libros electrónicos (EPUB) todavía no se admiten.",
    gdoc: "Ese archivo es solo un acceso directo de Google Drive. Abre el documento en Google Docs y usa Archivo → Descargar → Microsoft Word (.docx), o copia el texto y pégalo aquí.",
    heic: "Las fotos HEIC del iPhone no se pueden leer directamente. Compártela como JPG o haz una captura de pantalla.",
    zip: "Es un archivo comprimido (.zip). Descomprímelo y convierte los documentos de dentro."
  };

  // ---------- Detección ----------
  function firma(b) {
    if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return "pdf";
    if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) return "zip";
    if (b.length >= 8 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) return "ole";
    if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
    if (b.length >= 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
    const inicio = new TextDecoder("utf-8").decode(b.subarray(0, 1024)).replace(/^\uFEFF/, "").trimStart().toLowerCase();
    if (inicio.startsWith("{\\rtf")) return "rtf";
    if (/^(<!doctype html|<html|<\?xml[^>]*>\s*<html)/.test(inicio)) return "html";
    if (inicio.includes("%pdf-")) return "pdf";
    return null;
  }

  async function tipoDeZip(bytes) {
    try {
      const z = U().abrirZip(bytes);
      if (z.tiene("word/document.xml")) return "docx";
      if (z.tiene("ppt/presentation.xml")) return "pptx";
      if (z.tiene("xl/workbook.xml")) return "xlsx";
      const mt = String((await z.texto("mimetype")) || "");
      if (/opendocument\.text/.test(mt)) return "odt";
      if (/opendocument\.spreadsheet/.test(mt)) return "ods";
      if (/epub/.test(mt)) return "epub";
      if (z.tiene("index.xml") || z.nombres().some(n => /^Index\/Document\.iwa$/.test(n))) return "pages";
    } catch (e) {
      return null;
    }
    return null;
  }

  function porExtension(ext) {
    const conversores = C();
    for (const clave of Object.keys(conversores)) {
      if ((conversores[clave].extensiones || []).includes(ext)) return clave;
    }
    return null;
  }

  // ¿Parece texto? (sin bytes nulos en los primeros 4 KB)
  function pareceTexto(b) {
    const n = Math.min(b.length, 4096);
    for (let i = 0; i < n; i++) if (b[i] === 0) return false;
    return true;
  }

  async function elegirPorFirma(f, ext, bytes) {
    if (f === "pdf") return "pdf";
    if (f === "jpg" || f === "png") return "imagen";
    if (f === "rtf") return "rtf";
    if (f === "zip") {
      const tipo = (await tipoDeZip(bytes)) || porExtension(ext);
      if (NO_ADMITIDOS[tipo]) throw new Error(NO_ADMITIDOS[tipo]);
      if (!tipo || !C()[tipo]) throw new Error(NO_ADMITIDOS.zip);
      return tipo;
    }
    if (f === "ole") {
      if (ext === "xls" || ext === "ppt") throw new Error(NO_ADMITIDOS[ext]);
      return "doc";
    }
    if (f === "html" && !["md", "markdown", "txt"].includes(ext)) return "html";
    return null;
  }

  async function elegirConversor(nombre, bytes) {
    const ext = U().extension(nombre);
    const f = firma(bytes);
    if (NO_ADMITIDOS[ext] && !["pdf", "zip", "ole", "jpg", "png"].includes(f)) throw new Error(NO_ADMITIDOS[ext]);
    const porFirma = await elegirPorFirma(f, ext, bytes);
    if (porFirma) return porFirma;
    if (NO_ADMITIDOS[ext]) throw new Error(NO_ADMITIDOS[ext]);
    const clave = porExtension(ext);
    if (clave) return clave;
    if (pareceTexto(bytes)) return "texto";
    throw new Error(`No se reconoce el formato${ext ? " ." + ext : ""}. Se admiten PDF, Word, OpenDocument, RTF, PowerPoint, Excel, HTML, texto, CSV e imágenes.`);
  }

  // ---------- Conversión ----------
  // archivo: { nombre, bytes: Uint8Array } · ctx: { progreso, cancelado }
  async function convertirArchivo(archivo, opciones, ctx) {
    const bytes = archivo.bytes;
    if (!bytes || !bytes.length) throw new Error("El archivo está vacío.");
    if (bytes.length > MAX_MB * 1024 * 1024) throw new Error(`El archivo pesa más de ${MAX_MB} MB. Divídelo en partes más pequeñas.`);
    const clave = await elegirConversor(archivo.nombre, bytes);
    const conversor = C()[clave];
    if (!conversor) throw new Error("No se ha podido cargar el conversor para este formato. Recarga la página.");
    const r = await conversor.convertir(bytes, {
      nombre: archivo.nombre,
      opciones: opciones || {},
      progreso: ctx && ctx.progreso,
      cancelado: ctx && ctx.cancelado
    });
    return { markdown: r.markdown || "", avisos: r.avisos || [], meta: Object.assign({ tipo: conversor.tipo }, r.meta || {}), clave };
  }

  // Texto pegado: HTML (Google Docs, Word, web) o texto plano
  function convertirPegado(contenido, opciones) {
    const html = contenido && contenido.html;
    if (html && html.trim()) {
      const r = C().html.htmlAMarkdown(html, opciones || {});
      const google = /docs-internal-guid/.test(html);
      return { markdown: r.markdown, avisos: [], meta: { tipo: google ? "Google Docs (pegado)" : "Texto pegado" }, clave: "pegado" };
    }
    const texto = String((contenido && contenido.texto) || "");
    return { markdown: C().texto.textoPlano(texto), avisos: [], meta: { tipo: "Texto pegado" }, clave: "pegado" };
  }

  // ---------- Resultado final ----------
  function primerTitulo(md) {
    const m = /^#{1,2}\s+(.+)$/m.exec(md || "");
    return m ? m[1].replace(/\*\*/g, "").trim().slice(0, 140) : "";
  }

  function hoyISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  // resultado: el de convertirArchivo · nombre: archivo de origen → Markdown listo para Claude
  function finalizar(resultado, nombre, opciones) {
    const o = opciones || {};
    const cuerpo = U().limpiarMarkdown(resultado.markdown, { imagenes: o.imagenes, quitarUrls: !!o.quitarUrls, compactar: true });
    if (o.cabecera === false) return cuerpo;
    const m = resultado.meta || {};
    const titulo = m.titulo || primerTitulo(cuerpo) || U().tituloDesdeNombre(nombre);
    const cabecera = U().cabeceraYAML({
      titulo,
      origen: nombre,
      formato: m.tipo,
      paginas: m.paginas,
      diapositivas: m.diapositivas,
      hojas: m.hojas,
      convertido: hoyISO()
    });
    return cabecera + cuerpo;
  }

  F2M.conversor = { MAX_MB, convertirArchivo, convertirPegado, finalizar, elegirConversor, firma, primerTitulo, NO_ADMITIDOS };
  if (typeof module === "object" && module.exports) module.exports = F2M.conversor;
})(typeof globalThis !== "undefined" ? globalThis : this);
