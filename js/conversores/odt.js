// ============================================================
//  odt.js — File2MD · OpenDocument texto (.odt) de LibreOffice, Pages…
// ============================================================
(function (raiz) {
  "use strict";
  const F2M = (raiz.F2M = raiz.F2M || {});
  F2M.conversores = F2M.conversores || {};
  const U = () => F2M.utilidades;

  const MAX_REPETIDAS = 50; // límite de columnas/filas repetidas (hojas con "1048576 filas vacías")
  const ERR_DANADO = "Este archivo .odt está dañado o no es un documento de texto válido. Prueba a abrirlo en LibreOffice y guardarlo de nuevo.";

  // ---------- Estilos ----------
  function leerEstilos(doc, mapa) {
    for (const e of U().descendientes(doc, "style:style")) {
      const tp = U().descendientes(e, "style:text-properties")[0];
      mapa.set(e.getAttribute("style:name"), {
        padre: e.getAttribute("style:parent-style-name"),
        nombreVisible: e.getAttribute("style:display-name") || "",
        negrita: !!tp && /^(bold|[6-9]00)$/.test(tp.getAttribute("fo:font-weight") || ""),
        cursiva: !!tp && /^(italic|oblique)$/.test(tp.getAttribute("fo:font-style") || "")
      });
    }
  }

  function leerListas(doc, mapa) {
    for (const l of U().descendientes(doc, "text:list-style")) {
      const niveles = U().hijos(l).map(n => n.nodeName === "text:list-level-style-number");
      mapa.set(l.getAttribute("text:name"), niveles);
    }
  }

  // Sube por la cadena de estilos padre y devuelve la primera propiedad que cumpla
  function buscarEnCadena(estilos, nombre, fn) {
    for (let n = nombre, i = 0; n && estilos.has(n) && i < 10; i++) {
      const e = estilos.get(n);
      const r = fn(e);
      if (r) return r;
      n = e.padre;
    }
    return null;
  }

  // «Heading_20_2», «Título 1»… en el propio estilo o en alguno de sus padres
  function nivelTitulo(estilos, nombre) {
    for (let n = nombre, i = 0; n && i < 10; i++) {
      const m = /^(?:heading|t[ií]tulo)[\s_20]*?(\d)$/i.exec(n.replace(/_20_/g, " ").trim());
      if (m) return Number(m[1]);
      n = estilos.has(n) ? estilos.get(n).padre : null;
    }
    return 0;
  }

  // ---------- Texto en línea ----------
  function envolver(texto, marca) {
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(texto);
    return m[2] ? m[1] + marca + m[2] + marca + m[3] : texto;
  }

  function aplicarEstilo(texto, estilos, nombre) {
    let t = texto;
    if (buscarEnCadena(estilos, nombre, e => e.cursiva)) t = envolver(t, "*");
    if (buscarEnCadena(estilos, nombre, e => e.negrita)) t = envolver(t, "**");
    return t;
  }

  function textoMarco(nodo) {
    const desc = ["svg:desc", "svg:title"].map(n => U().descendientes(nodo, n)[0]).find(x => x && x.textContent.trim());
    const cuadro = U().descendientes(nodo, "draw:text-box")[0];
    if (cuadro) return U().descendientes(cuadro, "text:p").map(p => p.textContent).join(" ");
    return desc ? `[Imagen: ${desc.textContent.trim()}]` : "[Imagen]";
  }

  function enlace(nodo, st) {
    const texto = enLinea(nodo, st);
    const url = nodo.getAttribute("xlink:href") || "";
    return /^(https?:|mailto:)/i.test(url) && texto.trim() ? `[${texto.trim()}](${url.replace(/\)/g, "%29").replace(/\s/g, "%20")})` : texto;
  }

  function nota(nodo, st) {
    const cuerpo = U().descendientes(nodo, "text:note-body")[0];
    const texto = cuerpo ? U().descendientes(cuerpo, "text:p").map(p => enLinea(p, st)).join(" ").trim() : "";
    st.notas.push(texto);
    return `[^${st.notas.length}]`;
  }

  function elementoEnLinea(n, st) {
    switch (n.nodeName) {
      case "text:span": return aplicarEstilo(enLinea(n, st), st.estilos, n.getAttribute("text:style-name"));
      case "text:s": return " ".repeat(Math.min(Number(n.getAttribute("text:c")) || 1, 50));
      case "text:tab": return " ";
      case "text:line-break": return "\n";
      case "text:a": return enlace(n, st);
      case "draw:frame": return textoMarco(n);
      case "text:note": return nota(n, st);
      case "office:annotation": case "text:bookmark": case "text:bookmark-start": return "";
      default: return enLinea(n, st);
    }
  }

  function enLinea(nodo, st) {
    let out = "";
    for (let n = nodo.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) out += n.nodeValue.replace(/[ \t\r\n]+/g, " "); // ODF colapsa los blancos
      else if (n.nodeType === 1) out += elementoEnLinea(n, st);
    }
    return out;
  }

  // ---------- Bloques ----------
  function parrafo(nodo, st) {
    const estilo = nodo.getAttribute("text:style-name");
    let texto = enLinea(nodo, st);
    const esH = nodo.nodeName === "text:h";
    const nivel = esH ? Number(nodo.getAttribute("text:outline-level")) || 1 : nivelTitulo(st.estilos, estilo);
    if (!texto.trim()) return [];
    if (nivel) return ["#".repeat(Math.min(nivel, 6)) + " " + texto.replace(/\s*\n\s*/g, " ").trim()];
    if (buscarEnCadena(st.estilos, estilo, e => e.negrita)) texto = envolver(texto, "**");
    return [texto.trim()];
  }

  function lista(nodo, st, nivel, estiloLista) {
    const nombre = nodo.getAttribute("text:style-name") || estiloLista;
    const niveles = st.listas.get(nombre) || [];
    const numerada = !!niveles[nivel];
    const lineas = [];
    let n = 0;
    for (const item of U().hijos(nodo)) {
      n++;
      const marca = "  ".repeat(nivel) + (numerada ? `${n}. ` : "- ");
      let primero = true;
      for (const h of U().hijos(item)) {
        if (h.nodeName === "text:list") { lineas.push(...lista(h, st, nivel + 1, nombre)); continue; }
        const textoP = parrafo(h, st).join(" ").replace(/^#+\s+/, "");
        if (!textoP) continue;
        lineas.push((primero ? marca : "  ".repeat(nivel + 1)) + textoP.replace(/\n/g, " "));
        primero = false;
      }
    }
    return lineas;
  }

  // ---------- Tablas ----------
  function celdas(fila, st) {
    const out = [];
    for (const c of U().hijos(fila)) {
      if (c.nodeName !== "table:table-cell" && c.nodeName !== "table:covered-table-cell") continue;
      const texto = c.nodeName === "table:covered-table-cell" ? "" : bloques(c, st).join(" ").replace(/^\*\*([^*]+)\*\*$/, "$1");
      if (Number(c.getAttribute("table:number-columns-spanned")) > 1) st.combinadas = true;
      const rep = Math.min(Number(c.getAttribute("table:number-columns-repeated")) || 1, texto ? MAX_REPETIDAS : 1);
      for (let i = 0; i < rep; i++) out.push(texto);
    }
    return out;
  }

  function filasTabla(tabla, st) {
    const filas = [];
    for (const h of U().hijos(tabla)) {
      if (h.nodeName === "table:table-row") {
        const c = celdas(h, st);
        const rep = Math.min(Number(h.getAttribute("table:number-rows-repeated")) || 1, c.some(Boolean) ? MAX_REPETIDAS : 1);
        for (let i = 0; i < rep; i++) filas.push(c);
      } else if (/^table:table-(header-rows|row-group|rows)$/.test(h.nodeName)) {
        filas.push(...filasTabla(h, st));
      }
    }
    return filas;
  }

  function tabla(nodo, st) {
    const filas = filasTabla(nodo, st).filter(f => f.some(x => x.trim()));
    const cols = filas.reduce((m, f) => Math.max(m, f.map(Boolean).lastIndexOf(true) + 1), 0);
    return filas.length ? [U().tablaMd(filas.map(f => f.slice(0, cols)))] : [];
  }

  function bloques(nodo, st) {
    const out = [];
    for (const n of U().hijos(nodo)) {
      if (n.nodeName === "text:h" || n.nodeName === "text:p") out.push(...parrafo(n, st));
      else if (n.nodeName === "text:list") out.push(lista(n, st, 0, null).join("\n"));
      else if (n.nodeName === "table:table") out.push(...tabla(n, st));
      else if (/^(text:section|text:index-body|text:table-of-content|text:alphabetical-index|office:text)$/.test(n.nodeName)) out.push(...bloques(n, st));
    }
    return out;
  }

  // ---------- Conversión ----------
  async function leerZipODT(bytes) {
    let zip;
    try { zip = U().abrirZip(bytes); } catch (e) { throw new Error(ERR_DANADO); }
    if (!zip.tiene("content.xml")) throw new Error(ERR_DANADO);
    const manifiesto = (await zip.texto("META-INF/manifest.xml")) || "";
    if (/encryption-data/.test(manifiesto)) {
      throw new Error("Este documento está protegido con contraseña; quítasela y vuelve a intentarlo.");
    }
    return zip;
  }

  async function convertir(bytes, ctx) {
    const zip = await leerZipODT(bytes);
    if (ctx && ctx.progreso) ctx.progreso(0.2, "Leyendo el documento…");
    const doc = U().parsearXML(await zip.texto("content.xml"));
    const st = { estilos: new Map(), listas: new Map(), notas: [], combinadas: false };
    for (const f of ["styles.xml", "content.xml"]) {
      const d = f === "content.xml" ? doc : zip.tiene(f) ? U().parsearXML(await zip.texto(f)) : null;
      if (d) { leerEstilos(d, st.estilos); leerListas(d, st.listas); }
    }
    const cuerpo = U().descendientes(doc, "office:text")[0];
    if (!cuerpo) throw new Error(ERR_DANADO);
    const partes = bloques(cuerpo, st);
    st.notas.forEach((t, i) => partes.push(`[^${i + 1}]: ${t}`));
    const avisos = st.combinadas ? ["Las celdas combinadas se han separado: el texto queda en la primera celda."] : [];
    return { markdown: partes.join("\n\n"), avisos, meta: { tipo: "OpenDocument (ODT)", titulo: await titulo(zip) } };
  }

  async function titulo(zip) {
    if (!zip.tiene("meta.xml")) return undefined;
    const t = U().descendientes(U().parsearXML(await zip.texto("meta.xml")), "dc:title")[0];
    return t && t.textContent.trim() ? t.textContent.trim() : undefined;
  }

  F2M.conversores.odt = { tipo: "OpenDocument (ODT)", extensiones: ["odt"], convertir };
  if (typeof module === "object" && module.exports) module.exports = F2M.conversores.odt;
})(typeof globalThis !== "undefined" ? globalThis : this);
