// ============================================================
//  html.js — File2MD · HTML → Markdown
//
//  Lo usan: páginas web (.html), Word .docx (mammoth produce HTML) y el
//  texto pegado desde Google Docs, Word o el navegador.
//  Motor: Turndown (vendor/turndown) con reglas propias pensadas para IA:
//   - Tablas siempre en formato Markdown (nunca HTML incrustado).
//   - Tablas de maquetación (una sola fila o columna) → texto normal.
//   - Negritas y cursivas de Google Docs (vienen como estilos CSS).
//   - Imágenes → marca [Imagen: …] (sin base64, que dispara los tokens).
//   - Sin escapar caracteres: menos ruido y menos tokens.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  F2M.conversores = F2M.conversores || {};
  const U = () => F2M.utilidades;

  const BASURA = "script,style,noscript,template,iframe,object,embed,canvas,svg,button,input,select,textarea,form,dialog,link,meta";

  // ---------- Limpieza previa del DOM ----------
  function desenvolver(nodo) {
    const padre = nodo.parentNode;
    if (!padre) return;
    while (nodo.firstChild) padre.insertBefore(nodo.firstChild, nodo);
    padre.removeChild(nodo);
  }

  function estiloDe(nodo) {
    return String((nodo.getAttribute && nodo.getAttribute("style")) || "").toLowerCase();
  }

  // Google Docs y Word pegados marcan negrita/cursiva con CSS en <span>
  function estilosAEtiquetas(doc) {
    // Envoltorio de Google Docs: <b style="font-weight:normal" id="docs-internal-guid-…">
    for (const b of Array.from(doc.querySelectorAll("b"))) {
      if (/^docs-internal-guid/.test(b.id || "") || /font-weight:\s*(normal|[1-4]00)/.test(estiloDe(b))) desenvolver(b);
    }
    for (const s of Array.from(doc.querySelectorAll("span[style]"))) {
      const css = estiloDe(s);
      const marcas = [
        [/font-weight:\s*(bold|[6-9]00)/.test(css), "strong"],
        [/font-style:\s*italic/.test(css), "em"],
        [/text-decoration[^;]*line-through/.test(css), "del"]
      ].filter(m => m[0]);
      let interior = s;
      for (const [, etiqueta] of marcas) {
        const env = doc.createElement(etiqueta);
        while (interior.firstChild) env.appendChild(interior.firstChild);
        interior.appendChild(env);
        interior = env;
      }
    }
  }

  function filasDe(tabla) {
    return Array.from(tabla.querySelectorAll("tr")).filter(f => tablaDe(f) === tabla);
  }

  function celdasDe(fila) {
    return Array.from(fila.children).filter(c => c.nodeName === "TD" || c.nodeName === "TH");
  }

  function tablaDe(nodo) {
    let n = nodo.parentNode;
    while (n && n.nodeName !== "TABLE") n = n.parentNode;
    return n;
  }

  // Tabla con una sola fila o una sola columna = maquetación → bloques de texto
  function aplanarTablasDeMaquetacion(doc) {
    for (const t of Array.from(doc.querySelectorAll("table")).reverse()) {
      const filas = filasDe(t);
      const maxCols = filas.reduce((m, f) => Math.max(m, celdasDe(f).length), 0);
      if (filas.length > 1 && maxCols > 1) continue;
      const div = doc.createElement("div");
      for (const f of filas) {
        for (const c of celdasDe(f)) {
          const bloque = doc.createElement("div");
          while (c.firstChild) bloque.appendChild(c.firstChild);
          div.appendChild(bloque);
        }
      }
      t.parentNode.replaceChild(div, t);
    }
  }

  // Tablas anidadas dentro de una celda: se convierten en texto para no romper la tabla
  function aplanarTablasAnidadas(doc) {
    for (const t of Array.from(doc.querySelectorAll("td table, th table"))) {
      if (!t.parentNode) continue;
      const texto = Array.from(t.querySelectorAll("tr"))
        .map(f => Array.from(f.children).map(c => c.textContent.trim()).filter(Boolean).join(" · "))
        .filter(Boolean).join(" / ");
      t.parentNode.replaceChild(doc.createTextNode(" " + texto + " "), t);
    }
  }

  function prepararImagenes(doc, modo) {
    for (const img of Array.from(doc.querySelectorAll("img"))) {
      const alt = String(img.getAttribute("alt") || img.getAttribute("title") || "").replace(/\s+/g, " ").trim();
      const texto = modo === "quitar" ? "" : alt ? `[Imagen: ${alt}]` : "[Imagen]";
      img.parentNode.replaceChild(doc.createTextNode(texto), img);
    }
  }

  function quitarComentarios(raizDom) {
    const quitar = [];
    const recorrer = nodo => {
      for (let n = nodo.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 8) quitar.push(n);
        else if (n.nodeType === 1) recorrer(n);
      }
    };
    recorrer(raizDom);
    quitar.forEach(n => n.parentNode.removeChild(n));
  }

  function limpiarDom(doc, opciones) {
    for (const n of Array.from(doc.querySelectorAll(BASURA))) if (n.parentNode) n.parentNode.removeChild(n);
    quitarComentarios(doc.body || doc);
    // Enlaces peligrosos (javascript:, data:…) o internos → solo texto
    for (const a of Array.from(doc.querySelectorAll("a"))) {
      const href = String(a.getAttribute("href") || "").trim();
      if (!/^(https?:|mailto:)/i.test(href)) a.removeAttribute("href");
    }
    estilosAEtiquetas(doc);
    aplanarTablasAnidadas(doc);
    aplanarTablasDeMaquetacion(doc);
    if (opciones.imagenes !== "conservar") prepararImagenes(doc, opciones.imagenes);
  }

  // ---------- Reglas de Turndown ----------
  function anchoCelda(c) {
    return Math.max(1, parseInt(c.getAttribute("colspan") || "1", 10) || 1);
  }

  function columnasDeFila(fila) {
    return celdasDe(fila).reduce((s, c) => s + anchoCelda(c), 0);
  }

  function reglasDeTabla(td) {
    td.addRule("seccionTabla", { filter: ["thead", "tbody", "tfoot"], replacement: c => c });
    td.addRule("celda", {
      filter: ["th", "td"],
      replacement(contenido, nodo) {
        const texto = contenido.replace(/\n+/g, " ").replace(/\s+/g, " ").replace(/\|/g, "\\|").trim();
        const primera = celdasDe(nodo.parentNode)[0] === nodo;
        return (primera ? "| " : "") + texto + " |" + " |".repeat(anchoCelda(nodo) - 1) + " ";
      }
    });
    td.addRule("fila", {
      filter: "tr",
      replacement(contenido, nodo) {
        const tabla = tablaDe(nodo);
        const filas = tabla ? filasDe(tabla) : [nodo];
        const maxCols = filas.reduce((m, f) => Math.max(m, columnasDeFila(f)), 0);
        const faltan = Math.max(0, maxCols - columnasDeFila(nodo));
        let linea = "\n" + contenido.trim() + " |".repeat(faltan);
        if (filas[0] === nodo) linea += "\n|" + " --- |".repeat(Math.max(1, maxCols));
        return linea;
      }
    });
    td.addRule("tabla", {
      filter: "table",
      replacement: contenido => "\n\n" + contenido.replace(/\n{2,}/g, "\n").trim() + "\n\n"
    });
  }

  function reglasDeTexto(td) {
    td.addRule("tachado", { filter: ["del", "s", "strike"], replacement: c => (c.trim() ? "~~" + c.trim() + "~~" : "") });
    td.addRule("superindice", { filter: ["sup"], replacement: c => (/^\d+$/.test(c.trim()) ? "^" + c.trim() : c) });
    td.addRule("neutros", { filter: ["sub", "u", "ins", "mark", "font", "center", "small", "big", "span"], replacement: c => c });
    // Enlaces sin destino útil → solo texto; si el texto es la propia URL → URL desnuda
    td.addRule("enlace", {
      filter: node => node.nodeName === "A",
      replacement(contenido, nodo) {
        const href = nodo.getAttribute("href");
        const texto = contenido.trim();
        if (!href || !texto) return contenido;
        if (texto === href || texto === href.replace(/^mailto:/i, "")) return texto;
        return `[${texto}](${href.replace(/\)/g, "%29").replace(/\s/g, "%20")})`;
      }
    });
  }

  function crearTurndown() {
    const Turndown = raiz.TurndownService;
    if (!Turndown) throw new Error("No se ha podido cargar el conversor de HTML. Recarga la página.");
    const td = new Turndown({
      headingStyle: "atx",
      hr: "---",
      bulletListMarker: "-",
      codeBlockStyle: "fenced",
      emDelimiter: "*",
      strongDelimiter: "**",
      linkStyle: "inlined"
    });
    td.escape = s => s;           // sin barras invertidas: menos ruido y menos tokens
    td.remove(["head", "title"]);
    reglasDeTabla(td);
    reglasDeTexto(td);
    return td;
  }

  // ---------- API ----------
  // html: texto HTML · opciones: { imagenes } → { markdown, titulo }
  function htmlAMarkdown(html, opciones) {
    if (typeof DOMParser === "undefined") throw new Error("Este navegador no puede leer HTML.");
    // Los fragmentos (mammoth, portapapeles) se envuelven para que todo quede dentro de <body>
    const fuente = String(html || "");
    const completo = /<body[\s>]/i.test(fuente) ? fuente : `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${fuente}</body></html>`;
    const doc = new DOMParser().parseFromString(completo, "text/html");
    const tituloNodo = doc.querySelector("title");
    const titulo = tituloNodo ? tituloNodo.textContent.replace(/\s+/g, " ").trim() : "";
    limpiarDom(doc, opciones || {});
    const cuerpo = doc.body ? doc.body.innerHTML : doc.documentElement.innerHTML;
    const markdown = crearTurndown().turndown(cuerpo || "")
      .replace(/\*\*(\s*)\*\*/g, "$1")              // negritas partidas por Google Docs: **a****b**
      .replace(/^(\s*)[-*]\s+\n/gm, "");            // elementos de lista vacíos
    return { markdown, titulo };
  }

  async function convertir(bytes, ctx) {
    const html = U().decodificarTexto(bytes);
    const { markdown, titulo } = htmlAMarkdown(html, (ctx && ctx.opciones) || {});
    const avisos = [];
    if (!markdown.trim()) avisos.push("La página no contiene texto legible (quizá se genera con JavaScript al abrirla).");
    return { markdown, avisos, meta: { tipo: "Página web (HTML)", titulo: titulo || undefined } };
  }

  F2M.conversores.html = { tipo: "Página web (HTML)", extensiones: ["html", "htm", "xhtml"], convertir, htmlAMarkdown };
  if (typeof module === "object" && module.exports) module.exports = F2M.conversores.html;
})(typeof globalThis !== "undefined" ? globalThis : this);
