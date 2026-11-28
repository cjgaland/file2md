// resaltado.test.js — invariancia de texto, escapado y rendimiento del resaltado.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { aHtml, LIMITE } = require("../js/resaltado.js");

// Quita las etiquetas y desescapa las entidades (inverso de aHtml).
function aTexto(html) {
  return html.replace(/<[^>]*>/g, "")
    .replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}
const invariante = (md, etiqueta) => assert.equal(aTexto(aHtml(md)), md, etiqueta || "el texto debe conservarse");

const SINTETICO = [
  "---", "titulo: \"Guía\"", "fecha: 2026-01-02", "---", "",
  "# Título 1", "## Título 2", "###### Título 6", "#sin espacio", "",
  "- viñeta **negrita** y *cursiva* y _otra_", "* otra", "+ más", "1. uno", "2) dos", "a) letra",
  "> cita con `código` y [enlace](http://x.es/a?b=1&c=2)", ">> anidada",
  "| a | b |", "| --- | :-: |", "| **x** | `y` |", "",
  "<!-- Página 3 -->", "[Imagen]", "[Imagen: gráfico de barras]", "---", "***", "",
  "```js", "const a = \"<b>\" && 1; **no**", "```", "~~~", "texto", "~~~", "fin"
].join("\n");

const RAROS = [
  "**sin cerrar", "*", "_", "__", "****", "a * b * c", "2 * 3 * 4", "snake_case_word", "<script>alert(1)</script>",
  "&amp; ya escapado &lt;b&gt;", "\tcon\ttabuladores\t", "línea\r\ncon CRLF\r\n", "\r", "fin\n\n\n", "", "\n",
  "```sin cerrar\nmás", "---\nsin cierre", "---\n---", "[a](b", "[a]( ) [b](c) [Imagen", "<!-- sin cerrar",
  "`a` `` b `` ``` c", "\\*escapado\\* \\`", "| solo |", "|", "> ", "#", "####### siete", "- ", "1.", "a)",
  "  - sangrado **b** _c_", "emoji 😀 **ñ** “comillas”", "\u00A0espacio duro", "\"comillas\" 'simples'"
];

test("invariancia: caso sintético con todos los elementos", () => invariante(SINTETICO));

test("invariancia: casos raros", () => {
  for (const caso of RAROS) invariante(caso, JSON.stringify(caso));
});

test("invariancia: todos los prefijos del sintético", () => {
  for (let i = 0; i <= SINTETICO.length; i += 3) invariante(SINTETICO.slice(0, i), "prefijo " + i);
});

test("invariancia: Markdown reales que genera la app", async () => {
  const { cargar } = require("./entorno.js");
  const { convertir } = await cargar();
  for (const nombre of ["guia_sepsis_chrome.pdf", "guia_sepsis.docx", "sesion_clinica.pptx"]) {
    const md = (await convertir(nombre)).final;
    assert.ok(md.length > 100, nombre);
    invariante(md, nombre);
  }
});

test("<script> sale escapado y no queda ninguna etiqueta ajena", () => {
  const html = aHtml("<script>alert(\"x\")</script>");
  assert.ok(!html.includes("<script"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("&quot;x&quot;"));
  assert.equal(html.replace(/<\/?span[^>]*>/g, "").includes("<"), false);
});

test("clases principales", () => {
  const h = aHtml(SINTETICO);
  for (const c of ["r-cabecera", "r-clave", "r-titulo", "r-t1", "r-t2", "r-t6", "r-marca", "r-negrita", "r-cursiva",
    "r-codigo", "r-bloque", "r-tabla", "r-tabla-sep", "r-enlace", "r-url", "r-comentario", "r-imagen", "r-cita", "r-regla"]) {
    assert.ok(h.includes('"' + c + '"') || h.includes(" " + c + '"') || h.includes('"' + c + " "), c);
  }
  assert.ok(aHtml("a * b * c").indexOf("r-cursiva") < 0, "asteriscos con espacios no son cursiva");
  assert.ok(aHtml("snake_case_word").indexOf("r-cursiva") < 0, "guion bajo intrapalabra no es cursiva");
  assert.ok(aHtml("```\n# no título\n**no**\n```").indexOf("r-titulo") < 0, "nada se resalta dentro de un bloque");
  assert.ok(aHtml("x\n---\ny").includes('"r-regla"'));
  assert.ok(!aHtml("---\na: 1\n---").includes("r-regla"), "la cabecera YAML no es regla");
  assert.equal(LIMITE, 400000);
});

test("rendimiento: 300 KB en menos de 60 ms", () => {
  let md = "";
  while (md.length < 300000) md += SINTETICO + "\nTexto largo con **negrita**, *cursiva*, `código` y [enlace](http://x.es) repetido para rellenar.\n";
  md = md.slice(0, 300000);
  aHtml(md); // calentamiento del JIT
  const veces = [];
  for (let i = 0; i < 5; i++) {
    const t0 = process.hrtime.bigint();
    aHtml(md);
    veces.push(Number(process.hrtime.bigint() - t0) / 1e6);
  }
  const mejor = Math.min(...veces);
  console.log("resaltado 300 KB: " + mejor.toFixed(1) + " ms (mejor de 5)");
  assert.ok(mejor < 60, "tardó " + mejor.toFixed(1) + " ms");
  // Entradas patológicas: marcadores sin cerrar en una sola línea
  for (const parte of ["**a ", "*a ", "[a](", "`", "_a ", "<!-- ", "[Imagen "]) {
    const t0 = process.hrtime.bigint();
    aHtml(parte.repeat(60000));
    assert.ok(Number(process.hrtime.bigint() - t0) / 1e6 < 200, "patológico " + parte);
  }
});
