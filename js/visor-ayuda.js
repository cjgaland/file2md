// ============================================================
//  visor-ayuda.js — File2MD · manual e historial dentro de la app
//
//  En la app instalada en iPhone/iPad, iOS abre los enlaces a páginas
//  de la propia web (docs/manual.html, docs/CHANGELOG.md, el PDF) dentro
//  de la app y SIN botón para volver: había que cerrarla y abrirla otra vez.
//  Aquí se interceptan esos enlaces:
//   - Manual e historial: se muestran en un cuadro a pantalla completa con
//     «Volver a File2MD». No se sale de la app: los documentos siguen ahí.
//   - «Descargar manual» (PDF): menú «Compartir» → «Guardar en Archivos».
//  En el resto de dispositivos los enlaces funcionan como siempre.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  const $ = id => document.getElementById(id);

  const MANUAL = "docs/manual.html";
  const HISTORIAL = "docs/CHANGELOG.md";
  const PDF = "docs/manual.pdf";
  const NOMBRE_PDF = "Manual_File2MD.pdf";

  let pdf = null;             // el PDF del manual, preparado para «Compartir» (no son datos del usuario)
  let pidiendoPdf = false;

  const rutaDe = a => new URL(a.href, location.href).pathname;
  const esRuta = (a, ruta) => rutaDe(a).endsWith("/" + ruta);

  // «Compartir» solo funciona dentro del propio toque: el PDF se pide antes, al abrir la ayuda
  function prepararPdf() {
    if (pdf || pidiendoPdf) return;
    pidiendoPdf = true;
    fetch(PDF)
      .then(r => (r.ok ? r.blob() : Promise.reject(new Error("HTTP " + r.status))))
      .then(b => { pdf = b; })
      .catch(() => { /* sin conexión y sin caché: se avisa al pulsar */ })
      .finally(() => { pidiendoPdf = false; });
  }

  function descargarPdf() {
    if (pdf && F2M.acciones.compartirComoArchivo(NOMBRE_PDF, pdf)) return;
    prepararPdf();
    F2M.interfaz.avisar(pdf
      ? "Este iPhone no permite guardar el PDF desde la app. Ábrela en Safari para descargarlo."
      : "Preparando el manual… vuelve a pulsar «Descargar manual» en un momento.");
  }

  function abrir(titulo) {
    $("visor-titulo").textContent = titulo;
    const dlg = $("dlg-visor");
    if (!dlg.open) dlg.showModal();
    $("btn-cerrar-visor").focus();
  }

  function verManual() {
    const marco = $("visor-marco"), texto = $("visor-texto");
    texto.hidden = true;
    texto.replaceChildren();
    marco.hidden = false;
    if (!marco.getAttribute("src")) marco.src = MANUAL;
    abrir("Manual de File2MD");
  }

  async function verHistorial() {
    const marco = $("visor-marco"), texto = $("visor-texto");
    marco.hidden = true;
    texto.hidden = false;
    texto.textContent = "Cargando…";
    abrir("Historial de versiones");
    try {
      const r = await fetch(HISTORIAL);
      if (!r.ok) throw new Error("HTTP " + r.status);
      texto.innerHTML = F2M.vistaPrevia.aHtml(await r.text());     // marked escapa el HTML (vista-previa.js)
    } catch (e) {
      texto.textContent = "No se ha podido cargar el historial. Comprueba la conexión e inténtalo de nuevo.";
    }
    texto.scrollTop = 0;
  }

  // Delegado: sirve para los enlaces del pie y del cuadro de ayuda
  function alPulsar(e) {
    const a = e.target.closest && e.target.closest("a[href]");
    if (!a) return;
    const accion = esRuta(a, MANUAL) ? verManual : esRuta(a, HISTORIAL) ? verHistorial : esRuta(a, PDF) ? descargarPdf : null;
    if (!accion) return;
    e.preventDefault();
    accion();
  }

  function iniciar() {
    if (!F2M.acciones.esAppInstaladaIOS()) return;
    document.addEventListener("click", alPulsar);
    const dlg = $("dlg-visor");
    $("btn-cerrar-visor").addEventListener("click", () => dlg.close());
    for (const id of ["btn-info", "pie-ayuda"]) $(id).addEventListener("click", prepararPdf);   // al abrir la ayuda
  }

  F2M.visorAyuda = { iniciar };
})(typeof globalThis !== "undefined" ? globalThis : this);
