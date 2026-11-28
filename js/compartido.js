// ============================================================
//  compartido.js — File2MD · archivos recibidos desde «Compartir» (Android)
//
//  Al compartir un documento con File2MD desde otra app, el service
//  worker (sw.js) lo guarda un instante en la caché «file2md-compartidos»
//  y abre la app con ?compartido=1. Aquí se recogen y se BORRAN en el
//  acto: los documentos no quedan guardados en el dispositivo.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  const CACHE = "file2md-compartidos";

  async function leerCache() {
    const cache = await caches.open(CACHE);
    const archivos = [];
    let texto = "";
    for (const peticion of await cache.keys()) {
      const r = await cache.match(peticion);
      if (!r) continue;
      if (new URL(peticion.url).pathname.endsWith("/compartido/texto")) {
        texto = await r.text();
        continue;
      }
      const nombre = decodeURIComponent(r.headers.get("X-Nombre") || "compartido");
      archivos.push(new File([await r.blob()], nombre, { type: r.headers.get("Content-Type") || "" }));
    }
    return { archivos, texto };
  }

  // → null si la app no se abrió desde «Compartir»; si no, { archivos, texto, error }
  async function recoger() {
    if (!new URLSearchParams(location.search).has("compartido")) {
      // Restos de un «Compartir» que no llegó a abrirse: se borran sin leerlos
      if (typeof caches !== "undefined") caches.delete(CACHE).catch(() => {});
      return null;
    }
    try {
      if (typeof caches === "undefined") return { archivos: [], texto: "", error: true };
      return Object.assign(await leerCache(), { error: false });
    } catch (e) {
      return { archivos: [], texto: "", error: true };
    } finally {
      try { if (typeof caches !== "undefined") await caches.delete(CACHE); } catch (e) { /* nada que borrar */ }
      history.replaceState(null, "", location.pathname);
    }
  }

  F2M.compartido = { recoger, CACHE };
})(typeof globalThis !== "undefined" ? globalThis : this);
