// anonimizar.test.js — detección de datos personales, marcas coherentes y aplicación.
// Todos los datos son ficticios.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const M = require("../js/anonimizar-marcas.js");

const INFORME = [
  "---",
  'titulo: "Informe de alta de María López Ruiz"',
  'origen: "Informe_Maria_Lopez_Ruiz.pdf"',
  "convertido: 2026-11-28",
  "---",
  "",
  "# Informe de alta",
  "",
  "**Paciente:** María López Ruiz · DNI: 12345678Z · NUHSA AN0123456789",
  "NHC: 0045821 · F. nacimiento: 03/05/1958 · Teléfono: 600 123 456",
  "Domicilio: C/ Mayor 12, 14550 Montilla. Correo: maria.lopez@ejemplo.es",
  "",
  "| Familiar | Antonio Gil Mora (hijo) |",
  "|---|---|",
  "| Teléfono | 957 01 01 01 |",
  "",
  "MARÍA LÓPEZ RUIZ acude por disnea. María refiere empeoramiento desde el 12/11/2026.",
  "Valorada por la Dra. Ana Torres Vega en el Hospital Reina Sofía. Cruz Roja la trasladó.",
  "",
  "Fdo.: Dra. Ana Torres Vega"
].join("\n");

const detectar = (md, opciones) => M.detectar(md, opciones);
const porValor = (grupos, valor) => grupos.find(g => g.valor === valor);
const valores = (grupos, tipo) => grupos.filter(g => !tipo || g.tipo === tipo).map(g => g.valor);

function anonimizar(md, dic, opciones) {
  const grupos = detectar(md, opciones);
  const { dic: nuevo, marcas } = M.asignarMarcas(dic || M.diccionarioVacio(), grupos);
  const seleccion = new Set(grupos.filter(g => g.marcado).map(g => g.clave));
  return Object.assign(M.aplicar(md, grupos, seleccion, marcas), { grupos, marcas, seleccion, dic: nuevo });
}

// ---------- Detección ----------
test("detecta los identificadores de un informe clínico", () => {
  const g = detectar(INFORME);
  assert.equal(porValor(g, "12345678Z").tipo, "dni");
  assert.equal(porValor(g, "AN0123456789").tipo, "nuhsa");
  assert.equal(porValor(g, "0045821").tipo, "nhc");
  assert.equal(porValor(g, "03/05/1958").tipo, "fechaNac");
  assert.equal(porValor(g, "600 123 456").tipo, "tel");
  assert.equal(porValor(g, "957 01 01 01").tipo, "tel");
  assert.equal(porValor(g, "maria.lopez@ejemplo.es").tipo, "email");
  assert.equal(porValor(g, "C/ Mayor 12, 14550 Montilla").tipo, "direccion");
});

test("nombres con su papel: paciente, familiar y profesional", () => {
  const g = detectar(INFORME);
  assert.equal(porValor(g, "María López Ruiz").rol, "PACIENTE");
  assert.equal(porValor(g, "Antonio Gil Mora").rol, "FAMILIAR");
  assert.equal(porValor(g, "Ana Torres Vega").rol, "PROFESIONAL");
});

test("el nombre se busca en todo el documento: mayúsculas, sin tildes, guiones bajos y partes sueltas", () => {
  const g = detectar(INFORME);
  const maria = porValor(g, "María López Ruiz");
  assert.equal(maria.apariciones.length, 4, "título, origen, etiqueta y en mayúsculas");
  const parte = porValor(g, "María");
  assert.ok(parte, "«María refiere…» debe proponerse");
  assert.equal(parte.padre, maria.clave);
});

test("no confunde lugares ni instituciones con personas", () => {
  const md = "Derivada al Hospital Reina Sofía y al Hospital Universitario Virgen del Rocío. " +
    "La Cruz Roja colabora con San Juan de Dios. Hospital Carlos Haya. Centro de Salud Lucía Ortega.";
  assert.deepEqual(valores(detectar(md), "persona"), []);
});

test("protocolo: tabla de fármacos, etiquetas genéricas, cifras y fechas de revisión", () => {
  const md = [
    "# Protocolo de sepsis", "", "Fecha de revisión: 12/03/2024. Versión 3.", "",
    "| Nombre | Dosis | Vía |", "|---|---|---|", "| Paracetamol | 1 g | IV |", "| Ceftriaxona | 2 g | IV |", "",
    "Nombre: Guía de práctica clínica", "Responsable: Unidad de Calidad", "Paciente Pluripatológico Complejo",
    "Plaquetas 150.000. Presupuesto 1.700.000.000 €. Llame al 061.", "", "## Autores", "", "- Juan Pérez García (FEA Urgencias)"
  ].join("\n");
  const g = detectar(md);
  assert.deepEqual(valores(g.filter(x => x.tipo !== "fecha" && x.tipo !== "persona")), [], "sin identificadores");
  assert.deepEqual(valores(g, "persona"), ["Juan Pérez García"], "solo el autor, como persona");
  assert.equal(porValor(g, "Juan Pérez García").rol, "PERSONA");
  assert.equal(porValor(g, "12/03/2024").marcado, false, "otras fechas: desmarcadas");
});

test("listado de Excel: columnas Paciente, DNI y Teléfono", () => {
  const md = [
    "| Paciente | DNI | Teléfono | Diagnóstico |", "|---|---|---|---|",
    "| LÓPEZ RUIZ, MARÍA | 12345678Z | 600123456 | EPOC |",
    "| Xiomara Quispe | 87654321X | 611222333 | Asma |"
  ].join("\n");
  const g = detectar(md);
  assert.deepEqual(valores(g, "persona").sort(), ["LÓPEZ RUIZ, MARÍA", "Xiomara Quispe"]);
  assert.equal(porValor(g, "Xiomara Quispe").rol, "PACIENTE");
  assert.deepEqual(valores(g, "dni").sort(), ["12345678Z", "87654321X"]);
  assert.deepEqual(valores(g, "tel").sort(), ["600123456", "611222333"]);
  assert.ok(!porValor(g, "EPOC"));
});

test("etiqueta en una línea y valor en la siguiente (PDF convertido)", () => {
  const g = detectar("**Paciente:**\nJosefa Moreno Castro\n\nDomicilio:\nAvda. de América 23, 2º B");
  assert.equal(porValor(g, "Josefa Moreno Castro").rol, "PACIENTE");
  assert.equal(valores(g, "direccion").length, 1);
});

test("la cabecera YAML solo se revisa en título y origen", () => {
  assert.deepEqual(detectar("---\ntitulo: Guía\nconvertido: 2026-11-28\nvigencia: 2027-01-01\n---\n\nTexto."), []);
});

test("la misma fecha de nacimiento escrita de otra forma es el mismo dato", () => {
  const g = detectar("Fecha de nacimiento: 03/05/1958\n\nNacida el 3 de mayo de 1958 en Córdoba.");
  const fechas = g.filter(x => x.tipo === "fechaNac");
  assert.equal(fechas.length, 1);
  assert.equal(fechas[0].apariciones.length, 2);
});

test("tarjeta bancaria solo si cumple Luhn; DNI con puntos; NIE", () => {
  const g = detectar("Tarjeta 4111 1111 1111 1111 y 1234 5678 9012 3456. DNI 12.345.678-Z. NIE X1234567L.");
  assert.deepEqual(valores(g, "tarjeta"), ["4111 1111 1111 1111"]);
  assert.deepEqual(valores(g, "dni"), ["12.345.678-Z"]);
  assert.deepEqual(valores(g, "nie"), ["X1234567L"]);
});

test("términos que añade el usuario (persona u otro dato)", () => {
  const md = "Vive en la aldea de Montecillo con Paco. El vecino Paco la visita. Hospital de Montilla.";
  const g = detectar(md, { terminos: [{ texto: "Paco", rol: "FAMILIAR" }, { texto: "aldea de montecillo", rol: "OTRO" }] });
  assert.equal(porValor(g, "Paco").apariciones.length, 2);
  assert.equal(porValor(g, "Paco").rol, "FAMILIAR");
  assert.equal(porValor(g, "aldea de Montecillo").tipo, "otro");
});

// ---------- Marcas y aplicación ----------
test("sustituye por marcas coherentes y respeta lo desmarcado", () => {
  const r = anonimizar(INFORME);
  assert.ok(!/María|MARÍA|López|12345678Z|AN0123|0045821|600 123|maria\.lopez|Antonio|Torres/.test(r.markdown));
  assert.match(r.markdown, /\*\*Paciente:\*\* \[PACIENTE 1\] · DNI: \[DNI\] · NUHSA \[NUHSA\]/);
  assert.match(r.markdown, /\[PACIENTE 1\] acude por disnea\. \[PACIENTE 1\] refiere/);
  assert.match(r.markdown, /Teléfono: \[TELÉFONO\]/);
  assert.match(r.markdown, /\| Teléfono \| \[TELÉFONO 2\] \|/);
  assert.match(r.markdown, /Fdo\.: Dra\. \[PROFESIONAL 1\]/);
  assert.match(r.markdown, /\[FAMILIAR 1\] \(hijo\)/);
  assert.match(r.markdown, /desde el 12\/11\/2026/, "las otras fechas no se tocan si no se marcan");
  assert.match(r.markdown, /Hospital Reina Sofía\. Cruz Roja/);
});

test("la cabecera YAML sigue siendo válida tras sustituir", () => {
  const r = anonimizar("---\ntitulo: Informe de Pedro Sanz Gil\n---\n\n**Paciente:** Pedro Sanz Gil");
  assert.match(r.markdown, /^---\ntitulo: "Informe de \[PACIENTE 1\]"\n---/);
});

test("diccionario de sesión: misma persona, misma marca en otro documento; persona nueva, número nuevo", () => {
  const a = anonimizar("Paciente: Rocío Molina Vera. DNI 11111111H.");
  const b = anonimizar("Paciente: Lucas Prieto Sanz. Acompaña Rocío Molina Vera. DNI 22222222J.", a.dic);
  assert.match(a.markdown, /\[PACIENTE 1\]\. DNI \[DNI\]/);
  assert.match(b.markdown, /Paciente: \[PACIENTE 2\]\. Acompaña \[PACIENTE 1\]\. DNI \[DNI 2\]/);
});

test("comprobación de restos: nada pendiente tras aplicar; lo descartado no cuenta", () => {
  const r = anonimizar(INFORME);
  const descartados = new Set(r.grupos.filter(g => !r.seleccion.has(g.clave)).map(g => g.clave));
  assert.deepEqual(M.restos(detectar(r.markdown), descartados), []);
  const editado = r.markdown + "\nNuevo teléfono: 699 888 777";
  assert.deepEqual(valores(M.restos(detectar(editado), descartados)), ["699 888 777"]);
});

test("nombre del archivo y datos del documento con las mismas sustituciones", () => {
  const r = anonimizar(INFORME);
  assert.equal(M.sustituirEnTexto("Informe_Maria_Lopez_Ruiz.pdf", r.grupos, r.seleccion, r.marcas, true), "Informe_PACIENTE_1.pdf");
  assert.equal(M.sustituirEnTexto("Alta de María López Ruiz", r.grupos, r.seleccion, r.marcas, false), "Alta de [PACIENTE 1]");
});

test("una marca seguida de «(» no se convierte en enlace", () => {
  assert.match(anonimizar("Paciente: Elena Rubio Soto(67 años)").markdown, /\[PACIENTE 1\] \(67 años\)/);
});

test("resumen y aviso de identificadores fuertes", () => {
  const g = detectar(INFORME);
  assert.match(M.resumen(M.restos(g)), /^3 personas, 1 DNI, 1 NUHSA/);
  assert.equal(M.hayFuertes(M.restos(g)), true);
  assert.equal(M.hayFuertes(detectar("Texto sin datos personales. Fecha: 12/03/2024")), false);
});

// ---------- Compatibilidad y rendimiento ----------
test("sin «lookbehind» en las expresiones (Safari anterior a 16.4)", () => {
  for (const f of ["anonimizar-reglas.js", "anonimizar-detector.js", "anonimizar-marcas.js", "anonimizar-nombres.js"]) {
    const fuente = fs.readFileSync(path.join(__dirname, "..", "js", f), "utf8");
    assert.ok(!/\(\?<[=!]/.test(fuente), f);
  }
});

test("rendimiento: un documento de 1 MB se revisa en menos de 3 s", () => {
  const bloque = INFORME.replace(/^---[\s\S]*?---\n/, "") + "\n\nTexto clínico sin datos personales, con números 123 456 y fechas 2024-01-01.\n";
  const md = bloque.repeat(Math.ceil(1e6 / bloque.length));
  const t0 = Date.now();
  const g = detectar(md);
  const ms = Date.now() - t0;
  assert.ok(g.length > 5);
  assert.ok(ms < 3000, `${ms} ms`);
});

// ---------- Hallazgos de las revisiones (código, seguridad y sanitaria) ----------
test("un nombre no cruza saltos de línea: se conservan los saltos", () => {
  const md = "Paciente: Ana López Ruiz.\n\nAna\nLópez Ruiz sigue igual.";
  const r = anonimizar(md);
  assert.equal(r.markdown.split("\n").length, md.split("\n").length);
});

test("una etiqueta de identificador exige cifras («Documento: Protocolo…» no es un DNI)", () => {
  const g = detectar("| Documento | Título |\n|---|---|\n| Guía | Sepsis |\n\nDocumento:\nProtocolo de actuación ante crisis");
  assert.deepEqual(valores(g.filter(x => x.tipo !== "persona")), []);
});

test("un profesional no se funde con una paciente que comparte apellido", () => {
  const r = anonimizar("Dr. Torres atiende a la paciente Lucía Torres Ruiz (DNI 12345678Z).");
  assert.match(r.markdown, /^Dr\. \[PROFESIONAL 1\] atiende a la paciente \[PACIENTE 1\] \(DNI \[DNI\]\)\.$/);
});

test("la cabecera también se revisa en «servicio» y otros campos (no en los técnicos)", () => {
  const md = "---\ntitulo: Informe\nservicio: Urgencias de Maria Lopez\nconvertido: 2026-11-28\n---\n\nPaciente: María López Ruiz";
  const r = anonimizar(md);
  assert.match(r.markdown, /servicio: "Urgencias de \[PACIENTE 1\]"/);
  assert.match(r.markdown, /convertido: 2026-11-28/);
});

test("nombre del archivo con el nombre en otro orden", () => {
  const r = anonimizar("Paciente: María García López. DNI 12345678Z.");
  assert.equal(M.sustituirEnTexto("Garcia_Lopez_Maria_alta.pdf", r.grupos, r.seleccion, r.marcas, true), "PACIENTE_1_alta.pdf");
});

test("cifras clínicas que no son datos personales", () => {
  const md = "Heparina sódica, 25000 Unidades cada 12 h. Carga viral 15000000 c/ml. Plaquetas 150.000/mm3. " +
    "Elevar la cabecera de la cama 30º. Dosis de 600 mg cada 8 h.";
  assert.deepEqual(valores(detectar(md)), []);
});

test("variantes de fecha de nacimiento", () => {
  for (const linea of ["**Fecha nac.:** 03/05/1958", "Fec. nac.: 03/05/1958", "F.N.: 03/05/1958", "Nacimiento: 03/05/1958", "Nacida el 03/05/1958"]) {
    assert.equal(detectar(linea).filter(g => g.tipo === "fechaNac").length, 1, linea);
  }
});

test("formato Diraya «APELLIDOS, NOMBRE» en línea", () => {
  const g = detectar("Paciente: LÓPEZ RUIZ, MARÍA · DNI 12345678Z");
  assert.equal(porValor(g, "LÓPEZ RUIZ, MARÍA").rol, "PACIENTE");
});

test("CSV, enlace de verificación, nº de episodio, cama, tarjeta sanitaria y N.º", () => {
  const md = "CSV: RXHZ8M3EJ4CHQ3V7. Verificable en https://ws050.juntadeandalucia.es/verificarFirma/code/RXHZ8M3EJ4CHQ3V7\n" +
    "Nº de episodio: 2024/0012345. Fecha de ingreso: 12/11/2026. Cama: 312-B. Hab. 214.\n" +
    "Código SNS: BBBB123456789012. N.º de historia: 7788990.";
  const g = detectar(md);
  assert.deepEqual(valores(g, "csv"), ["RXHZ8M3EJ4CHQ3V7"]);
  assert.equal(valores(g, "enlace").length, 1);
  assert.deepEqual(valores(g, "referencia"), ["2024/0012345"]);
  assert.deepEqual(valores(g, "cama").sort(), ["214", "312-B"]);
  assert.deepEqual(valores(g, "tsi"), ["BBBB123456789012"]);
  assert.deepEqual(valores(g, "nhc"), ["7788990"]);
  assert.deepEqual(valores(g, "fecha"), ["12/11/2026"], "la fecha de ingreso no es un nº de referencia");
});

test("partes ambiguas o tras un lugar no se sustituyen («Hospital Reina Sofía», «Dolores abdominales»)", () => {
  const r = anonimizar("Paciente: Sofía Martín Vega. Ingresa en el Hospital Reina Sofía. Sofía refiere dolor.");
  assert.match(r.markdown, /Hospital Reina Sofía\. \[PACIENTE 1\] refiere/);
  const d = anonimizar("Paciente: Dolores Vega Ruiz.\n\nDolores abdominales intensos.");
  assert.match(d.markdown, /\nDolores abdominales/);
});

test("datos indirectos propuestos desmarcados: edad ≥ 90, localidad, centro y profesión", () => {
  const g = detectar("Mujer de 92 años, natural de Montilla, adscrita al C.S. Lucía Ortega. Profesión: albañil jubilado.");
  assert.equal(porValor(g, "92 años").marcado, false);
  assert.equal(porValor(g, "Montilla").tipo, "lugar");
  assert.equal(porValor(g, "Lucía Ortega").tipo, "lugar");
  assert.equal(porValor(g, "albañil jubilado").tipo, "profesion");
  assert.ok(g.every(x => x.marcado === false));
  const r = M.aplicar("92 años", detectar("92 años"), new Set(detectar("92 años").map(x => x.clave)), M.asignarMarcas(M.diccionarioVacio(), detectar("92 años")).marcas);
  assert.equal(r.markdown, "[MÁS DE 89 AÑOS]");
});

test("aviso previo también con nombres sin papel y datos de contacto; no con profesionales", () => {
  assert.equal(M.hayFuertes(M.restos(detectar("Juan Pérez García, de 72 años, acude por disnea."))), true);
  assert.equal(M.hayFuertes(M.restos(detectar("Teléfono: 600 123 456"))), true);
  assert.equal(M.hayFuertes(M.restos(detectar("Revisado por la Dra. Ana Torres Vega."))), false);
});

test("partes seguidas del mismo nombre quedan en una sola marca", () => {
  const r = anonimizar("Paciente: María López Ruiz.\n\nMaría López mejora.");
  assert.match(r.markdown, /\n\[PACIENTE 1\] mejora\./);
});
