// ============================================================
//  vista-previa.js — File2MD · Markdown → HTML seguro para la vista previa
//
//  marked (vendor/marked) con un renderizador que:
//   - escapa cualquier HTML del documento (nunca se ejecuta nada),
//   - solo deja enlaces http(s) y mailto (se abren en otra pestaña),
//   - muestra las imágenes como una marca [Imagen], sin cargarlas.
//  También extrae los títulos para el panel «Estructura».
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  const esc = s => F2M.utilidades.escaparHTML(s);
  let configurado = false;

  // Cabecera YAML (--- … ---) → lista de pares [clave, valor] y el resto del texto
  function separarCabecera(md) {
    const texto = String(md || "").replace(/\r\n?/g, "\n");
    const m = /^---\n([\s\S]*?)\n---\n+/.exec(texto);
    if (!m) return { meta: [], cuerpo: texto };
    const meta = m[1].split("\n").map(linea => {
      const i = linea.indexOf(":");
      if (i <= 0) return null;
      const bruto = linea.slice(i + 1).trim();
      let valor = bruto;
      if (/^".*"$/.test(bruto)) { try { valor = JSON.parse(bruto); } catch (e) { valor = bruto.slice(1, -1); } }
      return [linea.slice(0, i).trim(), String(valor)];
    }).filter(Boolean);
    return { meta, cuerpo: texto.slice(m[0].length) };
  }

  function configurar() {
    const marked = raiz.marked;
    if (!marked || configurado) return;
    marked.use({
      gfm: true,
      breaks: false,
      renderer: {
        html(token) { return esc(token.text || token.raw || ""); },
        link(token) {
          const texto = this.parser.parseInline(token.tokens || []);
          const href = String(token.href || "");
          return /^(https?:|mailto:)/i.test(href) ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${texto}</a>` : texto;
        },
        image(token) { return `<span class="marca-imagen">[Imagen${token.text ? ": " + esc(token.text) : ""}]</span>`; }
      }
    });
    configurado = true;
  }

  function aHtml(md) {
    configurar();
    const { meta, cuerpo } = separarCabecera(md);
    const cabecera = meta.length
      ? `<div class="metadatos">${meta.map(([k, v]) => `<span><b>${esc(k)}:</b> ${esc(v)}</span>`).join("")}</div>`
      : "";
    const html = raiz.marked ? raiz.marked.parse(cuerpo) : `<pre>${esc(cuerpo)}</pre>`;
    return `${cabecera}<div class="md">${html}</div>`;
  }

  // Títulos del Markdown con su posición (para saltar a ellos en el editor)
  function titulos(md) {
    const salida = [];
    let pos = 0, enCodigo = false;
    for (const linea of String(md || "").split("\n")) {
      if (/^\s*(```|~~~)/.test(linea)) enCodigo = !enCodigo;
      const m = !enCodigo && /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(linea);
      if (m) salida.push({ nivel: m[1].length, texto: m[2].replace(/\*\*/g, ""), pos });
      pos += linea.length + 1;
    }
    return salida;
  }

  F2M.vistaPrevia = { aHtml, titulos, separarCabecera };
})(typeof globalThis !== "undefined" ? globalThis : this);
