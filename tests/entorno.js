// ============================================================
//  entorno.js — prepara Node para ejecutar los conversores como en el
//  navegador: DOMParser (linkedom), Turndown, mammoth y pdf.js.
//  Uso en un test:  const { F2M, muestra, convertir } = await require("./entorno.js").cargar();
// ============================================================
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const RAIZ = path.join(__dirname, "..");
const MUESTRAS = path.join(__dirname, "muestras");

const MODULOS = [
  "utilidades", "html", "docx", "texto", "pdf-lineas", "pdf-bloques", "pdf", "ocr",
  "doc", "odt", "ods", "rtf", "pptx", "xlsx", "conversor"
];

let listo = null;

async function cargar() {
  if (!listo) {
    listo = (async () => {
      globalThis.DOMParser = require("linkedom").DOMParser;
      globalThis.TurndownService = require("turndown");
      globalThis.mammoth = require("mammoth");
      globalThis.pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");
      for (const m of MODULOS) require(path.join(RAIZ, "js", "conversores", m + ".js"));
      return globalThis.F2M;
    })();
  }
  const F2M = await listo;
  const muestra = nombre => new Uint8Array(fs.readFileSync(path.join(MUESTRAS, nombre)));
  // Convierte una muestra con el despachador y devuelve también el Markdown final
  const convertir = async (nombre, opciones) => {
    const r = await F2M.conversor.convertirArchivo({ nombre, bytes: muestra(nombre) }, opciones || {});
    return Object.assign({}, r, { final: F2M.conversor.finalizar(r, nombre, opciones || {}) });
  };
  return { F2M, muestra, convertir, MUESTRAS };
}

module.exports = { cargar, MUESTRAS };
