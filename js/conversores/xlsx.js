// ============================================================
//  xlsx.js — File2MD · Excel (.xlsx)
//  Cada hoja visible → «## Hoja: nombre» + tabla Markdown.
// ============================================================
(function (raiz) {
  "use strict";
  const F2M = (raiz.F2M = raiz.F2M || {});
  F2M.conversores = F2M.conversores || {};
  const U = () => F2M.utilidades;

  const MAX_FILAS = 2000;
  const MS_DIA = 86400000;
  const ERR_DANADO = "Este archivo .xlsx está dañado o no es un libro de Excel válido. Prueba a abrirlo en Excel o Numbers y guardarlo de nuevo.";
  const ERR_CIFRADO = "Este Excel está protegido con contraseña o es un .xls antiguo; quítale la contraseña o guárdalo como .xlsx y vuelve a intentarlo.";
  const FORMATOS_FECHA = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

  // ---------- Rutas, cadenas compartidas y estilos ----------
  function resolverRuta(destino) {
    return destino.startsWith("/") ? destino.slice(1) : "xl/" + destino.replace(/^\.\//, "");
  }

  async function leerCompartidas(zip) {
    const texto = await zip.texto("xl/sharedStrings.xml");
    if (!texto) return [];
    const texto1 = h => (h.nodeName === "t" ? h.textContent : "");
    const run = r => U().hijos(r).map(texto1).join("");
    return U().descendientes(U().parsearXML(texto), "si").map(si =>
      U().hijos(si).map(h => (h.nodeName === "r" ? run(h) : texto1(h))).join(""));
  }

  function esFormatoFecha(id, personalizados) {
    if (FORMATOS_FECHA.has(id)) return "fecha";
    const codigo = personalizados.get(id);
    if (!codigo) return null;
    const limpio = codigo.replace(/"[^"]*"/g, "").replace(/\[[^\]]*\]/g, "").replace(/\\./g, "");
    if (/[dy]/i.test(limpio)) return "fecha";
    return /[hs]/i.test(limpio) ? "hora" : null;
  }

  // Devuelve, por índice de estilo (atributo s de la celda), "fecha" | "hora" | null
  async function leerEstilos(zip) {
    const texto = await zip.texto("xl/styles.xml");
    if (!texto) return [];
    const doc = U().parsearXML(texto);
    const personalizados = new Map(U().descendientes(doc, "numFmt").map(n => [Number(n.getAttribute("numFmtId")), n.getAttribute("formatCode") || ""]));
    const xfs = U().descendientes(doc, "cellXfs")[0];
    return xfs ? U().hijos(xfs).map(x => esFormatoFecha(Number(x.getAttribute("numFmtId")), personalizados)) : [];
  }

  // ---------- Valores ----------
  function formatearNumero(n) {
    const r = parseFloat(n.toPrecision(15));
    if (!/e/i.test(String(r))) return String(r);
    return Math.abs(r) >= 1 ? BigInt(Math.round(r)).toString() : r.toFixed(12).replace(/\.?0+$/, "");
  }

  function fechaSerial(serial, base1904, tipo) {
    if (!(serial >= 0)) return formatearNumero(serial);
    const pad = n => String(n).padStart(2, "0");
    if (serial === 60 && !base1904) return "29/02/1900"; // día inexistente que Excel hereda de Lotus 1-2-3
    const epoca = base1904 ? Date.UTC(1904, 0, 1) : serial < 60 ? Date.UTC(1899, 11, 31) : Date.UTC(1899, 11, 30);
    const d = new Date(epoca + Math.round(serial * MS_DIA / 1000) * 1000);
    const hora = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
    if (tipo === "hora") return hora;
    const dia = `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
    return serial % 1 > 1e-9 ? `${dia} ${hora}` : dia;
  }

  function valorCelda(c, ctx) {
    const t = c.getAttribute("t") || "n";
    const v = U().hijos(c).find(h => h.nodeName === "v");
    const crudo = v ? v.textContent : "";
    if (t === "inlineStr") return U().descendientes(c, "t").map(x => x.textContent).join("");
    if (t === "s") return ctx.compartidas[Number(crudo)] || "";
    if (t === "b") return crudo === "1" ? "VERDADERO" : "FALSO";
    if (t === "str" || t === "e") return crudo;
    if (t === "d") { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(crudo); return m ? `${m[3]}/${m[2]}/${m[1]}` : crudo; }
    if (crudo === "" || isNaN(Number(crudo))) return crudo;
    const tipo = ctx.estilos[Number(c.getAttribute("s"))] || null;
    return tipo ? fechaSerial(Number(crudo), ctx.base1904, tipo) : formatearNumero(Number(crudo));
  }

  // ---------- Hojas ----------
  function indiceColumna(ref) {
    const letras = /^([A-Z]+)/i.exec(ref || "");
    return letras ? letras[1].toUpperCase().split("").reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : -1;
  }

  function leerCeldas(doc, ctx) {
    const filas = new Map();
    let ultimaFila = 0;
    for (const fila of U().descendientes(doc, "row")) {
      const nFila = Number(fila.getAttribute("r")) || ultimaFila + 1;
      ultimaFila = nFila;
      let ultimaCol = -1;
      for (const c of U().hijos(fila).filter(h => h.nodeName === "c")) {
        const col = indiceColumna(c.getAttribute("r")) >= 0 ? indiceColumna(c.getAttribute("r")) : ultimaCol + 1;
        ultimaCol = col;
        const valor = valorCelda(c, ctx).trim();
        if (!valor) continue;
        if (!filas.has(nFila)) filas.set(nFila, new Map());
        filas.get(nFila).set(col, valor);
      }
    }
    return filas;
  }

  // Deja el valor solo en la primera celda de cada rango combinado
  function aplicarCombinadas(doc, filas) {
    const rangos = U().descendientes(doc, "mergeCell").map(m => /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/i.exec(m.getAttribute("ref") || "")).filter(Boolean);
    for (const [, c1, f1, c2, f2] of rangos) {
      for (let f = Number(f1); f <= Number(f2); f++) {
        for (let c = indiceColumna(c1); c <= indiceColumna(c2); c++) {
          if ((f !== Number(f1) || c !== indiceColumna(c1)) && filas.has(f)) filas.get(f).delete(c);
        }
      }
    }
    return rangos.length > 0;
  }

  // Matriz de texto sin filas ni columnas vacías por los bordes
  function aMatriz(filas) {
    const numeros = Array.from(filas.keys()).filter(n => filas.get(n).size).sort((a, b) => a - b);
    if (!numeros.length) return { matriz: [], total: 0 };
    const cols = numeros.flatMap(n => Array.from(filas.get(n).keys()));
    const [c0, c1] = [Math.min(...cols), Math.max(...cols)];
    const matriz = numeros.map(n => Array.from({ length: c1 - c0 + 1 }, (_, i) => filas.get(n).get(c0 + i) || ""));
    return { matriz: matriz.slice(0, MAX_FILAS), total: matriz.length };
  }

  async function convertirHoja(zip, hoja, ctx) {
    const texto = await zip.texto(hoja.ruta);
    if (!texto) throw new Error(ERR_DANADO);
    const doc = U().parsearXML(texto);
    const filas = leerCeldas(doc, ctx);
    const hayCombinadas = aplicarCombinadas(doc, filas);
    const { matriz, total } = aMatriz(filas);
    const avisos = [];
    if (total > MAX_FILAS) avisos.push(`La hoja «${hoja.nombre}» tiene ${total} filas: solo se han convertido las ${MAX_FILAS} primeras.`);
    if (hayCombinadas) avisos.push("Las celdas combinadas se han dejado solo en la primera celda.");
    const cuerpo = matriz.length ? U().tablaMd(matriz) : "(Hoja vacía)";
    return { markdown: `## Hoja: ${hoja.nombre}\n\n${cuerpo}`, avisos };
  }

  // ---------- Libro ----------
  async function abrir(bytes) {
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Error(ERR_CIFRADO);
    let zip;
    try { zip = U().abrirZip(bytes); } catch (e) { throw new Error(ERR_DANADO); }
    if (!zip.tiene("xl/workbook.xml")) throw new Error(ERR_DANADO);
    return zip;
  }

  async function listarHojas(zip) {
    const libro = U().parsearXML(await zip.texto("xl/workbook.xml"));
    const relsTxt = await zip.texto("xl/_rels/workbook.xml.rels");
    const rels = new Map(relsTxt ? U().descendientes(U().parsearXML(relsTxt), "Relationship").map(r => [r.getAttribute("Id"), r.getAttribute("Target")]) : []);
    const hojas = U().descendientes(libro, "sheet").map(s => ({
      nombre: s.getAttribute("name"), oculta: /hidden/i.test(s.getAttribute("state") || ""),
      ruta: rels.has(s.getAttribute("r:id")) ? resolverRuta(rels.get(s.getAttribute("r:id"))) : null
    }));
    const pr = U().descendientes(libro, "workbookPr")[0];
    return { hojas, base1904: !!pr && /^(1|true)$/.test(pr.getAttribute("date1904") || "") };
  }

  async function convertir(bytes, ctx) {
    const zip = await abrir(bytes);
    const { hojas, base1904 } = await listarHojas(zip);
    const visibles = hojas.filter(h => !h.oculta && h.ruta);
    const ocultas = hojas.filter(h => h.oculta).map(h => h.nombre);
    if (!visibles.length) throw new Error("Este Excel no tiene hojas visibles que convertir.");
    const contexto = { compartidas: await leerCompartidas(zip), estilos: await leerEstilos(zip), base1904 };
    const partes = [], avisos = [];
    for (let i = 0; i < visibles.length; i++) {
      if (ctx && ctx.progreso) ctx.progreso(i / visibles.length, `Hoja ${i + 1} de ${visibles.length}`);
      const r = await convertirHoja(zip, visibles[i], contexto);
      partes.push(r.markdown);
      r.avisos.forEach(a => { if (!avisos.includes(a)) avisos.push(a); });
    }
    if (ocultas.length) avisos.push(`Se han omitido las hojas ocultas: ${ocultas.join(", ")}.`);
    return { markdown: partes.join("\n\n"), avisos, meta: { tipo: "Excel (XLSX)", hojas: visibles.length } };
  }

  F2M.conversores.xlsx = { tipo: "Excel (XLSX)", extensiones: ["xlsx"], convertir };
  if (typeof module === "object" && module.exports) module.exports = F2M.conversores.xlsx;
})(typeof globalThis !== "undefined" ? globalThis : this);
