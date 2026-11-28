// ============================================================
//  original.js — File2MD · visor del documento ORIGINAL
//
//  Muestra el PDF (con pdf.js) o la imagen original junto al Markdown para
//  comprobar, página a página, que la conversión es fiel (dosis, tablas).
//  Las páginas se pintan de una en una (cola en serie), solo las cercanas
//  a la zona visible, y las lejanas se liberan para ahorrar memoria.
//  El archivo nunca sale del dispositivo.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});

  const MAX_DOCUMENTOS = 2;        // documentos PDF abiertos a la vez
  const MAX_PINTADAS = 8;          // páginas con canvas pintado a la vez
  const MAX_PAGINAS_MEDIDAS = 60;  // por encima, se usa la proporción de la primera
  const ANCHO_MAX_PX = 2200;       // ancho real máximo del canvas
  const MARGEN_VISIBLE = "600px 0px";
  const MENSAJE_ERROR = "No se ha podido mostrar el original. El Markdown sigue disponible.";

  const cache = new Map();   // id → { doc, tarea } (el último es el más reciente)
  let turno = 0;             // para que una llamada antigua no pinte sobre la nueva
  let vista = null;          // vista actual (ver crearVista)

  // ---------- Utilidades ----------
  function elemento(etiqueta, clase, texto) {
    const e = document.createElement(etiqueta);
    if (clase) e.className = clase;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }

  function mostrarMensaje(contenedor, clase, texto) {
    contenedor.replaceChildren(elemento("p", clase, texto));
  }

  const esperarTurno = () => new Promise(r => setTimeout(r, 0));

  function disponible(item) {
    if (!item || !item.archivo || !item.resultado) return false;
    const clave = item.resultado.clave;
    return clave === "pdf" || clave === "imagen";
  }

  // ---------- Caché de documentos PDF ----------
  function destruir(entrada) {
    try {
      const p = entrada.tarea && entrada.tarea.destroy && entrada.tarea.destroy();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch (e) { /* ya estaba cerrado */ }
  }

  async function abrirDocumento(item) {
    const existente = cache.get(item.id);
    if (existente) {           // lo marca como el más reciente
      cache.delete(item.id);
      cache.set(item.id, existente);
      return existente.doc;
    }
    const pdfjs = await F2M.conversores.pdf.cargarPdfjs();
    const base = document.baseURI;
    const tarea = pdfjs.getDocument({
      data: new Uint8Array(await item.archivo.arrayBuffer()),
      isEvalSupported: false,
      cMapUrl: new URL("vendor/pdfjs/cmaps/", base).href,
      cMapPacked: true,
      standardFontDataUrl: new URL("vendor/pdfjs/standard_fonts/", base).href,
      wasmUrl: new URL("vendor/pdfjs/wasm/", base).href,
    });
    let doc;
    try {
      doc = await tarea.promise;
    } catch (e) {
      destruir({ tarea });
      throw e;
    }
    if (liberados.has(item.id)) { destruir({ tarea }); throw new Error("Documento quitado de la lista."); }
    const otra = cache.get(item.id);   // otra llamada la abrió mientras tanto
    if (otra) { destruir({ tarea }); return otra.doc; }
    cache.set(item.id, { doc, tarea });
    while (cache.size > MAX_DOCUMENTOS) {
      const masAntiguo = cache.keys().next().value;
      destruir(cache.get(masAntiguo));
      cache.delete(masAntiguo);
    }
    return doc;
  }

  // ---------- Vista actual ----------
  function nuevaVista(contenedor, item, opciones) {
    return {
      id: item.id,
      contenedor,
      alCambiarPagina: opciones && typeof opciones.alCambiarPagina === "function" ? opciones.alCambiarPagina : null,
      doc: null,
      paginas: [],            // [{ fig, canvas, pintada, ancho, tarea }]
      cercanas: new Set(),    // números de página dentro del margen visible
      cola: [],
      pintando: false,
      actual: 1,
      urlObjeto: null,
      observador: null,
      redimension: null,
      aviso: null,
      anchoPrevio: 0,
      activa: true,
    };
  }

  function liberarPagina(v, pag) {
    if (pag.tarea) { try { pag.tarea.cancel(); } catch (e) { /* ya terminó */ } pag.tarea = null; }
    pag.canvas.width = 0;
    pag.pintada = false;
    pag.ancho = 0;
  }

  function cerrarVista() {
    const v = vista;
    if (!v) return;
    vista = null;
    v.activa = false;
    if (v.observador) v.observador.disconnect();
    if (v.redimension) v.redimension.disconnect();
    if (v.aviso) v.contenedor.removeEventListener("scroll", v.aviso);
    v.paginas.forEach(p => liberarPagina(v, p));
    if (v.urlObjeto) URL.revokeObjectURL(v.urlObjeto);
    v.cola.length = 0;
  }

  function fijarPagina(v, n) {
    if (n === v.actual) return;
    v.actual = n;
    if (v.alCambiarPagina) v.alCambiarPagina(n);
  }

  // Página con más superficie visible dentro del contenedor
  function calcularPaginaActual(v) {
    const caja = v.contenedor.getBoundingClientRect();
    let mejor = 0;
    let mejorSolape = -1;
    v.cercanas.forEach(n => {
      const r = v.paginas[n - 1].fig.getBoundingClientRect();
      const solape = Math.min(r.bottom, caja.bottom) - Math.max(r.top, caja.top);
      if (solape > mejorSolape || (solape === mejorSolape && n < mejor)) { mejor = n; mejorSolape = solape; }
    });
    if (mejor && mejorSolape > 0) fijarPagina(v, mejor);
  }

  // ---------- Pintado de páginas PDF (cola en serie) ----------
  function limitarPintadas(v) {
    const pintadas = v.paginas.map((p, i) => ({ p, n: i + 1 })).filter(x => x.p.pintada);
    if (pintadas.length <= MAX_PINTADAS) return;
    pintadas.sort((a, b) => Math.abs(b.n - v.actual) - Math.abs(a.n - v.actual));
    for (const x of pintadas.slice(0, pintadas.length - MAX_PINTADAS)) {
      if (!v.cercanas.has(x.n) || Math.abs(x.n - v.actual) > 3) liberarPagina(v, x.p);
    }
  }

  async function pintarPagina(v, n) {
    const pag = v.paginas[n - 1];
    const ancho = Math.floor(pag.fig.clientWidth || v.contenedor.clientWidth);
    if (!ancho || (pag.pintada && pag.ancho === ancho)) return;
    const pagina = await v.doc.getPage(n);
    if (!v.activa || !v.cercanas.has(n)) return;
    const base = pagina.getViewport({ scale: 1 });
    const dpr = raiz.devicePixelRatio || 1;
    const anchoReal = Math.min(Math.round(ancho * dpr), ANCHO_MAX_PX);
    const viewport = pagina.getViewport({ scale: anchoReal / base.width });
    pag.canvas.width = Math.floor(viewport.width);
    pag.canvas.height = Math.floor(viewport.height);
    const tarea = pagina.render({ canvasContext: pag.canvas.getContext("2d"), canvas: pag.canvas, viewport });
    pag.tarea = tarea;
    try {
      await tarea.promise;
      pag.pintada = true;
      pag.ancho = ancho;
    } catch (e) {
      if (!e || e.name !== "RenderingCancelledException") throw e;
    } finally {
      if (pag.tarea === tarea) pag.tarea = null;
      pagina.cleanup();
    }
  }

  async function procesarCola(v) {
    if (v.pintando) return;
    v.pintando = true;
    try {
      while (v.activa && v.cola.length) {
        const n = v.cola.shift();
        if (v.cercanas.has(n)) {
          try { await pintarPagina(v, n); } catch (e) { /* una página fallida no detiene las demás */ }
        }
        limitarPintadas(v);
        await esperarTurno();   // cede el control a la interfaz entre página y página
      }
    } finally {
      v.pintando = false;
    }
  }

  function encolar(v, n) {
    if (!v.cola.includes(n)) v.cola.push(n);
    // las más cercanas a la página actual, primero
    v.cola.sort((a, b) => Math.abs(a - v.actual) - Math.abs(b - v.actual));
    procesarCola(v);
  }

  function alIntersectar(v, entradas) {
    entradas.forEach(en => {
      const n = Number(en.target.dataset.pagina);
      if (en.isIntersecting) {
        v.cercanas.add(n);
        encolar(v, n);
      } else {
        v.cercanas.delete(n);
        const pag = v.paginas[n - 1];
        if (pag.pintada || pag.tarea) liberarPagina(v, pag);
      }
    });
    calcularPaginaActual(v);
  }

  // Si cambia el ancho del contenedor, se repinta a la nueva resolución
  function alRedimensionar(v) {
    const ancho = v.contenedor.clientWidth;
    if (!ancho || ancho === v.anchoPrevio) return;
    v.anchoPrevio = ancho;
    v.cercanas.forEach(n => {
      const pag = v.paginas[n - 1];
      if (pag.pintada && pag.ancho !== Math.floor(pag.fig.clientWidth)) encolar(v, n);
    });
  }

  async function medirPaginas(doc, total) {
    const proporciones = [];
    const medir = async n => {
      const vp = (await doc.getPage(n)).getViewport({ scale: 1 });
      return vp.width + " / " + vp.height;
    };
    const primera = await medir(1);
    for (let n = 1; n <= total; n++) {
      proporciones.push(total > MAX_PAGINAS_MEDIDAS || n === 1 ? primera : await medir(n));
    }
    return proporciones;
  }

  function crearHuecos(v, total, proporciones) {
    const marco = document.createDocumentFragment();
    for (let n = 1; n <= total; n++) {
      const fig = elemento("figure", "original-pagina");
      fig.dataset.pagina = String(n);
      const canvas = elemento("canvas");
      canvas.style.aspectRatio = proporciones[n - 1];
      fig.append(canvas, elemento("figcaption", "", "Página " + n + " de " + total));
      v.paginas.push({ fig, canvas, pintada: false, ancho: 0, tarea: null });
      marco.append(fig);
    }
    v.contenedor.replaceChildren(marco);
  }

  function observar(v) {
    v.observador = new IntersectionObserver(es => alIntersectar(v, es), {
      root: v.contenedor, rootMargin: MARGEN_VISIBLE,
    });
    v.paginas.forEach(p => v.observador.observe(p.fig));
    let pendiente = false;
    v.aviso = () => {
      if (pendiente) return;
      pendiente = true;
      requestAnimationFrame(() => { pendiente = false; if (v.activa) calcularPaginaActual(v); });
    };
    v.contenedor.addEventListener("scroll", v.aviso, { passive: true });
    if (typeof ResizeObserver === "function") {
      v.anchoPrevio = v.contenedor.clientWidth;
      v.redimension = new ResizeObserver(() => alRedimensionar(v));
      v.redimension.observe(v.contenedor);
    }
  }

  async function mostrarPdf(v, item, miTurno) {
    const doc = await abrirDocumento(item);
    if (miTurno !== turno) return;
    const total = doc.numPages;
    const proporciones = await medirPaginas(doc, total);
    if (miTurno !== turno) return;
    v.doc = doc;
    crearHuecos(v, total, proporciones);
    observar(v);
    if (v.alCambiarPagina) v.alCambiarPagina(1);
  }

  // ---------- Imagen ----------
  function mostrarImagen(v, item, miTurno) {
    v.urlObjeto = URL.createObjectURL(item.archivo);
    const fig = elemento("figure", "original-pagina original-imagen");
    fig.dataset.pagina = "1";
    const img = elemento("img");
    img.alt = "Documento original: " + (item.nombre || "imagen");
    img.addEventListener("error", () => {
      if (miTurno === turno) mostrarMensaje(v.contenedor, "original-error", MENSAJE_ERROR);
    });
    img.src = v.urlObjeto;
    fig.append(img);
    v.contenedor.replaceChildren(fig);
    if (v.alCambiarPagina) v.alCambiarPagina(1);
  }

  // ---------- API pública ----------
  function mensajeDeError(e) {
    return e && e.name === "PasswordException"
      ? "El PDF está protegido con contraseña y no se puede mostrar. El Markdown sigue disponible."
      : MENSAJE_ERROR;
  }

  async function mostrar(contenedor, item, opciones) {
    const miTurno = ++turno;
    cerrarVista();
    if (!contenedor) return;
    if (!disponible(item)) {
      mostrarMensaje(contenedor, "original-error", MENSAJE_ERROR);
      return;
    }
    contenedor.classList.add("original");
    mostrarMensaje(contenedor, "original-cargando", "Cargando el original…");
    const v = nuevaVista(contenedor, item, opciones);
    vista = v;
    try {
      if (item.resultado.clave === "pdf") await mostrarPdf(v, item, miTurno);
      else mostrarImagen(v, item, miTurno);
    } catch (e) {
      if (miTurno !== turno) return;
      cerrarVista();
      mostrarMensaje(contenedor, "original-error", mensajeDeError(e));
    }
  }

  function irAPagina(n) {
    const v = vista;
    if (!v || !v.paginas.length) {
      if (v && v.urlObjeto) fijarPagina(v, 1);
      return;
    }
    const num = Math.min(Math.max(1, Math.round(Number(n)) || 1), v.paginas.length);
    v.cercanas.add(num);
    // Desplaza solo el contenedor del visor (scrollIntoView movería también los paneles)
    const fig = v.paginas[num - 1].fig;
    v.contenedor.scrollTop += fig.getBoundingClientRect().top - v.contenedor.getBoundingClientRect().top - 8;
    fijarPagina(v, num);
    encolar(v, num);
  }

  function paginaActual() {
    return vista ? vista.actual : 1;
  }

  const liberados = new Set();

  function liberar(id) {
    liberados.add(id);                 // si se estaba abriendo, se destruye al terminar de abrir
    const entrada = cache.get(id);
    if (entrada) { destruir(entrada); cache.delete(id); }
    if (vista && vista.id === id) {
      turno++;
      const contenedor = vista.contenedor;
      cerrarVista();
      contenedor.replaceChildren();
    }
  }

  function liberarTodo() {
    turno++;
    const contenedor = vista && vista.contenedor;
    cerrarVista();
    if (contenedor) contenedor.replaceChildren();
    cache.forEach(destruir);
    cache.clear();
  }

  F2M.original = { disponible, mostrar, irAPagina, paginaActual, liberar, liberarTodo };
  if (typeof module === "object" && module.exports) module.exports = F2M.original;
})(typeof globalThis !== "undefined" ? globalThis : this);
