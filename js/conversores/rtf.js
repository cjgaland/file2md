// ============================================================
//  rtf.js — File2MD · RTF (formato por defecto de TextEdit en Mac)
//  Analizador propio: grupos { }, palabras de control y símbolos.
// ============================================================
(function (raiz) {
  "use strict";
  const F2M = (raiz.F2M = raiz.F2M || {});
  F2M.conversores = F2M.conversores || {};
  const U = () => F2M.utilidades;

  const ERR_FORMATO = "Este archivo no es un RTF válido o está dañado. Prueba a abrirlo en TextEdit o Word y guardarlo de nuevo.";
  const RE_PALABRA = /\\([a-zA-Z]+)(-?\d+)? ?/y;
  // Destinos cuyo contenido no es texto del documento
  const IGNORABLES = new Set(["fonttbl", "colortbl", "stylesheet", "listtable", "listoverridetable", "expandedcolortbl",
    "header", "headerl", "headerr", "headerf", "footer", "footerl", "footerr", "footerf", "footnote", "generator",
    "themedata", "colorschememapping", "latentstyles", "datastore", "rsidtbl", "xmlnstbl", "pgdsctbl", "fldinst",
    "bkmkstart", "bkmkend", "shpinst", "annotation", "atnid", "atnauthor", "revtbl", "nonshppict", "private"]);
  const CAPTURADOS = new Set(["listtext", "pntext"]);
  const TEXTOS = { tab: " ", emdash: "—", endash: "–", bullet: "•", lquote: "‘", rquote: "’", ldblquote: "“",
    rdblquote: "”", emspace: " ", enspace: " ", qmspace: " ", line: "\n" };
  const PAGINAS = { windows1252: "windows-1252", 1250: "windows-1250", 1251: "windows-1251", 10000: "macintosh" };

  function envolver(texto, marca) {
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(texto);
    return m[2] ? m[1] + marca + m[2] + marca + m[3] : texto;
  }

  // ---------- Estado del analizador ----------
  function nuevoContexto(pagina) {
    return {
      est: { ign: false, b: false, i: false, fs: 24, uc: 1, saltar: 0, dest: null, info: false },
      pila: [], inicio: false, pagina,
      tramos: [], capt: { title: "", listtext: "", pntext: "" },
      bloques: [], fila: [], tabla: [], enFila: false, lista: null, titulo: ""
    };
  }

  function decodificarByte(cx, b) {
    if (b < 0x80) return String.fromCharCode(b);
    try { return new TextDecoder(cx.pagina).decode(Uint8Array.of(b)); } catch (e) { return String.fromCharCode(b); }
  }

  // ---------- Texto y párrafos ----------
  function anadirTexto(cx, t) {
    const e = cx.est;
    if (e.ign || !t) return;
    if (e.dest) { cx.capt[e.dest] += t; return; }
    const ult = cx.tramos[cx.tramos.length - 1];
    if (ult && ult.b === e.b && ult.i === e.i) ult.t += t;
    else cx.tramos.push({ t, b: e.b, i: e.i, fs: e.fs });
    cx.tamano = Math.max(cx.tamano || 0, e.fs);
  }

  function textoPlano(cx) { return cx.tramos.map(x => x.t).join("").replace(/\s+/g, " ").trim(); }

  function tramosMd(cx) {
    return cx.tramos.map(x => {
      let t = x.t;
      if (x.i) t = envolver(t, "*");
      return x.b ? envolver(t, "**") : t;
    }).join("");
  }

  function esTitulo(cx, plano) {
    const significativos = cx.tramos.filter(x => x.t.trim());
    return significativos.length > 0 && significativos.every(x => x.b) && (cx.tamano || 0) >= 28 && plano.length <= 140;
  }

  function emitirBloque(cx, bloque) {
    if (bloque.tipo === "p" && cx.tabla.length) { cx.bloques.push({ tipo: "tabla", filas: cx.tabla }); cx.tabla = []; }
    cx.bloques.push(bloque);
  }

  function cerrarParrafo(cx) {
    const plano = textoPlano(cx);
    if (plano) {
      let texto = tramosMd(cx).replace(/[ \t]+/g, " ").trim();
      if (esTitulo(cx, plano)) {
        const nivel = cx.tamano >= 40 ? 1 : cx.tamano >= 32 ? 2 : 3;
        emitirBloque(cx, { tipo: "p", texto: "#".repeat(nivel) + " " + plano, lista: false });
      } else {
        const marca = cx.lista ? (/\d/.test(cx.lista) ? cx.lista.replace(/[\s]+/g, "") + " " : "- ") : /^•\s*/.test(texto) ? "- " : "";
        if (marca) texto = texto.replace(/^•\s*/, "");
        emitirBloque(cx, { tipo: "p", texto: marca + texto, lista: !!marca });
      }
    }
    cx.tramos = []; cx.lista = null; cx.tamano = 0;
  }

  function cerrarCelda(cx) {
    cx.fila.push(textoPlano(cx));
    cx.tramos = []; cx.tamano = 0;
  }

  function cerrarFila(cx) {
    if (cx.tramos.length) cerrarCelda(cx);
    if (cx.fila.length) cx.tabla.push(cx.fila);
    cx.fila = []; cx.enFila = false;
  }

  // ---------- Palabras de control ----------
  function palabra(cx, nombre, n) {
    const e = cx.est;
    if (e.ign) return;
    const inicio = cx.inicio;
    if (IGNORABLES.has(nombre)) { e.ign = true; return; }
    if (CAPTURADOS.has(nombre)) { e.dest = nombre; return; }
    if (nombre === "pict") { anadirTexto(cx, "[Imagen]"); e.ign = true; return; }
    if (nombre === "info") { e.info = true; return; }
    if (e.info && inicio) { e.dest = nombre === "title" ? "title" : null; e.ign = nombre !== "title"; return; }
    formato(cx, nombre, n);
  }

  function formato(cx, nombre, n) {
    const e = cx.est;
    if (nombre === "b") e.b = n !== 0;
    else if (nombre === "i") e.i = n !== 0;
    else if (nombre === "fs" && n !== null) e.fs = n;
    else if (nombre === "plain") { e.b = false; e.i = false; e.fs = 24; }
    else if (nombre === "uc") e.uc = n === null ? 1 : n;
    else if (nombre === "u") unicode(cx, n);
    else if (nombre in TEXTOS) anadirTexto(cx, TEXTOS[nombre]);
    else estructura(cx, nombre);
  }

  function unicode(cx, n) {
    if (n === null || cx.est.ign) return;
    anadirTexto(cx, String.fromCharCode(n < 0 ? n + 65536 : n));
    cx.est.saltar = cx.est.uc;
  }

  function estructura(cx, nombre) {
    if (cx.est.ign) return;
    if (nombre === "par" || nombre === "sect" || nombre === "page") {
      if (cx.enFila) anadirTexto(cx, " "); else cerrarParrafo(cx);
    } else if (nombre === "trowd" || nombre === "intbl") cx.enFila = true;
    else if (nombre === "cell" || nombre === "nestcell") cerrarCelda(cx);
    else if (nombre === "row" || nombre === "nestrow") cerrarFila(cx);
  }

  function simbolo(cx, s, i) {
    const c = s[i + 1];
    if (c === "'") {
      const byte = parseInt(s.substr(i + 2, 2), 16);
      if (cx.est.saltar > 0) cx.est.saltar--; else if (!cx.est.ign && !isNaN(byte)) anadirTexto(cx, decodificarByte(cx, byte));
      return i + 4;
    }
    if (c === "*") cx.est.ign = true;
    else if (c === "\n" || c === "\r") estructura(cx, "par");
    else if (c === "~") anadirTexto(cx, " ");
    else if (c === "_") anadirTexto(cx, "-");
    else if (c === "\\" || c === "{" || c === "}") anadirTexto(cx, c);
    return i + 2;
  }

  // ---------- Bucle principal ----------
  function cerrarGrupo(cx) {
    const sale = cx.est;
    if (sale.dest === "title") cx.titulo = (cx.titulo || cx.capt.title).trim();
    if (sale.dest && CAPTURADOS.has(sale.dest) && !sale.ign) cx.lista = cx.capt[sale.dest].trim() || cx.lista;
    if (CAPTURADOS.has(sale.dest)) cx.capt[sale.dest] = "";
    cx.est = cx.pila.pop() || cx.est;
  }

  function analizar(s) {
    const pag = /\\ansicpg(\d+)/.exec(s.slice(0, 400));
    const cx = nuevoContexto(PAGINAS[pag ? pag[1] : "windows1252"] || "windows-1252");
    for (let i = 0; i < s.length;) {
      const c = s[i];
      if (c === "{") { cx.pila.push({ ...cx.est, dest: null, saltar: 0 }); cx.inicio = true; i++; continue; }
      if (c === "}") { cerrarGrupo(cx); cx.inicio = false; i++; continue; }
      if (c === "\\") {
        if (/[a-zA-Z]/.test(s[i + 1] || "")) {
          RE_PALABRA.lastIndex = i;
          const m = RE_PALABRA.exec(s);
          palabra(cx, m[1], m[2] === undefined ? null : Number(m[2]));
          i = RE_PALABRA.lastIndex;
        } else i = simbolo(cx, s, i);
        cx.inicio = false;
        continue;
      }
      cx.inicio = false;
      i++;
      if (c === "\r" || c === "\n") continue;
      if (cx.est.saltar > 0) cx.est.saltar--; else anadirTexto(cx, c.charCodeAt(0) < 0x80 ? c : decodificarByte(cx, c.charCodeAt(0)));
    }
    cerrarParrafo(cx);
    if (cx.tabla.length) cx.bloques.push({ tipo: "tabla", filas: cx.tabla });
    return { bloques: cx.bloques, titulo: cx.titulo };
  }

  function aMarkdown(bloques) {
    const out = [];
    let enLista = false;
    for (const b of bloques) {
      if (b.tipo === "tabla") { out.push(U().tablaMd(b.filas)); enLista = false; continue; }
      if (b.lista && enLista) out[out.length - 1] += "\n" + b.texto; else out.push(b.texto);
      enLista = b.lista;
    }
    return out.join("\n\n");
  }

  // Bytes → cadena 1 byte = 1 carácter (TextDecoder "latin1" es en realidad Windows-1252)
  function binario(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    return s;
  }

  async function convertir(bytes, ctx) {
    const s = binario(bytes).replace(/^\s+/, "");
    if (!s.startsWith("{\\rtf")) throw new Error(ERR_FORMATO);
    if (ctx && ctx.progreso) ctx.progreso(0.3, "Leyendo el texto RTF…");
    const { bloques, titulo } = analizar(s);
    return { markdown: aMarkdown(bloques), avisos: [], meta: { tipo: "RTF", titulo: titulo || undefined } };
  }

  F2M.conversores.rtf = { tipo: "RTF", extensiones: ["rtf"], convertir };
  if (typeof module === "object" && module.exports) module.exports = F2M.conversores.rtf;
})(typeof globalThis !== "undefined" ? globalThis : this);
