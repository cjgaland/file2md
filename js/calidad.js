// ============================================================
//  calidad.js — File2MD · ¿cuánto fiarse de la conversión?
//
//  - evaluar(): semáforo de fiabilidad (alta / media / baja) con los
//    motivos y un consejo práctico, a partir de lo que informan los
//    conversores (páginas escaneadas, OCR, tablas, columnas, imágenes…).
//  - instruccionClaude(): texto listo para pegar en Claude junto al
//    documento original cuando la conversión local no basta.
//  - tokensDelOriginal(): coste aproximado si se diera el original a
//    Claude (PDF: 1.500–3.000 tokens por página; imagen: ancho×alto/750).
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});

  const CONFIANZA_BAJA = 60;
  const ORDEN = { alta: 0, media: 1, baja: 2 };

  const CONSEJOS = {
    alta: "Puedes usar este Markdown con confianza.",
    media: "Revisa las partes señaladas comparándolas con el original antes de usarlo.",
    baja: "Mejor pide a Claude que lo transcriba (botón de abajo) o sube también el original."
  };

  function contarImagenes(md) {
    return (String(md || "").match(/\[Imagen(?::[^\]]*)?\]/g) || []).length;
  }

  function motivosPdf(meta) {
    const m = [];
    const sinOcr = (meta.escaneadas || 0) - (meta.paginasOcr || 0);
    if (sinOcr > 0) m.push(["baja", `${sinOcr === 1 ? "Una página escaneada no tiene" : sinOcr + " páginas escaneadas no tienen"} texto.`]);
    if (meta.paginasOcr) {
      const mala = meta.confianzaOcr !== undefined && meta.confianzaOcr < CONFIANZA_BAJA;
      m.push([mala ? "baja" : "media", `Texto reconocido por OCR en ${meta.paginasOcr === 1 ? "una página" : meta.paginasOcr + " páginas"}${mala ? " con poca calidad" : ""}.`]);
    }
    if (meta.tablas) m.push(["media", `${meta.tablas === 1 ? "Una tabla reconstruida" : meta.tablas + " tablas reconstruidas"}: comprueba cifras y celdas.`]);
    if (meta.paginasDosColumnas) m.push(["media", "Maquetación a dos columnas: revisa el orden de lectura."]);
    if (meta.imagenes) m.push(["media", "Tiene gráficos o imágenes cuyo contenido no pasa al texto."]);
    return m;
  }

  function motivosGenerales(resultado, md) {
    const m = [];
    const meta = resultado.meta || {};
    const clave = resultado.clave;
    if (clave === "imagen") {
      const mala = meta.confianzaOcr !== undefined && meta.confianzaOcr < CONFIANZA_BAJA;
      m.push([mala ? "baja" : "media", mala ? "Foto con poca calidad: el OCR puede haber fallado." : "Texto obtenido por OCR: revisa cifras y nombres."]);
    }
    if (clave === "doc") m.push(["media", "Word antiguo (.doc): conversión básica sin estilos."]);
    if ((resultado.avisos || []).some(a => /filas|recortad/i.test(a))) m.push(["media", "La hoja se ha recortado por su tamaño."]);
    if (clave !== "pdf" && clave !== "imagen") {
      const n = contarImagenes(md);
      if (n) m.push(["media", `${n === 1 ? "Una imagen" : n + " imágenes"} (diagramas, algoritmos…) no pasan al texto.`]);
    }
    if (String(md || "").replace(/^---[\s\S]*?---/, "").trim().length < 40) m.push(["baja", "Apenas se ha podido extraer texto."]);
    return m;
  }

  // resultado: el de F2M.conversor (markdown, avisos, meta, clave) · md: Markdown final
  function evaluar(resultado, md) {
    if (!resultado) return null;
    const motivos = (resultado.clave === "pdf" ? motivosPdf(resultado.meta || {}) : []).concat(motivosGenerales(resultado, md));
    const nivel = motivos.reduce((peor, [n]) => (ORDEN[n] > ORDEN[peor] ? n : peor), "alta");
    const titulos = { alta: "Fiabilidad alta", media: "Fiabilidad media", baja: "Fiabilidad baja" };
    return { nivel, titulo: titulos[nivel], motivos: motivos.map(([, t]) => t), consejo: CONSEJOS[nivel] };
  }

  function instruccionClaude(nombre) {
    return [
      `Transcribe íntegramente el documento adjunto («${nombre}») a Markdown limpio, para usarlo como conocimiento de un Proyecto.`,
      "",
      "- No resumas, no omitas ni reformules nada: copia todo el texto en su orden de lectura.",
      "- Usa # para el título del documento y ## / ### para los apartados, respetando la jerarquía original.",
      "- Convierte las tablas en tablas Markdown con todas sus filas, columnas y cifras; si hay celdas combinadas, repite el valor en cada celda.",
      "- Conserva listas, avisos en negrita y unidades exactamente como están (dosis, mg, ml/h, %).",
      "- Describe brevemente entre corchetes los gráficos, algoritmos o imágenes con información: [Figura: …].",
      "- Omite encabezados, pies y números de página repetidos.",
      "- Si algo es ilegible, escribe [ilegible] en lugar de suponerlo.",
      "- Devuelve solo el Markdown, sin comentarios antes ni después."
    ].join("\n");
  }

  // Tokens que costaría dar a Claude el original → { desde, hasta, etiqueta } o null
  function tokensDelOriginal(resultado) {
    const meta = (resultado && resultado.meta) || {};
    if (resultado && resultado.clave === "pdf" && meta.paginas) {
      const [min, max] = (F2M.config && F2M.config.tokensPorPaginaPdf) || [1500, 3000];
      return { desde: meta.paginas * min, hasta: meta.paginas * max, etiqueta: `PDF (${meta.paginas} pág.)` };
    }
    if (resultado && resultado.clave === "imagen" && meta.ancho && meta.alto) {
      // Claude reduce las imágenes a 1.568 px de lado mayor y ≈ 1,15 megapíxeles
      let escala = Math.min(1, 1568 / Math.max(meta.ancho, meta.alto));
      escala = Math.min(escala, Math.sqrt(1150000 / (meta.ancho * meta.alto)));
      const tokens = Math.round((meta.ancho * escala) * (meta.alto * escala) / 750);
      return { desde: tokens, hasta: tokens, etiqueta: "Imagen" };
    }
    return null;
  }

  F2M.calidad = { evaluar, instruccionClaude, tokensDelOriginal, contarImagenes };
  if (typeof module === "object" && module.exports) module.exports = F2M.calidad;
})(typeof globalThis !== "undefined" ? globalThis : this);
