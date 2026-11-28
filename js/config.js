// config.js — File2MD · configuración pública (nunca secretos).
(function (raiz) {
  "use strict";
  const F2M = (raiz.F2M = raiz.F2M || {});
  F2M.config = Object.freeze({
    nombreApp: "File2MD",
    correoSugerencias: "cjgaland@gmail.com",
    urlAnonimizador: "https://cjgaland.github.io/anonimizador-rgpd-web/",
    // Anthropic indica que cada página de PDF suele costar entre 1.500 y 3.000 tokens
    // (texto + imagen de la página). Se usa solo para la comparación orientativa.
    tokensPorPaginaPdf: [1500, 3000],
    minutosEntreComprobaciones: 30
  });
})(typeof globalThis !== "undefined" ? globalThis : this);
