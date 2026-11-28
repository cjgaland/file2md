// ============================================================
//  ods.js — File2MD · Hoja de cálculo OpenDocument (.ods)
//  Mismo resultado que xlsx.js: «## Hoja: nombre» + tabla Markdown.
// ============================================================
(function (raiz) {
  "use strict";
  const F2M = (raiz.F2M = raiz.F2M || {});
  F2M.conversores = F2M.conversores || {};
  const U = () => F2M.utilidades;

  const MAX_FILAS = 2000;
  const MAX_REPETIDAS = 50;
  const ERR_DANADO = "Este archivo .ods está dañado o no es una hoja de cálculo válida. Prueba a abrirlo en LibreOffice y guardarlo de nuevo.";

  // ---------- Valores ----------
  function formatearNumero(n) {
    const r = parseFloat(n.toPrecision(15));
    if (!/e/i.test(String(r))) return String(r);
    return Math.abs(r) >= 1 ? BigInt(Math.round(r)).toString() : r.toFixed(12).replace(/\.?0+$/, "");
  }

  function fechaIso(v) {
    const m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?/.exec(v || "");
    if (!m) return v || "";
    const dia = `${m[3]}/${m[2]}/${m[1]}`;
    return m[4] && (m[4] !== "00" || m[5] !== "00") ? `${dia} ${m[4]}:${m[5]}` : dia;
  }

  function horaIso(v) {
    const m = /^PT(\d+)H(\d+)M/.exec(v || "");
    return m ? `${m[1].padStart(2, "0")}:${m[2].padStart(2, "0")}` : v || "";
  }

  function valorCelda(c) {
    const a = n => c.getAttribute(n);
    const tipo = a("office:value-type");
    if (tipo === "date") return fechaIso(a("office:date-value"));
    if (tipo === "time") return horaIso(a("office:time-value"));
    if (tipo === "boolean") return a("office:boolean-value") === "true" ? "VERDADERO" : "FALSO";
    if ((tipo === "float" || tipo === "percentage" || tipo === "currency") && a("office:value") !== null && !isNaN(Number(a("office:value")))) {
      return formatearNumero(Number(a("office:value")));
    }
    const texto = U().descendientes(c, "text:p").map(p => p.textContent).join(" ");
    return (texto || a("office:string-value") || "").replace(/\s+/g, " ").trim();
  }

  // ---------- Hojas ----------
  // Celdas de una fila → Map(columna → texto); las repeticiones de celdas vacías solo avanzan el índice
  function celdasDeFila(fila, estado) {
    const out = new Map();
    let col = 0;
    for (const c of U().hijos(fila)) {
      const esCubierta = c.nodeName === "table:covered-table-cell";
      if (!esCubierta && c.nodeName !== "table:table-cell") continue;
      const rep = Number(c.getAttribute("table:number-columns-repeated")) || 1;
      if (Number(c.getAttribute("table:number-columns-spanned")) > 1) estado.combinadas = true;
      const valor = esCubierta ? "" : valorCelda(c);
      if (valor) for (let i = 0; i < Math.min(rep, MAX_REPETIDAS); i++) out.set(col + i, valor);
      col += rep;
    }
    return out;
  }

  function filasDeTabla(nodo, estado, filas) {
    for (const h of U().hijos(nodo)) {
      if (h.nodeName === "table:table-row") {
        const celdas = celdasDeFila(h, estado);
        const rep = Number(h.getAttribute("table:number-rows-repeated")) || 1;
        for (let i = 0; i < (celdas.size ? Math.min(rep, MAX_REPETIDAS) : 1); i++) filas.push(celdas);
      } else if (/^table:table-(header-rows|row-group|rows)$/.test(h.nodeName)) {
        filasDeTabla(h, estado, filas);
      }
    }
    return filas;
  }

  function aMatriz(filas) {
    const con = filas.filter(f => f.size);
    if (!con.length) return { matriz: [], total: 0 };
    const cols = con.flatMap(f => Array.from(f.keys()));
    const [c0, c1] = [Math.min(...cols), Math.max(...cols)];
    const matriz = con.map(f => Array.from({ length: c1 - c0 + 1 }, (_, i) => f.get(c0 + i) || ""));
    return { matriz: matriz.slice(0, MAX_FILAS), total: matriz.length };
  }

  function dentroDeTabla(nodo) {
    for (let p = nodo.parentNode; p; p = p.parentNode) if (p.nodeName === "table:table") return true;
    return false;
  }

  function tablasOcultas(doc) {
    const ocultas = new Set();
    for (const e of U().descendientes(doc, "style:style")) {
      const tp = U().descendientes(e, "style:table-properties")[0];
      if (tp && tp.getAttribute("table:display") === "false") ocultas.add(e.getAttribute("style:name"));
    }
    return ocultas;
  }

  // ---------- Conversión ----------
  async function abrir(bytes) {
    let zip;
    try { zip = U().abrirZip(bytes); } catch (e) { throw new Error(ERR_DANADO); }
    if (!zip.tiene("content.xml")) throw new Error(ERR_DANADO);
    if (/encryption-data/.test((await zip.texto("META-INF/manifest.xml")) || "")) {
      throw new Error("Esta hoja de cálculo está protegida con contraseña; quítasela y vuelve a intentarlo.");
    }
    return zip;
  }

  async function titulo(zip) {
    if (!zip.tiene("meta.xml")) return undefined;
    const t = U().descendientes(U().parsearXML(await zip.texto("meta.xml")), "dc:title")[0];
    return t && t.textContent.trim() ? t.textContent.trim() : undefined;
  }

  async function convertir(bytes, ctx) {
    const zip = await abrir(bytes);
    const doc = U().parsearXML(await zip.texto("content.xml"));
    const ocultas = tablasOcultas(doc);
    const tablas = U().descendientes(doc, "table:table").filter(t => !dentroDeTabla(t));
    const estado = { combinadas: false };
    const avisos = [], partes = [], omitidas = [];
    for (let i = 0; i < tablas.length; i++) {
      const t = tablas[i];
      const nombre = t.getAttribute("table:name") || `Hoja${i + 1}`;
      if (ocultas.has(t.getAttribute("table:style-name"))) { omitidas.push(nombre); continue; }
      if (ctx && ctx.progreso) ctx.progreso(i / tablas.length, `Hoja ${i + 1} de ${tablas.length}`);
      const { matriz, total } = aMatriz(filasDeTabla(t, estado, []));
      if (total > MAX_FILAS) avisos.push(`La hoja «${nombre}» tiene ${total} filas: solo se han convertido las ${MAX_FILAS} primeras.`);
      partes.push(`## Hoja: ${nombre}\n\n${matriz.length ? U().tablaMd(matriz) : "(Hoja vacía)"}`);
    }
    if (!partes.length) throw new Error("Esta hoja de cálculo no tiene hojas visibles que convertir.");
    if (estado.combinadas) avisos.push("Las celdas combinadas se han dejado solo en la primera celda.");
    if (omitidas.length) avisos.push(`Se han omitido las hojas ocultas: ${omitidas.join(", ")}.`);
    return { markdown: partes.join("\n\n"), avisos, meta: { tipo: "Hoja de cálculo OpenDocument (ODS)", hojas: partes.length, titulo: await titulo(zip) } };
  }

  F2M.conversores.ods = { tipo: "Hoja de cálculo OpenDocument (ODS)", extensiones: ["ods"], convertir };
  if (typeof module === "object" && module.exports) module.exports = F2M.conversores.ods;
})(typeof globalThis !== "undefined" ? globalThis : this);
