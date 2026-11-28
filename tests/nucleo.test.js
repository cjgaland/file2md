// Tests del núcleo: utilidades, HTML (y Google Docs pegado), texto/CSV, Word y despachador.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { cargar } = require("./entorno.js");

test("utilidades: decodifica UTF-8, Windows-1252 y UTF-16 con BOM", async () => {
  const { F2M } = await cargar();
  const U = F2M.utilidades;
  assert.equal(U.decodificarTexto(new TextEncoder().encode("Señal ¿ok?")), "Señal ¿ok?");
  assert.equal(U.decodificarTexto(new Uint8Array([0x61, 0xf1, 0x6f])), "año");                 // Windows-1252
  assert.equal(U.decodificarTexto(new Uint8Array([0xff, 0xfe, 0x68, 0x00, 0xed, 0x00])), "hí"); // UTF-16LE
});

test("utilidades: tabla Markdown rellena columnas y protege «|»", async () => {
  const { F2M } = await cargar();
  const md = F2M.utilidades.tablaMd([["A", "B"], ["1|2"], ["x", "y", "z"]]);
  assert.equal(md, "| A | B |  |\n| --- | --- | --- |\n| 1\\|2 |  |  |\n| x | y | z |");
});

test("utilidades: el ZIP creado se puede volver a leer (nombres repetidos y acentos)", async () => {
  const { F2M } = await cargar();
  const U = F2M.utilidades;
  const zip = U.crearZip([{ nombre: "acta.md", texto: "uno" }, { nombre: "acta.md", texto: "dos" }, { nombre: "guía:urgencias.md", texto: "ñ" }]);
  const z = U.abrirZip(zip);
  assert.deepEqual(z.nombres(), ["acta.md", "acta (2).md", "guía_urgencias.md"]);
  assert.equal(await z.texto("acta (2).md"), "dos");
  assert.equal(await z.texto("guía_urgencias.md"), "ñ");
  assert.throws(() => U.abrirZip(new Uint8Array([1, 2, 3])), /dañado/);
});

test("utilidades: limpieza para IA (imágenes, URLs, base64, viñetas, líneas en blanco)", async () => {
  const { F2M } = await cargar();
  const U = F2M.utilidades;
  const md = "# T\n\n\n\n• uno\n![logo](a.png) y ![](data:image/png;base64,AAAA)\n[web](https://ejemplo.es)  \u00ADfin";
  assert.equal(U.limpiarMarkdown(md), "# T\n\n- uno\n[Imagen: logo] y [Imagen]\n[web](https://ejemplo.es) fin\n");
  assert.equal(U.limpiarMarkdown("![](x.png)\n\ntexto", { imagenes: "quitar" }), "texto\n");
  assert.equal(U.limpiarMarkdown("ver [web](https://a.es/b_(c))", { quitarUrls: true }), "ver web\n");
});

test("utilidades: cabecera YAML entrecomilla valores con dos puntos", async () => {
  const { F2M } = await cargar();
  const y = F2M.utilidades.cabeceraYAML({ titulo: "Sepsis: guía", origen: "a.pdf", paginas: 3, vacio: "" });
  assert.equal(y, '---\ntitulo: "Sepsis: guía"\norigen: a.pdf\npaginas: 3\n---\n\n');
  assert.equal(F2M.utilidades.cabeceraYAML({}), "");
});

test("utilidades: estimación de tokens y unión de líneas partidas", async () => {
  const { F2M } = await cargar();
  const U = F2M.utilidades;
  assert.equal(U.estimarTokens(""), 0);
  assert.ok(U.estimarTokens("hola ".repeat(100)) > U.estimarTokens("hola ".repeat(10)));
  assert.equal(U.unirLineasPartidas("El trata-\nmiento es\ncorrecto.\nOtra frase"), "El tratamiento es correcto.\nOtra frase");
});

test("html: texto pegado desde Google Docs conserva negritas, títulos y tablas", async () => {
  const { F2M } = await cargar();
  const html = '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1234"><h2>Dosis</h2>' +
    '<p><span style="font-weight:700">Atención:</span><span style="font-weight:400"> revisar</span></p>' +
    "<table><tr><td><p>Fármaco</p></td><td><p>Dosis</p></td></tr><tr><td>Glucagón</td><td>1 mg</td></tr></table></b>";
  const r = F2M.conversor.convertirPegado({ html }, {});
  assert.equal(r.meta.tipo, "Google Docs (pegado)");
  assert.match(r.markdown, /^## Dosis/m);
  assert.match(r.markdown, /\*\*Atención:\*\* revisar/);
  assert.match(r.markdown, /\| Fármaco \| Dosis \|\n\| --- \| --- \|\n\| Glucagón \| 1 mg \|/);
});

test("html: tablas de maquetación, enlaces peligrosos, imágenes y basura", async () => {
  const { F2M } = await cargar();
  const H = F2M.conversores.html;
  const html = "<script>alert(1)</script><table><tr><td><p>Solo texto</p></td></tr></table>" +
    '<p><a href="javascript:alert(1)">pulsa</a> <a href="https://sas.es">SAS</a> <img src="x.png" alt="Logo"></p>';
  const { markdown } = H.htmlAMarkdown(html, {});
  assert.doesNotMatch(markdown, /alert|javascript|\|/);
  assert.match(markdown, /Solo texto/);
  assert.match(markdown, /pulsa \[SAS\]\(https:\/\/sas\.es\) \[Imagen: Logo\]/);
});

test("texto: CSV con «;» y comillas → tabla; JSON → bloque de código", async () => {
  const { F2M } = await cargar();
  const T = F2M.conversores.texto;
  const csv = new TextEncoder().encode('Servicio;Pacientes\n"Urgencias; adultos";120\nUCI;8\n');
  const r = await T.convertir(csv, { nombre: "actividad.csv" });
  assert.equal(r.markdown, "| Servicio | Pacientes |\n| --- | --- |\n| Urgencias; adultos | 120 |\n| UCI | 8 |");
  const j = await T.convertir(new TextEncoder().encode('{"a":1}'), { nombre: "datos.json" });
  assert.equal(j.markdown, '```json\n{\n "a": 1\n}\n```');
  await assert.rejects(T.convertir(new Uint8Array([32, 10]), { nombre: "vacio.txt" }), /vacío/);
});

test("despachador: detecta el formato por el contenido y da errores comprensibles", async () => {
  const { F2M, muestra } = await cargar();
  const C = F2M.conversor;
  assert.equal(await C.elegirConversor("renombrado.doc", muestra("guia_sepsis.docx")), "docx");
  assert.equal(await C.elegirConversor("sin_extension", muestra("guia_sepsis_word.pdf")), "pdf");
  assert.equal(await C.elegirConversor("nota.txt", new TextEncoder().encode("hola")), "texto");
  await assert.rejects(C.elegirConversor("hoja.xls", muestra("actividad.xls")), /Excel antiguo/);
  await assert.rejects(C.elegirConversor("libro.pages", new Uint8Array([1, 2])), /Pages/);
  await assert.rejects(C.elegirConversor("raro.bin", new Uint8Array([0, 1, 2, 0])), /No se reconoce/);
  await assert.rejects(C.convertirArchivo({ nombre: "vacio.pdf", bytes: new Uint8Array() }), /vacío/);
});

test("despachador: resultado final con y sin cabecera de metadatos", async () => {
  const { F2M } = await cargar();
  const r = { markdown: "## Objetivo\n\nTexto", meta: { tipo: "Texto" } };
  const con = F2M.conversor.finalizar(r, "mi_protocolo.txt", {});
  assert.match(con, /^---\ntitulo: Objetivo\norigen: mi_protocolo.txt\nformato: Texto\nconvertido: \d{4}-\d{2}-\d{2}\n---\n\n## Objetivo/);
  assert.equal(F2M.conversor.finalizar(r, "x.txt", { cabecera: false }), "## Objetivo\n\nTexto\n");
});

test("ocr: el texto reconocido se estructura en títulos, párrafos y listas", async () => {
  const { F2M } = await cargar();
  const md = F2M.ocr.textoOcrAMarkdown("PROTOCOLO DE HIPOGLUCEMIA\nComprobar la glucemia.\nAdministrar 15 g de\nhidratos.\n\n• uno\n• dos\n\nEl trata-\nmiento sigue");
  assert.equal(md, "## PROTOCOLO DE HIPOGLUCEMIA\n\nComprobar la glucemia.\n\nAdministrar 15 g de hidratos.\n\n- uno\n- dos\n\nEl tratamiento sigue");
});

test("datos: las opciones guardadas se validan por tipo y clave", async () => {
  const { F2M } = await cargar();
  require("../js/datos.js");
  const v = F2M.datos.validarOpciones({ ocr: "si", cabecera: false, intruso: 1 });
  assert.equal(v.ocr, true);
  assert.equal(v.cabecera, false);
  assert.equal(v.intruso, undefined);
});

test("docx: títulos, listas, negritas y tablas de un Word real", async () => {
  const { F2M, convertir } = await cargar();
  const r = await convertir("guia_sepsis.docx");
  assert.equal(r.clave, "docx");
  assert.match(r.final, /^# Guía de actuación ante la sepsis en Urgencias$/m);
  assert.match(r.final, /^## 2\. Criterios de activación del código sepsis$/m);
  assert.match(r.final, /^- Lactato sérico superior a 2 mmol\/l\.$/m);
  assert.match(r.final, /^\*\*Atención:\*\* en pacientes/m);
  assert.match(r.final, /^\| Desconocido \| Meropenem 1 g IV \| Consultar con Enfermedades Infecciosas \|$/m);
  const roto = new Uint8Array([0x50, 0x4b, 3, 4, 0, 0, 0]);
  await assert.rejects(F2M.conversores.docx.convertir(roto, { nombre: "roto.docx" }), /dañado|válido/);
});

test("acciones: unir varios .md respeta la jerarquía de títulos", async () => {
  const { F2M } = await cargar();
  require("../js/vista-previa.js");
  require("../js/acciones.js");
  const r = F2M.acciones.unir([
    { nombre: "a.docx", markdown: "---\ntitulo: Guía\nformato: Word\n---\n\n# Guía\n\n## Intro\n\ntexto" },
    { nombre: "b.pptx", markdown: "## Diapositiva 1\n\nx" },
    { nombre: "c.md", markdown: "# Uno\n\n# Dos\n\n## Sub" }
  ]);
  const titulos = r.split("\n").filter(l => /^#/.test(l));
  assert.deepEqual(titulos, ["# Guía", "## Intro", "# b", "## Diapositiva 1", "# c", "## Uno", "## Dos", "### Sub"]);
  assert.match(r, /^---\ntitulo: Recopilación de documentos\ndocumentos: 3\n/);
  assert.equal(F2M.acciones.nombreMd("Informe: final.v2.docx"), "Informe_ final.v2.md");
});

test("utilidades: un ZIP que declara un tamaño descomprimido enorme se rechaza", async () => {
  const { F2M } = await cargar();
  const U = F2M.utilidades;
  const zip = U.crearZip([{ nombre: "a.xml", texto: "x" }]);
  // Falsea el tamaño descomprimido declarado en el directorio central (400 MB)
  const dv = new DataView(zip.buffer);
  for (let i = zip.length - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x02014b50) { dv.setUint32(i + 24, 400 * 1024 * 1024, true); break; }
  assert.throws(() => U.abrirZip(zip), /demasiado/);
});

test("acciones: la cabecera se actualiza con los metadatos sin tocar el cuerpo", async () => {
  const { F2M } = await cargar();
  require("../js/vista-previa.js");
  require("../js/acciones.js");
  const md = "---\ntitulo: Guía\norigen: g.pdf\nconvertido: 2026-11-28\n---\n\n# Guía\n\nTexto editado a mano.\n";
  const r = F2M.acciones.conCabecera(md, { servicio: "Urgencias", vigencia: "2027-12-31", version_documento: "", titulo: "Guía de sepsis" });
  assert.equal(r, "---\ntitulo: Guía de sepsis\norigen: g.pdf\nservicio: Urgencias\nvigencia: 2027-12-31\nconvertido: 2026-11-28\n---\n\n# Guía\n\nTexto editado a mano.\n");
  assert.equal(F2M.acciones.conCabecera("# Sin cabecera\n", { servicio: "UCI" }), "---\nservicio: UCI\n---\n\n# Sin cabecera\n");
});

test("acciones: dividir por capítulos crea un .md autónomo por apartado", async () => {
  const { F2M } = await cargar();
  require("../js/vista-previa.js");
  require("../js/acciones.js");
  const md = "---\ntitulo: Guía de sepsis\norigen: g.pdf\n---\n\n# Guía de sepsis\n\n" + "Introducción larga del documento que merece su propia parte. ".repeat(6) + "\n\n## 1. Criterios\n\nA\n\n```\n## no es un título\n```\n\n## 2. Tratamiento\n\nB\n";
  const partes = F2M.acciones.dividir(md, "guía sepsis.pdf");
  assert.deepEqual(partes.map(p => p.nombre), ["guía sepsis_01_introduccion.md", "guía sepsis_02_1-criterios.md", "guía sepsis_03_2-tratamiento.md"]);
  assert.match(partes[1].texto, /^---\ntitulo: "Guía de sepsis — 1. Criterios"\norigen: g.pdf\nparte: 2 de 3\n---\n\n# Guía de sepsis\n\n\*Parte 2 de 3\*\n\n## 1. Criterios\n\nA\n\n```\n## no es un título\n```\n$/);
  assert.deepEqual(F2M.acciones.dividir("# Solo un título\n\ntexto", "x.md"), []);
});

test("calidad: semáforo según el tipo de conversión", async () => {
  const { F2M, convertir } = await cargar();
  require("../js/calidad.js");
  const Q = F2M.calidad;
  const docx = await convertir("guia_sepsis.docx");
  assert.equal(Q.evaluar(docx, docx.final).nivel, "alta");
  const pdf = await convertir("guia_sepsis_chrome.pdf");
  const ev = Q.evaluar(pdf, pdf.final);
  assert.equal(ev.nivel, "media");
  assert.ok(ev.motivos.some(m => /tablas reconstruidas/.test(m)));
  assert.equal(Q.evaluar({ clave: "pdf", meta: { paginas: 3, escaneadas: 2, paginasOcr: 0 } }, "# x\n\n" + "texto ".repeat(20)).nivel, "baja");
  assert.equal(Q.evaluar({ clave: "imagen", meta: { confianzaOcr: 40 } }, "texto ".repeat(20)).nivel, "baja");
  assert.deepEqual(Q.tokensDelOriginal({ clave: "pdf", meta: { paginas: 2 } }), { desde: 3000, hasta: 6000, etiqueta: "PDF (2 pág.)" });
  assert.equal(Q.tokensDelOriginal({ clave: "imagen", meta: { ancho: 4032, alto: 3024 } }).desde, 1533);
  assert.match(Q.instruccionClaude("guía.pdf"), /^Transcribe íntegramente el documento adjunto \(«guía.pdf»\)/);
});
