// ============================================================
//  movil.js — File2MD · barra de navegación inferior del móvil
//  En pantallas estrechas cada columna (Documentos, Markdown, Para Claude)
//  ocupa la pantalla entera y se cambia con la barra inferior.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  const esMovil = () => window.matchMedia("(max-width: 820px)").matches;

  function ir(panel) {
    document.body.dataset.panel = panel;
    for (const b of document.querySelectorAll(".nav-movil button")) {
      if (b.dataset.panel === panel) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    }
  }

  function contador(n) {
    const el = document.getElementById("nav-contador");
    el.hidden = !n;
    el.textContent = n > 99 ? "99+" : String(n);
  }

  function iniciar() {
    ir("entrada");
    for (const b of document.querySelectorAll(".nav-movil button")) b.addEventListener("click", () => ir(b.dataset.panel));
  }

  F2M.movil = { iniciar, ir, contador, esMovil };
})(typeof globalThis !== "undefined" ? globalThis : this);
