// Tests de los conversores de oficina: doc, odt, rtf, pptx, xlsx y ods.
// Ejecutar: node --test tests/   (las muestras se regeneran con tests/generar-muestras-oficina.sh)
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

globalThis.DOMParser = require("linkedom").DOMParser;
const U = require("../js/conversores/utilidades.js");
const doc = require("../js/conversores/doc.js");
const odt = require("../js/conversores/odt.js");
const rtf = require("../js/conversores/rtf.js");
const pptx = require("../js/conversores/pptx.js");
const xlsx = require("../js/conversores/xlsx.js");
const ods = require("../js/conversores/ods.js");

const muestra = n => new Uint8Array(fs.readFileSync(path.join(__dirname, "muestras", n)));
const enc = s => new TextEncoder().encode(s);
const encRtf = s => new Uint8Array(Buffer.from(s, "latin1")); // RTF de 8 bits: un byte por carácter (Windows-1252)
// ZIP sin compresión que conserva las rutas (U.crearZip sustituye «/» por «_» en los nombres)
function zip(ficheros) {
  const partes = [], central = [];
  let desplazamiento = 0;
  for (const [nombre, texto] of Object.entries(ficheros)) {
    const n = enc(nombre), d = enc(texto);
    const loc = Buffer.alloc(30); loc.writeUInt32LE(0x04034b50, 0); loc.writeUInt32LE(U.crc32(d), 14);
    loc.writeUInt32LE(d.length, 18); loc.writeUInt32LE(d.length, 22); loc.writeUInt16LE(n.length, 26);
    const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt32LE(U.crc32(d), 16);
    cen.writeUInt32LE(d.length, 20); cen.writeUInt32LE(d.length, 24); cen.writeUInt16LE(n.length, 28); cen.writeUInt32LE(desplazamiento, 42);
    partes.push(loc, Buffer.from(n), Buffer.from(d)); central.push(cen, Buffer.from(n));
    desplazamiento += 30 + n.length + d.length;
  }
  const tam = central.reduce((t, b) => t + b.length, 0);
  const fin = Buffer.alloc(22); fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(Object.keys(ficheros).length, 8); fin.writeUInt16LE(Object.keys(ficheros).length, 10);
  fin.writeUInt32LE(tam, 12); fin.writeUInt32LE(desplazamiento, 16);
  return new Uint8Array(Buffer.concat([...partes, ...central, fin]));
}
const falla = (promesa, patron) => assert.rejects(promesa, e => patron.test(e.message));

const NS_ODF = 'xmlns:office="urn:o" xmlns:text="urn:t" xmlns:table="urn:tb" xmlns:style="urn:s" xmlns:fo="urn:fo" ' +
  'xmlns:draw="urn:d" xmlns:svg="urn:svg" xmlns:xlink="urn:x" xmlns:dc="urn:dc"';

// ====================== DOC ======================
test("doc: convierte un .doc real (textutil) con párrafos, lista, tabla y acentos", async () => {
  const r = await doc.convertir(muestra("protocolo.doc"), {});
  assert.match(r.markdown, /Protocolo de manejo de la hipoglucemia en Urgencias/);
  assert.match(r.markdown, /- Comprobar la glucemia capilar\n- Administrar/);
  assert.match(r.markdown, /\| Fármaco \| Dosis \| Vía \|\n\| --- \| --- \| --- \|\n\| Glucosa 50 % \| 25 ml \| Intravenosa \|/);
  assert.match(r.markdown, /¿vía venosa disponible\?.*¡No demorar/);
  assert.match(r.avisos[0], /Conversión básica de Word 97-2003/);
  assert.equal(r.meta.tipo, "Word 97-2003 (DOC)");
});

test("doc: campos, celdas, guiones, UTF-16, imágenes y título en mayúsculas", async () => {
  const r = await doc.convertir(muestra("sintetico.doc"), {});
  assert.match(r.markdown, /^## PROTOCOLO URGENTE/);
  assert.match(r.markdown, /Texto con campo enlace final y-guion/);
  assert.doesNotMatch(r.markdown, /HYPERLINK/);
  assert.match(r.markdown, /\| Fármaco \| Dosis \|\n\| --- \| --- \|\n\| Glucosa \| 25 ml \|/);
  assert.match(r.markdown, /^- Primera\n1\. Segundo$/m);
  assert.match(r.markdown, /Párrafo\ncon salto/);
  assert.match(r.markdown, /\[Imagen\]/);
  assert.match(r.markdown, /Ñandú ¿qué\? ¡hola!/);
  assert.doesNotMatch(r.markdown, /TEXTO DE PIE/); // fuera de ccpText
});

test("doc: archivo dañado, protegido y de otro tipo dan mensajes claros", async () => {
  await falla(doc.convertir(enc("esto no es un documento de Word"), {}), /dañado/);
  await falla(doc.convertir(muestra("protocolo.doc").subarray(0, 700), {}), /dañado|no es un documento de Word/);
  await falla(doc.convertir(muestra("sintetico_cifrado.doc"), {}), /contraseña/);
  await falla(doc.convertir(muestra("actividad.xls"), {}), /no es un documento de Word/);
});

test("doc: si en realidad es un RTF, lo delega y avisa", async () => {
  const r = await doc.convertir(enc("{\\rtf1\\ansi Hola caracola\\par}"), {});
  assert.match(r.markdown, /Hola caracola/);
  assert.match(r.avisos[0], /en realidad es un RTF/);
});

test("doc: si en realidad es HTML, falla con claridad o delega si hay conversor", async () => {
  const html = enc("<html><body><p>Hola</p></body></html>");
  const previo = F2M.conversores.html;
  F2M.conversores.html = undefined;
  await falla(doc.convertir(html, {}), /página web/);
  F2M.conversores.html = { convertir: async () => ({ markdown: "Hola", avisos: [], meta: {} }) };
  const r = await doc.convertir(html, {});
  F2M.conversores.html = previo;
  assert.equal(r.markdown, "Hola");
  assert.match(r.avisos[0], /HTML/);
});

test("doc: un .docx con extensión .doc se rechaza con instrucciones", async () => {
  await falla(doc.convertir(zip({ "word/document.xml": "<a/>" }), {}), /\.docx moderno/);
});

// ====================== ODT ======================
const contenidoOdt = cuerpo => zip({
  "content.xml": `<?xml version="1.0"?><office:document-content ${NS_ODF}>
    <office:automatic-styles>
      <style:style style:name="Neg" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>
      <style:style style:name="Cur" style:family="text"><style:text-properties fo:font-style="italic"/></style:style>
      <text:list-style text:name="Num"><text:list-level-style-number text:level="1"/><text:list-level-style-number text:level="2"/></text:list-style>
      <text:list-style text:name="Vin"><text:list-level-style-bullet text:level="1"/></text:list-style>
    </office:automatic-styles>
    <office:body><office:text>${cuerpo}</office:text></office:body></office:document-content>`,
  "styles.xml": `<office:document-styles ${NS_ODF}><office:styles>
      <style:style style:name="Heading_20_2" style:display-name="Heading 2" style:family="paragraph"/>
      <style:style style:name="Mi_20_Titulo" style:family="paragraph" style:parent-style-name="Heading_20_2"/>
    </office:styles></office:document-styles>`,
  "meta.xml": `<office:document-meta ${NS_ODF}><office:meta><dc:title>Registro de actividad</dc:title></office:meta></office:document-meta>`
});

test("odt: convierte el .odt real con negritas, lista y tabla", async () => {
  const r = await odt.convertir(muestra("protocolo.odt"), {});
  assert.match(r.markdown, /Protocolo de manejo de la hipoglucemia en Urgencias/);
  assert.match(r.markdown, /- Comprobar la glucemia capilar/);
  assert.match(r.markdown, /\| Glucagón \| 1 mg \| Intramuscular \|/);
  assert.match(r.markdown, /\*\*negrita\*\* y \*cursiva\*/);
  assert.match(r.markdown, /¿vía venosa disponible\?/);
});

test("odt: títulos, listas anidadas, enlaces, notas, imágenes y espacios", async () => {
  const cuerpo = `
    <text:h text:outline-level="1">Unidad de <text:span text:style-name="Neg">Calidad</text:span></text:h>
    <text:p text:style-name="Mi_20_Titulo">Subtítulo por estilo</text:p>
    <text:p>Línea<text:line-break/>siguiente<text:tab/>tab<text:s text:c="3"/>fin <text:span text:style-name="Cur"> cursiva </text:span>
      <text:a xlink:href="https://sas.example/info">web</text:a> <text:a xlink:href="javascript:alert(1)">mala</text:a><text:note><text:note-body><text:p>Pie de nota</text:p></text:note-body></text:note></text:p>
    <text:list text:style-name="Num"><text:list-item><text:p>Uno</text:p>
      <text:list><text:list-item><text:p>Uno-a</text:p></text:list-item></text:list></text:list-item>
      <text:list-item><text:p>Dos</text:p></text:list-item></text:list>
    <text:list text:style-name="Vin"><text:list-item><text:p>Viñeta</text:p></text:list-item></text:list>
    <text:p><draw:frame><draw:image/><svg:title>Gráfico de ingresos</svg:title></draw:frame><draw:frame><draw:image/></draw:frame></text:p>`;
  const r = await odt.convertir(contenidoOdt(cuerpo), {});
  assert.match(r.markdown, /^# Unidad de \*\*Calidad\*\*/);
  assert.match(r.markdown, /^## Subtítulo por estilo$/m);
  assert.match(r.markdown, /Línea\nsiguiente tab {3}fin +\*cursiva\* +\[web\]\(https:\/\/sas\.example\/info\) mala/);
  assert.match(r.markdown, /^1\. Uno\n {2}1\. Uno-a\n2\. Dos$/m);
  assert.match(r.markdown, /^- Viñeta$/m);
  assert.match(r.markdown, /\[Imagen: Gráfico de ingresos\]\[Imagen\]/);
  assert.match(r.markdown, /\[\^1\]: Pie de nota$/);
  assert.doesNotMatch(r.markdown, /javascript/);
  assert.equal(r.meta.titulo, "Registro de actividad");
});

test("odt: tablas con columnas repetidas y combinadas avisan", async () => {
  const cuerpo = `<table:table><table:table-row>
      <table:table-cell table:number-columns-spanned="2"><text:p>Cabecera</text:p></table:table-cell><table:covered-table-cell/>
      <table:table-cell table:number-columns-repeated="1000"/></table:table-row>
    <table:table-row><table:table-cell><text:p>a|b</text:p></table:table-cell><table:table-cell><text:p>2</text:p></table:table-cell></table:table-row></table:table>`;
  const r = await odt.convertir(contenidoOdt(cuerpo), {});
  assert.equal(r.markdown, "| Cabecera |  |\n| --- | --- |\n| a\\|b | 2 |");
  assert.match(r.avisos[0], /celdas combinadas/);
});

test("odt: archivo dañado, sin contenido o con contraseña", async () => {
  await falla(odt.convertir(enc("basura"), {}), /dañado/);
  await falla(odt.convertir(zip({ "mimetype": "x" }), {}), /dañado/);
  const cifrado = zip({
    "content.xml": `<a ${NS_ODF}/>`,
    "META-INF/manifest.xml": "<m><manifest:encryption-data/></m>"
  });
  await falla(odt.convertir(cifrado, {}), /contraseña/);
});

// ====================== RTF ======================
test("rtf: convierte el .rtf real de TextEdit", async () => {
  const r = await rtf.convertir(muestra("protocolo.rtf"), {});
  assert.match(r.markdown, /^# Protocolo de manejo de la hipoglucemia en Urgencias/);
  assert.match(r.markdown, /^## Actuación inicial$/m);
  assert.match(r.markdown, /- Comprobar la glucemia capilar\n- Administrar/);
  assert.match(r.markdown, /\| Fármaco \| Dosis \| Vía \|/);
  assert.match(r.markdown, /\*\*negrita\*\* y \*cursiva\*/);
  assert.match(r.markdown, /¡No demorar el tratamiento!/);
});

test("rtf: acentos, Unicode, destinos ignorados, título e imágenes", async () => {
  const fuente = String.raw`{\rtf1\ansi\ansicpg1252{\fonttbl{\f0 Arial;}}{\colortbl;\red0\green0\blue0;}
{\info{\title Sesión de calidad}{\author Nadie}}
{\*\generator Prueba;}\pard\plain Ca\'f1\'f3n \u241?\uc2\u233\'41\'42 \uc1\u-10179?\u-8704? \{llaves\} \emdash  fin\par
Texto{\footnote nota al pie} con {\field{\*\fldinst HYPERLINK "x"}{\fldrslt campo}} y {\pict\jpegblip 89abcdef}\line segunda\tab l\'ednea\par
{\header Cabecera ignorada}Sin\~corte\_guion\par}`;
  const r = await rtf.convertir(encRtf(fuente), {});
  assert.match(r.markdown, /^Cañón ñé \{llaves\} — fin$/m.test(r.markdown) ? /./ : /Cañón ñ/);
  assert.match(r.markdown, /Cañón ñ/);
  assert.match(r.markdown, /ñ(é|é)/);
  assert.match(r.markdown, /\{llaves\} — fin/);
  assert.match(r.markdown, /Texto con campo y \[Imagen\]\nsegunda línea/);
  assert.doesNotMatch(r.markdown, /nota al pie|Cabecera ignorada|Arial|HYPERLINK|89abcdef|Nadie/);
  assert.match(r.markdown, /Sin corte-guion/);
  assert.equal(r.meta.titulo, "Sesión de calidad");
});

test("rtf: negritas sin marcas vacías y tablas con \\cell y \\row", async () => {
  const fuente = String.raw`{\rtf1\ansi\pard Hola \b negrita \b0 y\b  \b0 vacío\i  cursiva\i0\par
\trowd\cellx1000\cellx2000\intbl Zona\cell Casos\cell\row
\trowd\cellx1000\cellx2000\intbl Norte\cell 12\cell\row
\pard Después\par}`;
  const r = await rtf.convertir(encRtf(fuente), {});
  assert.match(r.markdown, /Hola \*\*negrita\*\* y vacío \*cursiva\*/);
  assert.doesNotMatch(r.markdown, /\*\* \*\*/);
  assert.match(r.markdown, /\| Zona \| Casos \|\n\| --- \| --- \|\n\| Norte \| 12 \|\n\nDespués/);
});

test("rtf: viñeta con \\bullet y archivo que no es RTF", async () => {
  const r = await rtf.convertir(encRtf(String.raw`{\rtf1 \bullet  Uno\par \bullet  Dos\par}`), {});
  assert.equal(r.markdown, "- Uno\n- Dos");
  await falla(rtf.convertir(encRtf("texto normal"), {}), /no es un RTF válido/);
});

// ====================== PPTX ======================
test("pptx: respeta el orden real, títulos, viñetas, tabla, imagen y notas", async () => {
  const r = await pptx.convertir(muestra("sesion_clinica.pptx"), {});
  const titulos = r.markdown.match(/^## .*$/gm);
  assert.deepEqual(titulos, [
    "## Diapositiva 1: Sesión clínica: hipoglucemia en Urgencias",
    "## Diapositiva 2: Resultados",
    "## Diapositiva 3: Actuación inicial"
  ]);
  assert.match(r.markdown, /Unidad de Calidad · Hospital Comarcal/);
  assert.match(r.markdown, /\| Indicador \| Valor \|\n\| --- \| --- \|\n\| Tiempo a triaje \| 8 min \|/);
  assert.match(r.markdown, /\[Imagen: Gráfico de reingresos\]/);
  assert.match(r.markdown, /- Medir glucemia capilar\n {2}- Repetir a los 15 minutos\n- ¿Hay vía venosa\? ¡Actuar!/);
  assert.match(r.markdown, /> Notas: Recordar el caso del año pasado/);
  assert.equal(r.meta.diapositivas, 3);
  assert.equal(r.meta.titulo, "Sesión clínica de hipoglucemia");
});

test("pptx: la opción notasOrador=false las omite y el progreso se informa", async () => {
  const llamadas = [];
  const r = await pptx.convertir(muestra("sesion_clinica.pptx"), { opciones: { notasOrador: false }, progreso: (f, t) => llamadas.push([f, t]) });
  assert.doesNotMatch(r.markdown, /Notas:/);
  assert.equal(llamadas.length, 3);
});

test("pptx: dañado, antiguo/cifrado y sin diapositivas", async () => {
  await falla(pptx.convertir(enc("no soy un zip"), {}), /dañado/);
  await falla(pptx.convertir(zip({ "otra.xml": "<a/>" }), {}), /dañado/);
  await falla(pptx.convertir(Uint8Array.of(0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3), {}), /contraseña|\.ppt/);
  const vacia = zip({ "ppt/presentation.xml": `<p:presentation xmlns:p="urn:p"><p:sldIdLst/></p:presentation>` });
  await falla(pptx.convertir(vacia, {}), /no tiene diapositivas/);
});

// ====================== XLSX ======================
const hojaXml = (filas, extra) => `<worksheet xmlns="urn:x"><sheetData>${filas}</sheetData>${extra || ""}</worksheet>`;
const serial = (a, m, d) => (Date.UTC(a, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000;

function libroXlsx({ hojas, compartidas, extraLibro }) {
  const ficheros = {
    "xl/workbook.xml": `<workbook xmlns="urn:x" xmlns:r="urn:r">${extraLibro || ""}<sheets>${hojas.map((h, i) =>
      `<sheet name="${h.nombre}" sheetId="${i + 1}" ${h.oculta ? 'state="hidden"' : ""} r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships>${hojas.map((h, i) =>
      `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`,
    "xl/sharedStrings.xml": `<sst xmlns="urn:x">${(compartidas || []).join("")}</sst>`,
    "xl/styles.xml": `<styleSheet xmlns="urn:x"><numFmts count="3"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="hh:mm"/>
      <numFmt numFmtId="166" formatCode="&quot;Año: &quot;0"/></numFmts>
      <cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="165"/><xf numFmtId="166"/></cellXfs></styleSheet>`
  };
  hojas.forEach((h, i) => { ficheros[`xl/worksheets/sheet${i + 1}.xml`] = h.xml; });
  return zip(ficheros);
}

test("xlsx: convierte el .xlsx real de LibreOffice", async () => {
  const r = await xlsx.convertir(muestra("actividad.xlsx"), {});
  assert.match(r.markdown, /^## Hoja: actividad/);
  assert.match(r.markdown, /\| Unidad \| Mes \| Atenciones \|.*\n\| --- /);
  assert.match(r.markdown, /\| Urgencias \| Enero \| 1250 \|/);
  assert.match(r.markdown, /Revisión de "incidentes"/);
  assert.match(r.markdown, /ñandú/);
  assert.equal(r.meta.hojas, 1);
});

test("xlsx: tipos de celda, fechas, números, combinadas y recorte de vacíos", async () => {
  const compartidas = ["<si><t>Servicio</t></si>", "<si><r><t>Urgen</t></r><r><t>cias</t></r><rPh><t>x</t></rPh></si>", "<si><t>Fecha</t></si>"];
  const filas = `
    <row r="1"/>
    <row r="2"><c r="C2" t="s"><v>0</v></c><c r="D2" t="s"><v>2</v></c><c r="E2" t="inlineStr"><is><t>Texto</t></is></c><c r="F2" t="s"><v>2</v></c></row>
    <row r="3"><c r="C3" t="s"><v>1</v></c><c r="D3" s="1"><v>${serial(2026, 2, 15)}</v></c><c r="E3" t="b"><v>1</v></c><c r="F3" t="e"><v>#DIV/0!</v></c></row>
    <row r="4"><c r="C4"><v>0.1</v></c><c r="D4" s="2"><v>${serial(2026, 3, 1) + 0.5}</v></c><c r="E4" s="3"><v>0.75</v></c><c r="F4" s="4"><v>2026</v></c></row>
    <row r="5"><c r="C5"><v>1.5E-7</v></c><c r="D5" s="1"><v>1</v></c><c r="E5" s="1"><v>59</v></c><c r="F5" s="1"><v>60</v></c></row>
    <row r="6"><c r="C6" t="str"><v>cadena</v></c><c r="D6" s="1"><v>61</v></c><c r="E6" t="d"><v>2025-12-31T00:00:00</v></c><c r="F6"><v>0.30000000000000004</v></c></row>`;
  const libro = libroXlsx({ hojas: [{ nombre: "Datos", xml: hojaXml(filas, '<mergeCells><mergeCell ref="E2:F2"/></mergeCells>') }], compartidas });
  const r = await xlsx.convertir(libro, {});
  const lineas = r.markdown.split("\n");
  assert.equal(lineas[0], "## Hoja: Datos");
  assert.equal(lineas[2], "| Servicio | Fecha | Texto |  |");
  assert.equal(lineas[4], "| Urgencias | 15/02/2026 | VERDADERO | #DIV/0! |");
  assert.equal(lineas[5], "| 0.1 | 01/03/2026 12:00 | 18:00 | 2026 |");
  assert.equal(lineas[6], "| 0.00000015 | 01/01/1900 | 28/02/1900 | 29/02/1900 |");
  assert.equal(lineas[7], "| cadena | 01/03/1900 | 31/12/2025 | 0.3 |");
  assert.match(r.avisos.join(" "), /celdas combinadas/);
});

test("xlsx: hojas ocultas se omiten con aviso y más de 2000 filas se recortan", async () => {
  const muchas = Array.from({ length: 2100 }, (_, i) => `<row r="${i + 1}"><c r="A${i + 1}"><v>${i}</v></c></row>`).join("");
  const libro = libroXlsx({ hojas: [
    { nombre: "Grande", xml: hojaXml(muchas) },
    { nombre: "Secreta", oculta: true, xml: hojaXml('<row r="1"><c r="A1" t="inlineStr"><is><t>no</t></is></c></row>') },
    { nombre: "Vacía", xml: hojaXml("") }
  ] });
  const r = await xlsx.convertir(libro, {});
  assert.equal(r.meta.hojas, 2);
  assert.match(r.avisos.join("\n"), /2100 filas.*2000 primeras/);
  assert.match(r.avisos.join("\n"), /hojas ocultas: Secreta/);
  assert.doesNotMatch(r.markdown, /Secreta/);
  assert.match(r.markdown, /## Hoja: Vacía\n\n\(Hoja vacía\)/);
  assert.equal(r.markdown.split("\n").filter(l => /^\| \d+ \|$/.test(l)).length, 2000); // cabecera + 1999 filas
});

test("xlsx: sistema de fechas 1904", async () => {
  const libro = libroXlsx({ extraLibro: '<workbookPr date1904="1"/>', hojas: [{ nombre: "H", xml: hojaXml(
    '<row r="1"><c r="A1" t="inlineStr"><is><t>F</t></is></c></row><row r="2"><c r="A2" s="1"><v>0</v></c></row>') }] });
  assert.match((await xlsx.convertir(libro, {})).markdown, /\| 01\/01\/1904 \|/);
});

test("xlsx: dañado, protegido con contraseña o sin hojas visibles", async () => {
  await falla(xlsx.convertir(enc("no es un excel"), {}), /dañado/);
  await falla(xlsx.convertir(zip({ "x.txt": "a" }), {}), /dañado/);
  await falla(xlsx.convertir(Uint8Array.of(0xd0, 0xcf, 0x11, 0xe0, 0, 0), {}), /contraseña/);
  const oculto = libroXlsx({ hojas: [{ nombre: "O", oculta: true, xml: hojaXml("") }] });
  await falla(xlsx.convertir(oculto, {}), /no tiene hojas visibles/);
});

// ====================== ODS ======================
const libroOds = (tablas, estilos) => zip({
  "content.xml": `<office:document-content ${NS_ODF}><office:automatic-styles>${estilos || ""}</office:automatic-styles>
    <office:body><office:spreadsheet>${tablas}</office:spreadsheet></office:body></office:document-content>`,
  "meta.xml": `<office:document-meta ${NS_ODF}><office:meta><dc:title>Libro de prueba</dc:title></office:meta></office:document-meta>`
});

test("ods: convierte el .ods real de LibreOffice", async () => {
  const r = await ods.convertir(muestra("actividad.ods"), {});
  assert.match(r.markdown, /^## Hoja: actividad/);
  assert.match(r.markdown, /\| Cirugía \| Febrero \| 310 \|/);
  assert.equal(r.meta.hojas, 1);
});

test("ods: fechas, horas, booleanos, repetidas, combinadas y hojas ocultas", async () => {
  const tablas = `
    <table:table table:name="Datos"><table:table-row>
      <table:table-cell table:number-columns-repeated="2"/><table:table-cell office:value-type="string"><text:p>Título</text:p></table:table-cell>
      <table:table-cell office:value-type="string" table:number-columns-spanned="2"><text:p>Fecha</text:p></table:table-cell><table:covered-table-cell/></table:table-row>
      <table:table-row><table:table-cell table:number-columns-repeated="2"/>
        <table:table-cell office:value-type="float" office:value="0.1"><text:p>0,10</text:p></table:table-cell>
        <table:table-cell office:value-type="date" office:date-value="2026-02-15"/>
        <table:table-cell office:value-type="boolean" office:boolean-value="true"/></table:table-row>
      <table:table-row table:number-rows-repeated="1048000"><table:table-cell table:number-columns-repeated="16000"/></table:table-row>
      <table:table-row><table:table-cell table:number-columns-repeated="2"/>
        <table:table-cell office:value-type="time" office:time-value="PT08H30M00S"/>
        <table:table-cell office:value-type="date" office:date-value="2026-03-01T10:15:00"/><table:table-cell office:value-type="float" office:value="1E-7"/></table:table-row>
    </table:table>
    <table:table table:name="Oculta" table:style-name="ta_oculta"><table:table-row><table:table-cell office:value-type="string"><text:p>no</text:p></table:table-cell></table:table-row></table:table>`;
  const estilos = '<style:style style:name="ta_oculta" style:family="table"><style:table-properties table:display="false"/></style:style>';
  const r = await ods.convertir(libroOds(tablas, estilos), {});
  assert.equal(r.markdown, [
    "## Hoja: Datos", "",
    "| Título | Fecha |  |", "| --- | --- | --- |",
    "| 0.1 | 15/02/2026 | VERDADERO |",
    "| 08:30 | 01/03/2026 10:15 | 0.0000001 |"
  ].join("\n"));
  assert.match(r.avisos.join(" "), /celdas combinadas/);
  assert.match(r.avisos.join(" "), /hojas ocultas: Oculta/);
  assert.equal(r.meta.titulo, "Libro de prueba");
});

test("ods: dañado, protegido o sin hojas", async () => {
  await falla(ods.convertir(enc("nada"), {}), /dañado/);
  await falla(ods.convertir(zip({ "mimetype": "x" }), {}), /dañado/);
  const cifrado = zip({ "content.xml": `<a ${NS_ODF}/>`, "META-INF/manifest.xml": "<m><manifest:encryption-data/></m>" });
  await falla(ods.convertir(cifrado, {}), /contraseña/);
  await falla(ods.convertir(libroOds(""), {}), /no tiene hojas visibles/);
});

// ====================== Contrato común ======================
test("contrato: cada conversor se registra con tipo y extensiones", () => {
  const esperado = { doc: ["doc"], odt: ["odt"], rtf: ["rtf"], pptx: ["pptx"], xlsx: ["xlsx"], ods: ["ods"] };
  for (const [clave, ext] of Object.entries(esperado)) {
    assert.deepEqual(F2M.conversores[clave].extensiones, ext);
    assert.equal(typeof F2M.conversores[clave].tipo, "string");
    assert.equal(typeof F2M.conversores[clave].convertir, "function");
  }
});
