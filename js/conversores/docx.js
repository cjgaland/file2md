// ============================================================
//  docx.js — File2MD · Word (.docx) → Markdown
//
//  mammoth.js (vendor/mammoth) lee la estructura semántica del Word
//  (títulos, listas, tablas, negritas, notas al pie) y produce HTML;
//  después html.js lo pasa a Markdown con las reglas pensadas para IA.
//  Las imágenes no se incrustan (base64 = miles de tokens): se marcan.
//  También sirve para Google Docs descargado como .docx.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  F2M.conversores = F2M.conversores || {};
  const U = () => F2M.utilidades;

  // Estilos de título en español e inglés (Word, LibreOffice, Google Docs)
  function mapaDeEstilos() {
    const reglas = [];
    for (let n = 1; n <= 6; n++) {
      for (const nombre of [`Título ${n}`, `Titulo ${n}`, `Encabezado ${n}`, `heading ${n}`, `Heading ${n}`]) {
        reglas.push(`p[style-name='${nombre}'] => h${n}:fresh`);
      }
    }
    reglas.push(
      "p[style-name='Title'] => h1:fresh",
      "p[style-name='Título'] => h1:fresh",
      "p[style-name='Titulo'] => h1:fresh",
      "p[style-name='Subtitle'] => h2:fresh",
      "p[style-name='Subtítulo'] => h2:fresh",
      "p[style-name='Quote'] => blockquote:fresh",
      "p[style-name='Cita'] => blockquote:fresh",
      "p[style-name='Intense Quote'] => blockquote:fresh",
      "p[style-name='Cita destacada'] => blockquote:fresh",
      "r[style-name='Strong'] => strong",
      "r[style-name='Texto en negrita'] => strong"
    );
    return reglas;
  }

  // Imágenes: no se convierten a base64; solo queda su texto alternativo
  function opcionesImagen(mammoth) {
    return mammoth.images.imgElement(imagen => Promise.resolve({ src: "", alt: imagen.altText || "" }));
  }

  function avisosDeMammoth(mensajes) {
    const lista = mensajes || [];
    const avisos = [];
    const sinEstilo = lista.filter(m => /Unrecognised (paragraph|run) style/i.test(m.message || ""));
    if (lista.some(m => m.type === "error")) avisos.push("Algunas partes del Word no se han podido interpretar y pueden faltar en el resultado.");
    if (sinEstilo.length > 25) avisos.push("El documento usa muchos estilos propios: revisa que los títulos se hayan reconocido bien.");
    return avisos;
  }

  // Word guarda el título del documento en docProps/core.xml
  async function tituloDeDocx(bytes) {
    try {
      const xml = await U().abrirZip(bytes).texto("docProps/core.xml");
      const m = xml && /<dc:title>([^<]*)<\/dc:title>/.exec(xml);
      const t = m ? m[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim() : "";
      return t || undefined;
    } catch (e) {
      return undefined;
    }
  }

  function comprobarFormato(bytes) {
    // Un .docx protegido con contraseña es en realidad un contenedor OLE (D0 CF 11 E0)
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
      throw new Error("Este Word está protegido con contraseña o es de un formato antiguo. Ábrelo en Word, quítale la contraseña y guárdalo como .docx.");
    }
    if (!(bytes[0] === 0x50 && bytes[1] === 0x4b)) {
      throw new Error("El archivo no es un Word (.docx) válido o está dañado.");
    }
  }

  async function convertir(bytes, ctx) {
    const mammoth = raiz.mammoth;
    if (!mammoth) throw new Error("No se ha podido cargar el lector de Word. Recarga la página.");
    comprobarFormato(bytes);
    const opciones = (ctx && ctx.opciones) || {};
    if (ctx && ctx.progreso) ctx.progreso(0.2, "Leyendo el Word…");
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    // En el navegador mammoth pide un ArrayBuffer; en Node (tests), un Buffer
    const enNode = typeof window === "undefined" && typeof Buffer !== "undefined";
    const entrada = enNode ? { buffer: Buffer.from(buffer) } : { arrayBuffer: buffer };
    let resultado;
    try {
      resultado = await mammoth.convertToHtml(
        entrada,
        { styleMap: mapaDeEstilos(), includeDefaultStyleMap: true, convertImage: opcionesImagen(mammoth), ignoreEmptyParagraphs: true }
      );
    } catch (e) {
      throw new Error("No se ha podido leer el Word: el archivo parece dañado. Ábrelo y vuelve a guardarlo como .docx.");
    }
    if (ctx && ctx.progreso) ctx.progreso(0.7, "Pasando a Markdown…");
    const { markdown } = F2M.conversores.html.htmlAMarkdown(resultado.value, opciones);
    const avisos = avisosDeMammoth(resultado.messages);
    if (!markdown.trim()) avisos.push("El Word no contiene texto (puede que todo sean imágenes o cuadros de texto).");
    return { markdown, avisos, meta: { tipo: "Word (DOCX)", titulo: await tituloDeDocx(bytes) } };
  }

  F2M.conversores.docx = { tipo: "Word (DOCX)", extensiones: ["docx", "docm", "dotx"], convertir };
  if (typeof module === "object" && module.exports) module.exports = F2M.conversores.docx;
})(typeof globalThis !== "undefined" ? globalThis : this);
