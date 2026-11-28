// ============================================================
//  ocr.js — File2MD · reconocimiento de texto (OCR) en el navegador
//
//  Tesseract.js (vendor/tesseract) con los modelos de español e inglés.
//  Se descarga solo la primera vez que hace falta (≈ 9 MB) y después
//  queda en la caché del navegador. Nada sale del dispositivo.
//  Lo usan: PDF escaneados (páginas sin texto) y fotos de documentos.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  F2M.conversores = F2M.conversores || {};
  const U = () => F2M.utilidades;

  const LADO_MAXIMO = 2600;          // píxeles del lado mayor al rasterizar (≈ 220 ppp en A4)
  const CONFIANZA_BAJA = 60;

  const disponible = () => typeof document !== "undefined" && typeof Worker !== "undefined" && typeof WebAssembly !== "undefined";
  const url = ruta => new URL(ruta, document.baseURI).href;

  function cancelar(ctx) {
    if (ctx && typeof ctx.cancelado === "function" && ctx.cancelado()) {
      const e = new Error("Conversión cancelada.");
      e.name = "Cancelado";
      throw e;
    }
  }

  // ---------- Carga diferida ----------
  let cargaScript = null;
  function cargarTesseract() {
    if (raiz.Tesseract) return Promise.resolve(raiz.Tesseract);
    if (!cargaScript) {
      cargaScript = new Promise((ok, ko) => {
        const s = document.createElement("script");
        s.src = url("vendor/tesseract/tesseract.min.js");
        s.onload = () => ok(raiz.Tesseract);
        s.onerror = () => {
          cargaScript = null;
          ko(new Error("No se ha podido cargar el reconocimiento de texto (OCR). La primera vez se descarga (unos 9 MB) y necesita conexión."));
        };
        document.head.appendChild(s);
      });
    }
    return cargaScript;
  }

  function idiomas(opciones) {
    const i = opciones && opciones.idiomaOcr;
    return i === "spa+eng" || i === "eng" ? i : "spa";
  }

  async function crearMotor(opciones, alProgresar) {
    const T = await cargarTesseract();
    try {
      return await T.createWorker(idiomas(opciones), 1, {
        workerPath: url("vendor/tesseract/worker.min.js"),
        corePath: url("vendor/tesseract/tesseract-core-simd-lstm.wasm.js"),
        langPath: url("vendor/tesseract/lang"),
        gzip: true,
        workerBlobURL: false,
        logger: m => { if (m && m.status === "recognizing text" && alProgresar) alProgresar(m.progress || 0); }
      });
    } catch (e) {
      throw new Error("No se ha podido iniciar el reconocimiento de texto (OCR). Prueba con Chrome, Edge o Safari actualizados.");
    }
  }

  // ---------- Texto reconocido → Markdown ----------
  const RE_MARCA = /^([•●◦○▪■\-–*»>]|\d{1,2}[.)]|[a-z][.)])\s+/;
  const RE_ITEM = /^(- |\d{1,2}[.)] |[a-z][.)] )/;

  // Línea corta en MAYÚSCULAS sin punto final → título
  const esTituloOcr = t => t.length <= 70 && !/[.,;:]$/.test(t) && t === t.toUpperCase() && (t.match(/\p{Lu}/gu) || []).length >= 4;

  // Une las líneas de un párrafo del OCR salvo viñetas, títulos y frases ya terminadas
  function parrafoOcr(texto) {
    const items = [];
    for (const linea of texto.split("\n").map(l => l.trim()).filter(Boolean)) {
      const ult = items[items.length - 1];
      const nuevo = !ult || RE_MARCA.test(linea) || esTituloOcr(linea) || esTituloOcr(ult) ||
        (/[.!?:;]$/.test(ult) && /^[\p{Lu}¿¡\d]/u.test(linea));
      if (nuevo) items.push(linea);
      else items[items.length - 1] = /\p{Ll}-$/u.test(ult) ? ult.slice(0, -1) + linea : ult + " " + linea;
    }
    return items.map(it => it.replace(/^[•●◦○▪■–*»>]\s+/, "- "));
  }

  function textoOcrAMarkdown(texto) {
    const salida = [];
    for (const b of String(texto || "").replace(/\r/g, "").split(/\n\s*\n/)) {
      const items = parrafoOcr(b).map(it => (esTituloOcr(it) ? "## " + it : it));
      if (!items.length) continue;
      salida.push(items.join(items.length > 1 && items.every(i => RE_ITEM.test(i)) ? "\n" : "\n\n"));
    }
    return salida.join("\n\n");
  }

  // ---------- Rasterizado ----------
  function lienzoBlanco(ancho, alto) {
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.max(1, Math.round(ancho));
    lienzo.height = Math.max(1, Math.round(alto));
    const c = lienzo.getContext("2d");
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, lienzo.width, lienzo.height);
    return { lienzo, c };
  }

  async function lienzoDePagina(doc, numero) {
    const page = await doc.getPage(numero);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(3, LADO_MAXIMO / Math.max(base.width, base.height)) });
    const { lienzo, c } = lienzoBlanco(Math.ceil(viewport.width), Math.ceil(viewport.height));
    try {
      await page.render({ canvasContext: c, viewport }).promise;
    } catch (e) {
      liberar(lienzo);
      throw e;
    } finally {
      page.cleanup();
    }
    return lienzo;
  }

  async function lienzoDeImagen(bytes, tipo) {
    let img;
    try {
      img = await createImageBitmap(new Blob([bytes], { type: tipo || "image/png" }));
    } catch (e) {
      throw new Error("No se ha podido abrir la imagen. Usa una foto en JPG o PNG.");
    }
    const escala = Math.min(1, LADO_MAXIMO / Math.max(img.width, img.height));
    const { lienzo, c } = lienzoBlanco(img.width * escala, img.height * escala);
    c.drawImage(img, 0, 0, lienzo.width, lienzo.height);
    const dimensiones = { ancho: img.width, alto: img.height };
    if (img.close) img.close();
    return Object.assign(lienzo, { dimensiones });
  }

  const liberar = lienzo => { lienzo.width = 0; lienzo.height = 0; };

  // ---------- API ----------
  // doc: documento de pdf.js · numeros: páginas a reconocer → { paginas: [{ pagina, markdown }], avisos }
  async function reconocerPaginas(doc, numeros, opciones, ctx) {
    const total = numeros.length;
    let hecho = 0;
    const informar = (f, t) => { if (ctx && ctx.progreso) ctx.progreso(f, t); };
    informar(0, "Preparando el reconocimiento de texto (la primera vez tarda un poco)…");
    const motor = await crearMotor(opciones, f => informar((hecho + f) / total, `Reconociendo texto (OCR): página ${Math.min(hecho + 1, total)} de ${total}…`));
    const paginas = [], bajas = [], confianzas = [];
    try {
      for (const n of numeros) {
        cancelar(ctx);
        const lienzo = await lienzoDePagina(doc, n);
        let data;
        try { ({ data } = await motor.recognize(lienzo)); } finally { liberar(lienzo); }
        paginas.push({ pagina: n, markdown: textoOcrAMarkdown(data.text) });
        if (data.confidence < CONFIANZA_BAJA) bajas.push(n);
        confianzas.push(data.confidence);
        hecho++;
      }
    } finally {
      await motor.terminate();
    }
    const avisos = bajas.length ? [`La calidad del escaneo es baja en ${bajas.length === 1 ? "la página " + bajas[0] : "las páginas " + bajas.join(", ")}: revisa el texto con cuidado.`] : [];
    const confianza = confianzas.length ? Math.round(Math.min(...confianzas)) : undefined;
    return { paginas, avisos, confianza };
  }

  const TIPOS_IMAGEN = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", bmp: "image/bmp" };

  // Foto o imagen de un documento → Markdown
  async function convertirImagen(bytes, ctx) {
    if (!disponible()) throw new Error("Este navegador no permite reconocer texto en imágenes.");
    const informar = (f, t) => { if (ctx && ctx.progreso) ctx.progreso(f, t); };
    informar(0.05, "Preparando el reconocimiento de texto (la primera vez tarda un poco)…");
    const lienzo = await lienzoDeImagen(bytes, TIPOS_IMAGEN[U().extension(ctx && ctx.nombre)]);
    let motor;
    try {
      motor = await crearMotor((ctx && ctx.opciones) || {}, f => informar(0.1 + 0.85 * f, "Reconociendo texto en la imagen…"));
      const { data } = await motor.recognize(lienzo);
      const avisos = ["Texto obtenido por reconocimiento óptico (OCR): revisa cifras, dosis y nombres."];
      if (data.confidence < CONFIANZA_BAJA) avisos.push("La imagen tiene poca calidad: prueba con más luz, sin sombras y con el papel recto.");
      const meta = Object.assign({ tipo: "Imagen (OCR)", confianzaOcr: Math.round(data.confidence) }, lienzo.dimensiones);
      return { markdown: textoOcrAMarkdown(data.text), avisos, meta };
    } finally {
      liberar(lienzo);
      if (motor) await motor.terminate();
    }
  }

  F2M.ocr = { disponible, reconocerPaginas, textoOcrAMarkdown };
  F2M.conversores.imagen = { tipo: "Imagen (OCR)", extensiones: Object.keys(TIPOS_IMAGEN), convertir: convertirImagen };
  if (typeof module === "object" && module.exports) module.exports = F2M.ocr;
})(typeof globalThis !== "undefined" ? globalThis : this);
