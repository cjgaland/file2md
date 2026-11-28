// ============================================================
//  sw.js — File2MD · service worker
//  - Cada versión guarda TODA la app en su propia caché (file2md-vX.Y.Z)
//    y la sirve desde ahí: nunca se mezclan archivos de dos versiones.
//  - Al instalar se piden los archivos saltándose la caché HTTP del
//    navegador (cache: "reload"), para no guardar copias antiguas.
//  - La versión nueva espera a que el usuario pulse «Actualizar».
//  - Los recursos pesados (OCR, tipografías y mapas de pdf.js) se guardan
//    la primera vez que se usan, en una caché con la versión de las librerías.
//  Al publicar: subir VERSION (igual que en js/version.js y version.json).
// ============================================================
"use strict";

const VERSION = "1.2.2";
const CACHE = "file2md-v" + VERSION;
const CACHE_RECURSOS = "file2md-recursos-pdfjs6.5.438-tesseract7.0.0";
const CACHE_COMPARTIDOS = "file2md-compartidos";        // tránsito de «Compartir»: se borra al leerlo

const NUCLEO = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/estilos.css", "css/editor.css", "css/original.css", "css/portada.css", "css/anonimizar.css",
  "js/tema.js", "js/config.js", "js/datos.js", "js/vista-previa.js", "js/acciones.js",
  "js/version.js", "js/interfaz.js", "js/app.js", "js/resaltado.js", "js/original.js", "js/calidad.js",
  "js/portada.js", "js/compartido.js", "js/panel-claude.js", "js/vistas.js", "js/movil.js", "js/visor-ayuda.js",
  "js/anonimizar-nombres.js", "js/anonimizar-reglas.js", "js/anonimizar-tablas.js", "js/anonimizar-detector.js", "js/anonimizar-marcas.js",
  "js/anonimizar-revision.js", "js/anonimizar-panel.js",
  "js/conversores/utilidades.js", "js/conversores/html.js", "js/conversores/docx.js", "js/conversores/doc.js",
  "js/conversores/odt.js", "js/conversores/ods.js", "js/conversores/rtf.js", "js/conversores/pptx.js",
  "js/conversores/xlsx.js", "js/conversores/texto.js", "js/conversores/pdf-lineas.js", "js/conversores/pdf-bloques.js",
  "js/conversores/pdf.js", "js/conversores/ocr.js", "js/conversores/conversor.js",
  "vendor/mammoth/mammoth.browser.min.js", "vendor/turndown/turndown.js", "vendor/marked/marked.js",
  "vendor/pdfjs/pdf.min.mjs", "vendor/pdfjs/pdf.worker.min.mjs",
  "img/iconos/icono.svg", "img/iconos/favicon.svg", "img/iconos/favicon.ico", "img/iconos/icon-192.png", "img/iconos/icon-512.png",
  "img/iconos/apple-touch-icon.png",
  "ejemplos/ejemplo_guia_sepsis.pdf"
];

// Recursos grandes que se guardan solo cuando se usan por primera vez
const RE_RECURSOS = /\/vendor\/(tesseract\/|pdfjs\/(cmaps|standard_fonts|wasm)\/)/;

self.addEventListener("install", evento => {
  evento.waitUntil(caches.open(CACHE).then(c => c.addAll(NUCLEO.map(u => new Request(u, { cache: "reload" })))));
});

self.addEventListener("activate", evento => {
  const vigentes = new Set([CACHE, CACHE_RECURSOS, CACHE_COMPARTIDOS]);
  evento.waitUntil(
    caches.keys()
      .then(claves => Promise.all(claves.filter(k => k.startsWith("file2md-") && !vigentes.has(k)).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", evento => {
  if (evento.data && evento.data.tipo === "SALTAR_ESPERA") self.skipWaiting();
});

// Busca en la caché indicada; si no está, va a la red y lo guarda en esa misma caché
async function desdeCache(peticion, nombreCache, clave) {
  const cache = await caches.open(nombreCache);
  const guardada = await cache.match(clave || peticion, { ignoreSearch: true });
  if (guardada) return guardada;
  const respuesta = await fetch(peticion);
  if (respuesta.ok && respuesta.type === "basic" && !clave) cache.put(peticion, respuesta.clone());
  return respuesta;
}

// «Compartir» de Android (share_target): guarda un instante los archivos y abre la app
const MAX_COMPARTIDOS = 20;
const MAX_BYTES_COMPARTIDOS = 200 * 1024 * 1024;

const nombreSeguroCompartido = n => {
  const s = String(n || "compartido");
  return encodeURIComponent(typeof s.toWellFormed === "function" ? s.toWellFormed() : s.replace(/[\uD800-\uDFFF]/g, "_"));
};

async function recibirCompartido(peticion) {
  // Solo se aceptan envíos del propio sistema («Compartir»), no formularios de otras webs
  if (peticion.headers.get("Sec-Fetch-Site") === "cross-site") return Response.redirect("./", 303);
  try {
    await caches.delete(CACHE_COMPARTIDOS);            // nunca mezclar con restos de un envío anterior
    const datos = await peticion.formData();
    const cache = await caches.open(CACHE_COMPARTIDOS);
    let n = 0, total = 0;
    for (const archivo of datos.getAll("archivos")) {
      if (!(archivo instanceof File) || !archivo.size || archivo.size > 150 * 1024 * 1024) continue;
      if (n >= MAX_COMPARTIDOS || total + archivo.size > MAX_BYTES_COMPARTIDOS) break;
      total += archivo.size;
      const cabeceras = { "Content-Type": archivo.type || "application/octet-stream", "X-Nombre": nombreSeguroCompartido(archivo.name) };
      await cache.put(new Request("compartido/" + n++), new Response(archivo, { headers: cabeceras }));
    }
    const texto = ["titulo", "texto", "enlace"].map(k => datos.get(k)).filter(v => typeof v === "string" && v.trim()).join("\n");
    if (!n && texto) await cache.put(new Request("compartido/texto"), new Response(texto));
  } catch (e) {
    await caches.delete(CACHE_COMPARTIDOS).catch(() => {});   // sin datos legibles: no dejar restos
  }
  return Response.redirect("./?compartido=1", 303);
}

self.addEventListener("fetch", evento => {
  const peticion = evento.request;
  const url = new URL(peticion.url);
  if (peticion.method === "POST" && url.origin === self.location.origin && url.pathname.endsWith("/compartir")) {
    return evento.respondWith(recibirCompartido(peticion));
  }
  if (peticion.method !== "GET") return;
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith("/version.json")) return;          // siempre de la red (comprobar actualizaciones)
  if (peticion.mode === "navigate") {
    // La página principal siempre de la caché de ESTA versión (coherente con sus scripts)
    const principal = /\/(index\.html)?$/.test(url.pathname);
    return evento.respondWith(principal ? desdeCache(peticion, CACHE, "index.html") : desdeCache(peticion, CACHE));
  }
  evento.respondWith(desdeCache(peticion, RE_RECURSOS.test(url.pathname) ? CACHE_RECURSOS : CACHE));
});
