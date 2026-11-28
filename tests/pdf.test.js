// Tests del motor de PDF: orden de lectura, márgenes, columnas, títulos, listas y tablas.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { cargar } = require("./entorno.js");

test("PDF de Chrome: quita encabezado y pie, y reconstruye la estructura", async () => {
  const { convertir } = await cargar();
  const r = await convertir("guia_sepsis_chrome.pdf");
  const md = r.final;
  assert.equal(r.meta.paginas, 2);
  assert.doesNotMatch(md, /file:\/\/|\d{1,2}\/\d{1,2}\/\d{2},/, "no deben quedar encabezados ni pies de Chrome");
  assert.match(md, /^# Guía de actuación ante la sepsis en Urgencias$/m);
  assert.match(md, /^### 3\.1\. Antibioterapia empírica orientativa$/m);
  assert.match(md, /^- Frecuencia respiratoria igual o superior a 22 respiraciones por minuto\.$/m, "viñetas dibujadas como gráfico");
  assert.match(md, /^4\. Iniciar fluidoterapia/m);
  assert.match(md, /\*\*Atención:\*\*/);
  assert.match(md, /^\| Desconocido \| Meropenem 1 g IV \| Consultar con Enfermedades Infecciosas \|$/m, "tabla partida entre páginas");
  assert.match(md, /Paciente · Versión 3/, "un «·» a mitad de frase no es una viñeta");
});

test("PDF estilo Word: interlineado 1,5, viñetas de símbolo y celdas de varias líneas", async () => {
  const { convertir } = await cargar();
  const md = (await convertir("guia_sepsis_word.pdf")).final;
  assert.match(md, /^- Presión arterial sistólica inferior a 100 mmHg o descenso superior a 40 mmHg respecto a la basal\.$/m);
  assert.match(md, /^La sepsis es una disfunción[^\n]+profesionales\.$/m, "párrafo completo en una sola línea");
  assert.match(md, /^\| Lactato medido en la primera hora \| ≥ 85 % \| Semestral \|$/m);
  assert.equal((md.match(/^\| --- /gm) || []).length, 2, "dos tablas");
});

test("PDF a dos columnas: lee la izquierda antes que la derecha", async () => {
  const { convertir } = await cargar();
  const r = await convertir("articulo_dos_columnas.pdf");
  const md = r.final;
  const orden = ["## Introducción", "## Métodos", "## Resultados", "## Discusión"].map(t => md.indexOf(t));
  assert.ok(orden.every((p, i) => p > 0 && (i === 0 || p > orden[i - 1])), "secciones en orden de lectura");
  assert.doesNotMatch(md, /^- Durante el periodo/m, "los párrafos de la columna derecha no son una lista");
  assert.ok(r.avisos.some(a => /dos columnas/.test(a)));
});

test("PDF: marcas de página opcionales y márgenes conservados si se pide", async () => {
  const { convertir } = await cargar();
  const con = (await convertir("guia_sepsis_chrome.pdf", { marcarPaginas: true })).final;
  assert.match(con, /<!-- Página 1 -->[\s\S]*<!-- Página 2 -->/);
  const sinQuitar = (await convertir("guia_sepsis_chrome.pdf", { quitarMargenes: false })).final;
  assert.match(sinQuitar, /1\/2/);
});

test("PDF dañado: mensaje comprensible", async () => {
  const { F2M } = await cargar();
  const roto = new TextEncoder().encode("%PDF-1.7\nesto no es un pdf");
  await assert.rejects(F2M.conversores.pdf.convertir(roto, { nombre: "roto.pdf" }), /PDF/);
});

test("pdf-lineas: números de página y cabeceras repetidas", async () => {
  const { F2M } = await cargar();
  const L = F2M.pdfLineas;
  for (const t of ["3", "Página 2 de 10", "pág. 4", "- 7 -", "iv", "Page 3/9"]) assert.ok(L.esNumeroDePagina(t), t);
  assert.ok(!L.esNumeroDePagina("2026 fue un año"));
  const pagina = (n, extra) => ({ alto: 800, lineas: [
    { y: 30, texto: "Hospital Comarcal · Protocolo" }, { y: 400, texto: extra }, { y: 780, texto: `Página ${n} de 3` }] });
  const r = L.quitarCabecerasYPies([pagina(1, "uno"), pagina(2, "dos"), pagina(3, "tres")]);
  assert.equal(r.quitadas, 6);
  assert.deepEqual(r.paginas.map(p => p.lineas.map(l => l.texto)), [["uno"], ["dos"], ["tres"]]);
});

test("pdf-bloques: interlineado, marcadores de lista y unión de guiones", async () => {
  const { F2M } = await cargar();
  const B = F2M.pdfBloques;
  const lineas = [0, 17, 34, 58, 75].map((y, i) => ({ pagina: 1, columna: -1, y, s: 11, texto: "x" + i }));
  assert.equal(B.calcularInterlineado(lineas), 1.55);
  assert.deepEqual(B.marcadorDeLista("\uF0B7 Texto"), { marca: "-", largo: 2 });
  assert.deepEqual(B.marcadorDeLista("b) Opción"), { marca: "b)", largo: 3 });
  assert.equal(B.marcadorDeLista("2026 fue un año"), null);
  const unidos = B.unirRuns([{ t: "el trata-", b: false }], [{ t: "miento", b: false }]);
  assert.equal(B.runsATexto(unidos), "el tratamiento");
  assert.equal(B.runsATexto([{ t: "Dosis:", b: true }, { t: " 1 mg", b: false }]), "**Dosis:** 1 mg");
});
