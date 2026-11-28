// ============================================================
//  pdf.js — File2MD · PDF → Markdown
//
//  1. pdf.js de Mozilla (vendor/pdfjs, carga diferida) extrae los trozos
//     de texto con su posición, tamaño y si la fuente es negrita.
//  2. pdf-lineas.js reconstruye el orden de lectura (columnas, márgenes).
//  3. pdf-bloques.js decide títulos, listas, tablas y párrafos.
//  4. Las páginas sin texto (escaneadas) pasan por OCR (ocr.js) si se pide.
//  El archivo nunca sale del dispositivo.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  F2M.conversores = F2M.conversores || {};

  const CARACTERES_MINIMOS = 25;     // por debajo, la página se considera sin texto
  const OPERACIONES_DIBUJO = 300;    // texto dibujado como trazos (sin capa de texto)

  const urlBase = () => (typeof document !== "undefined" ? document.baseURI : "");
  const avisar = (ctx, f, t) => { if (ctx && typeof ctx.progreso === "function") ctx.progreso(f, t); };

  function comprobarCancelado(ctx) {
    if (ctx && typeof ctx.cancelado === "function" && ctx.cancelado()) {
      const e = new Error("Conversión cancelada.");
      e.name = "Cancelado";
      throw e;
    }
  }

  // ---------- Carga diferida de pdf.js ----------
  let cargaPdfjs = null;
  function cargarPdfjs() {
    if (raiz.pdfjsLib) return Promise.resolve(raiz.pdfjsLib);
    if (!cargaPdfjs) {
      const base = urlBase();
      cargaPdfjs = import(new URL("vendor/pdfjs/pdf.min.mjs", base).href)
        .then(m => {
          m.GlobalWorkerOptions.workerSrc = new URL("vendor/pdfjs/pdf.worker.min.mjs", base).href;
          raiz.pdfjsLib = m;
          return m;
        })
        .catch(() => {
          cargaPdfjs = null;
          throw new Error("No se ha podido cargar el lector de PDF. Comprueba la conexión y recarga la página.");
        });
    }
    return cargaPdfjs;
  }

  async function abrir(pdfjs, bytes) {
    const base = urlBase();
    // bytes.slice(): pdf.js se queda con el buffer; conservamos el original para reconvertir
    // fontExtraProperties: conserva el nombre real de la fuente («Arial-BoldMT») para detectar negritas
    const params = { data: bytes.slice(), isEvalSupported: false, stopAtErrors: false, useSystemFonts: false, fontExtraProperties: true };
    if (base) {
      Object.assign(params, {
        cMapUrl: new URL("vendor/pdfjs/cmaps/", base).href,
        cMapPacked: true,
        standardFontDataUrl: new URL("vendor/pdfjs/standard_fonts/", base).href,
        wasmUrl: new URL("vendor/pdfjs/wasm/", base).href
      });
    }
    const tarea = pdfjs.getDocument(params);
    try {
      return await tarea.promise;
    } catch (e) {
      tarea.destroy().catch(() => {});
      const nombre = e && e.name;
      if (nombre === "PasswordException") throw new Error("Este PDF está protegido con contraseña. Ábrelo, quita la protección (o imprímelo de nuevo como PDF) y vuelve a intentarlo.");
      if (nombre === "InvalidPDFException") throw new Error("El archivo no es un PDF válido o está dañado.");
      throw new Error("No se ha podido abrir el PDF. Puede estar dañado o usar un formato poco habitual.");
    }
  }

  // ---------- Fuentes: ¿negrita? ----------
  function esNegrita(page, nombre, cache) {
    if (cache.has(nombre)) return cache.get(nombre);
    let negrita = false;
    try {
      const f = page.commonObjs.has(nombre) ? page.commonObjs.get(nombre) : null;
      const n = String((f && f.name) || "");
      negrita = !!(f && (f.bold || f.black)) || /bold|black|heavy|semibold|demi|negrita/i.test(n);
    } catch (e) {
      negrita = false;
    }
    cache.set(nombre, negrita);
    return negrita;
  }

  function contarImagenes(pdfjs, operadores) {
    const OPS = pdfjs.OPS;
    const tipos = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject, OPS.paintImageXObjectRepeat].filter(v => v !== undefined));
    return operadores.fnArray.reduce((n, f) => n + (tipos.has(f) ? 1 : 0), 0);
  }

  // Trozos de texto en coordenadas de pantalla (origen arriba a la izquierda)
  function itemsDePagina(pdfjs, page, viewport, contenido, fuentes) {
    const items = [];
    for (const it of contenido.items) {
      if (typeof it.str !== "string" || !it.str.trim()) continue;
      const tx = pdfjs.Util.transform(viewport.transform, it.transform);
      // Texto girado (marcas de agua en diagonal, textos verticales de margen): fuera
      if (tx[0] <= 0 || Math.abs(tx[1]) > 0.1 * Math.abs(tx[0])) continue;
      const s = Math.hypot(tx[2], tx[3]);
      if (s < 1) continue;
      items.push({ t: it.str, x: tx[4], y: tx[5], w: it.width * viewport.scale, s, b: esNegrita(page, it.fontName, fuentes) });
    }
    return items;
  }

  async function leerPagina(pdfjs, doc, n, fuentes) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: 1 });
    const contenido = await page.getTextContent();
    const operadores = await page.getOperatorList();      // carga las fuentes (para saber si son negrita)
    const items = itemsDePagina(pdfjs, page, viewport, contenido, fuentes);
    const caracteres = items.reduce((s, it) => s + it.t.replace(/\s/g, "").length, 0);
    const pagina = {
      numero: n, ancho: viewport.width, alto: viewport.height, items, caracteres,
      imagenes: contarImagenes(pdfjs, operadores), operaciones: operadores.fnArray.length
    };
    page.cleanup();
    return pagina;
  }

  // ---------- Título ----------
  async function tituloDePdf(doc) {
    try {
      const { info } = await doc.getMetadata();
      let t = String((info && info.Title) || "").replace(/^Microsoft (Word|PowerPoint|Excel) - /i, "").replace(/\.(docx?|pptx?|xlsx?|odt|pdf)$/i, "").trim();
      if (/^(untitled|sin t[ií]tulo|documento\d*|document\d*)$/i.test(t) || t.length < 3) t = "";
      return t || undefined;
    } catch (e) {
      return undefined;
    }
  }

  // ---------- OCR ----------
  function paginasParaOcr(paginas) {
    return paginas.filter(p => p.caracteres < CARACTERES_MINIMOS && (p.imagenes > 0 || p.operaciones > OPERACIONES_DIBUJO));
  }

  async function aplicarOcr(doc, pendientes, opciones, ctx) {
    if (!F2M.ocr || !F2M.ocr.disponible()) return { extras: [], avisos: ["Hay páginas escaneadas, pero este navegador no permite reconocer texto (OCR)."] };
    const r = await F2M.ocr.reconocerPaginas(doc, pendientes.map(p => p.numero), opciones, {
      progreso: (f, t) => avisar(ctx, 0.6 + 0.35 * f, t),
      cancelado: ctx && ctx.cancelado
    });
    return { extras: r.paginas, avisos: r.avisos, confianza: r.confianza };
  }

  function avisosFinales(datos) {
    const a = [];
    if (datos.sinOcr.length) {
      a.push(`${datos.sinOcr.length === 1 ? "Una página no tiene" : datos.sinOcr.length + " páginas no tienen"} texto seleccionable (parece escaneada). Activa «Reconocer texto en PDF escaneados (OCR)» y vuelve a convertir.`);
    }
    if (datos.paginasOcr) a.push(`Texto reconocido por OCR en ${datos.paginasOcr === 1 ? "una página" : datos.paginasOcr + " páginas"}: revisa cifras, dosis y nombres, porque el OCR puede equivocarse.`);
    if (datos.paginasDosColumnas) a.push(`Detectada maquetación a dos columnas en ${datos.paginasDosColumnas === 1 ? "una página" : datos.paginasDosColumnas + " páginas"}: se ha leído primero la columna izquierda.`);
    return a;
  }

  // Datos para el semáforo de fiabilidad y para sincronizar con el original
  function datosDeCalidad(bloques, digitales, ocr, paginasDosColumnas) {
    const titulosPorPagina = bloques.filter(b => b.tipo === "titulo").map(b => [b.texto, b.pagina]);
    for (const e of ocr.extras || []) {
      for (const m of String(e.markdown).matchAll(/^#{1,6}\s+(.+)$/gm)) titulosPorPagina.push([m[1].trim(), e.pagina]);
    }
    return {
      tablas: bloques.filter(b => b.tipo === "tabla").length,
      paginasDosColumnas,
      imagenes: digitales.reduce((s, p) => s + (p.imagenes || 0), 0),
      confianzaOcr: ocr.confianza,
      titulosPorPagina
    };
  }

  // ---------- Conversión ----------
  async function convertir(bytes, ctx) {
    const o = (ctx && ctx.opciones) || {};
    avisar(ctx, 0.02, "Cargando el lector de PDF…");
    const pdfjs = await cargarPdfjs();
    const doc = await abrir(pdfjs, bytes);
    try {
      const paginas = [];
      const fuentes = new Map();
      for (let n = 1; n <= doc.numPages; n++) {
        comprobarCancelado(ctx);
        paginas.push(await leerPagina(pdfjs, doc, n, fuentes));
        avisar(ctx, 0.05 + 0.55 * (n / doc.numPages), `Leyendo página ${n} de ${doc.numPages}…`);
      }
      const escaneadas = paginasParaOcr(paginas);
      const usarOcr = escaneadas.length > 0 && o.ocr !== false && o.ocr !== "no";
      const ocr = usarOcr ? await aplicarOcr(doc, escaneadas, o, ctx) : { extras: [], avisos: [] };
      comprobarCancelado(ctx);
      const conOcr = new Set(ocr.extras.map(e => e.pagina));
      const digitales = paginas.filter(p => !conOcr.has(p.numero));
      const { lineas, paginasDosColumnas } = F2M.pdfLineas.construirLineas(digitales, { quitarMargenes: o.quitarMargenes !== false });
      const bloques = F2M.pdfBloques.construirBloques(lineas);
      const markdown = F2M.pdfBloques.renderizar(bloques, { marcarPaginas: !!o.marcarPaginas }, ocr.extras);
      const calidad = datosDeCalidad(bloques, digitales, ocr, paginasDosColumnas);
      const sinOcr = escaneadas.filter(p => !conOcr.has(p.numero));
      const avisos = avisosFinales({ sinOcr, paginasOcr: conOcr.size, paginasDosColumnas }).concat(ocr.avisos);
      if (!markdown.trim() && !sinOcr.length) avisos.push("El PDF no contiene texto que se pueda extraer.");
      return {
        markdown,
        avisos,
        meta: Object.assign({ tipo: "PDF", paginas: doc.numPages, paginasOcr: conOcr.size, escaneadas: escaneadas.length, titulo: await tituloDePdf(doc) }, calidad)
      };
    } finally {
      // Libera la memoria y el proceso auxiliar de pdf.js
      const tarea = doc.loadingTask;
      if (tarea && typeof tarea.destroy === "function") await tarea.destroy();
    }
  }

  F2M.conversores.pdf = { tipo: "PDF", extensiones: ["pdf"], convertir, cargarPdfjs };
  if (typeof module === "object" && module.exports) module.exports = F2M.conversores.pdf;
})(typeof globalThis !== "undefined" ? globalThis : this);
