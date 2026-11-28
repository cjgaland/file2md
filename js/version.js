// ============================================================
//  version.js — File2MD · versión, novedades, actualizaciones
//
//  - Registra el service worker (app instalable y sin conexión).
//  - Compara la versión local con version.json (sin caché) al abrir,
//    cada 30 minutos y al volver a la pestaña.
//  - Si hay versión nueva, muestra un aviso con el botón «Actualizar»;
//    nunca recarga sin que el usuario lo pida.
//  Al publicar: subir VERSION aquí, en version.json, en sw.js (CACHE),
//  en docs/CHANGELOG.md y en el manual.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});

  const VERSION = "1.2.2";
  const FECHA = "28/11/2026";
  const NOVEDADES = [
    "Corregido (iPhone con la app instalada): «Ver manual» y el historial de versiones se abren dentro de la app, con el botón «Volver a File2MD»; ya no hay que cerrarla.",
    "«Descargar manual» en el iPhone abre «Compartir» para guardarlo en Archivos, igual que las descargas de .md y .zip.",
    "La portada muestra siempre la versión actual de la app.",
    "Anonimizar datos personales: propone nombres (con su papel: paciente, familiar, profesional), DNI, NUHSA, nº de historia y de episodio, CSV, teléfonos, domicilios y fechas de nacimiento.",
    "Revisas cada dato en un cuadro antes de aplicarlo y puedes añadir lo que falte; se sustituyen por marcas como [PACIENTE 1] o [DNI], iguales en todos los documentos de la sesión.",
    "Deshacer, aviso si quedan datos tras editar y pregunta antes de copiar o descargar un documento con datos de pacientes sin revisar.",
    "Es una seudonimización: reduce el riesgo, no lo elimina. Todo ocurre en tu dispositivo y no se guarda ni se envía nada."
  ];


  let registro = null;
  let bannerMostrado = false;

  function compararVersiones(a, b) {
    const pa = String(a).split(".").map(n => parseInt(n, 10) || 0);
    const pb = String(b).split(".").map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
    return 0;
  }

  function mostrarBanner(texto) {
    const banner = document.getElementById("banner-version");
    if (!banner) return;
    document.getElementById("banner-texto").textContent = texto;
    banner.hidden = false;
    bannerMostrado = true;
  }

  // Devuelve { hayNueva, version, novedades } o lanza si no hay conexión
  async function consultar() {
    const r = await fetch("version.json", { cache: "no-store" });
    if (!r.ok) throw new Error("sin respuesta");
    const datos = await r.json();
    const version = String((datos && datos.version) || "");
    const novedades = Array.isArray(datos && datos.novedades) ? datos.novedades.map(String).slice(0, 4) : [];
    return { hayNueva: compararVersiones(version, VERSION) > 0, version, novedades };
  }

  async function comprobar(manual) {
    try {
      const r = await consultar();
      if (r.hayNueva) {
        mostrarBanner(`Hay una nueva versión (v${r.version}).${r.novedades.length ? " Novedades: " + r.novedades.join(" · ") : ""}`);
        if (registro) registro.update().catch(() => {});
        return `Hay una nueva versión: v${r.version}. Pulsa «Actualizar» en el aviso superior.`;
      }
      return `Ya tienes la última versión (v${VERSION}).`;
    } catch (e) {
      return manual ? "No se ha podido comprobar: revisa la conexión a internet." : "";
    }
  }

  // Espera (como mucho «ms») a que haya un service worker nuevo instalado y en espera
  function esperarInstalado(reg, ms) {
    return new Promise(ok => {
      if (reg.waiting) return ok(reg.waiting);
      const fin = setTimeout(() => ok(reg.waiting || null), ms);
      reg.addEventListener("updatefound", () => {
        const nuevo = reg.installing;
        if (!nuevo) return;
        nuevo.addEventListener("statechange", () => {
          if (nuevo.state === "installed") { clearTimeout(fin); ok(nuevo); }
        });
      });
    });
  }

  async function actualizar() {
    const app = F2M.app;
    if (app && app.hayTrabajoSinGuardar() && !window.confirm("Se perderán los documentos convertidos que no hayas descargado o copiado. ¿Actualizar ahora?")) return;
    if (!registro) return window.location.reload();
    document.getElementById("banner-texto").textContent = "Descargando la nueva versión…";
    if (!registro.waiting) registro.update().catch(() => {});
    const espera = await esperarInstalado(registro, 15000);
    if (!espera) return window.location.reload();
    navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), { once: true });
    espera.postMessage({ tipo: "SALTAR_ESPERA" });
    setTimeout(() => window.location.reload(), 4000);
  }

  function vigilarServiceWorker(reg) {
    reg.addEventListener("updatefound", () => {
      const nuevo = reg.installing;
      if (!nuevo) return;
      nuevo.addEventListener("statechange", () => {
        if (nuevo.state === "installed" && navigator.serviceWorker.controller && !bannerMostrado) {
          mostrarBanner("Hay una nueva versión de File2MD lista para usar.");
        }
      });
    });
  }

  async function registrarServiceWorker() {
    if (!("serviceWorker" in navigator) || !/^https?:$/.test(location.protocol)) return;
    try {
      registro = await navigator.serviceWorker.register("sw.js");
      vigilarServiceWorker(registro);
      if (registro.waiting && navigator.serviceWorker.controller) mostrarBanner("Hay una nueva versión de File2MD lista para usar.");
    } catch (e) {
      registro = null;   // sin service worker la app funciona igual, solo que no se instala
    }
  }

  function iniciar() {
    registrarServiceWorker();
    document.getElementById("btn-actualizar").addEventListener("click", actualizar);
    document.getElementById("btn-cerrar-banner").addEventListener("click", () => { document.getElementById("banner-version").hidden = true; });
    comprobar(false);
    const minutos = (F2M.config && F2M.config.minutosEntreComprobaciones) || 30;
    setInterval(() => comprobar(false), minutos * 60 * 1000);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") comprobar(false); });
  }

  F2M.version = { VERSION, FECHA, NOVEDADES, iniciar, comprobar, compararVersiones };
})(typeof globalThis !== "undefined" ? globalThis : this);
