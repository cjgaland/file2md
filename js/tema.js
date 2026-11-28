// tema.js — File2MD · aplica el tema claro/oscuro antes de pintar (evita el parpadeo).
// Se carga en <head>. Por defecto, el tema del sistema; si el usuario lo cambió, el guardado.
(function () {
  "use strict";
  var tema = null;
  try { tema = localStorage.getItem("file2md-tema"); } catch (e) { tema = null; }
  if (tema !== "claro" && tema !== "oscuro") {
    tema = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "oscuro" : "claro";
  }
  document.documentElement.setAttribute("data-tema", tema);
})();
