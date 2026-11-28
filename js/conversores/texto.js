// ============================================================
//  texto.js — File2MD · texto plano, Markdown, CSV, JSON, XML…
//
//  - TXT: se normaliza y se unen las líneas cortadas a mano.
//  - MD: se respeta tal cual (solo se limpia al final).
//  - CSV/TSV: tabla Markdown (detecta «;», «,» o tabulador).
//  - JSON, XML, YAML, registros: bloque de código.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  F2M.conversores = F2M.conversores || {};
  const U = () => F2M.utilidades;

  const MAX_FILAS_CSV = 2000;

  // ---------- CSV ----------
  function detectarSeparador(muestra) {
    const primeras = muestra.split("\n").slice(0, 5).join("\n");
    const cuenta = sep => primeras.split(sep).length - 1;
    return ["\t", ";", ","].reduce((mejor, sep) => (cuenta(sep) > cuenta(mejor) ? sep : mejor), ",");
  }

  // Analizador CSV con comillas («"a;b"», comillas dobles escapadas «""»)
  function leerCsv(texto, sep) {
    const filas = [];
    let fila = [], campo = "", comillas = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (comillas) {
        if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
        else if (c === '"') comillas = false;
        else campo += c;
      } else if (c === '"' && campo === "") comillas = true;
      else if (c === sep) { fila.push(campo); campo = ""; }
      else if (c === "\n") { fila.push(campo); filas.push(fila); fila = []; campo = ""; }
      else if (c !== "\r") campo += c;
    }
    if (campo || fila.length) { fila.push(campo); filas.push(fila); }
    return filas.filter(f => f.some(v => v.trim()));
  }

  function csvAMarkdown(texto, ext) {
    const sep = ext === "tsv" ? "\t" : detectarSeparador(texto);
    const filas = leerCsv(texto, sep);
    const avisos = [];
    let usadas = filas;
    if (filas.length > MAX_FILAS_CSV) {
      usadas = filas.slice(0, MAX_FILAS_CSV);
      avisos.push(`La tabla tiene ${filas.length.toLocaleString("es-ES")} filas: se han convertido las ${MAX_FILAS_CSV.toLocaleString("es-ES")} primeras. Para tablas tan grandes, Claude trabaja mejor con el CSV original.`);
    }
    return { markdown: U().tablaMd(usadas), avisos };
  }

  // ---------- Otros ----------
  function bloqueDeCodigo(texto, lenguaje) {
    let t = texto;
    if (lenguaje === "json") {
      try { t = JSON.stringify(JSON.parse(texto), null, 1); } catch (e) { t = texto; }
    }
    const valla = /```/.test(t) ? "~~~~" : "```";
    return `${valla}${lenguaje}\n${t.trim()}\n${valla}`;
  }

  function textoPlano(texto) {
    const limpio = texto.replace(/\r\n?/g, "\n").replace(/\f/g, "\n\n").replace(/\t/g, "    ");
    return U().unirLineasPartidas(limpio);
  }

  const CODIGO = { json: "json", xml: "xml", yaml: "yaml", yml: "yaml", log: "text", ini: "ini", sql: "sql" };
  const TIPOS = { txt: "Texto", text: "Texto", md: "Markdown", markdown: "Markdown", csv: "CSV", tsv: "TSV" };

  async function convertir(bytes, ctx) {
    const ext = U().extension(ctx && ctx.nombre);
    const texto = U().decodificarTexto(bytes);
    if (!texto.trim()) throw new Error("El archivo está vacío.");
    if (ext === "csv" || ext === "tsv") {
      const r = csvAMarkdown(texto, ext);
      return { markdown: r.markdown, avisos: r.avisos, meta: { tipo: TIPOS[ext] } };
    }
    if (CODIGO[ext]) return { markdown: bloqueDeCodigo(texto, CODIGO[ext]), avisos: [], meta: { tipo: ext.toUpperCase() } };
    if (ext === "md" || ext === "markdown") return { markdown: texto, avisos: [], meta: { tipo: "Markdown" } };
    return { markdown: textoPlano(texto), avisos: [], meta: { tipo: TIPOS[ext] || "Texto" } };
  }

  F2M.conversores.texto = {
    tipo: "Texto",
    extensiones: ["txt", "text", "md", "markdown", "csv", "tsv", ...Object.keys(CODIGO)],
    convertir, leerCsv, detectarSeparador, textoPlano
  };
  if (typeof module === "object" && module.exports) module.exports = F2M.conversores.texto;
})(typeof globalThis !== "undefined" ? globalThis : this);
