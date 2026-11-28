// ============================================================
//  vistas.js — File2MD · qué se ve en la columna del resultado
//
//  - Editor con color: capa <pre> resaltada (resaltado.js) detrás del
//    textarea, sincronizada al escribir y al desplazar.
//  - Paneles: Markdown, Vista previa, Original (PDF o foto) y «A la par»
//    (Markdown junto al original o la vista previa en pantallas anchas).
//  - Sincronía: al desplazar el Markdown, el original salta a la página
//    del apartado que se está leyendo.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  const $ = id => document.getElementById(id);

  const ANCHO_A_LA_PAR = "(min-width: 1500px)";
  let itemOriginal = null;
  let ultimaPagina = 0;
  let temporizadorCapa = null;
  let marcoSincronia = null;

  const hayAnchoParaALaPar = () => window.matchMedia(ANCHO_A_LA_PAR).matches;
  const tieneOriginal = item => !!(item && F2M.original && F2M.original.disponible(item));

  // Paneles visibles para el elemento activo (ya convertido)
  function paneles(estado, item) {
    const original = tieneOriginal(item);
    if (estado.aLaPar && hayAnchoParaALaPar()) return ["editor-marco", estado.vista === "vista" || !original ? "vista" : "original"];
    if (estado.vista === "vista") return ["vista"];
    if (estado.vista === "original" && original) return ["original"];
    return ["editor-marco"];
  }

  // Pestaña que se marca como seleccionada
  function pestanaActiva(lista) {
    const derecha = lista[lista.length - 1];
    return derecha === "editor-marco" ? "md" : derecha;
  }

  // ---------- Editor con color ----------
  function pintarCapa() {
    const editor = $("editor"), capa = $("editor-capa");
    const R = F2M.resaltado;
    const usar = !!R && editor.value.length <= R.LIMITE;
    editor.classList.toggle("con-color", usar);
    capa.hidden = !usar;
    if (!usar) return;
    capa.innerHTML = R.aHtml(editor.value) + "\n";        // texto escapado en resaltado.js
    capa.scrollTop = editor.scrollTop;
  }

  function pintarEditor(md) {
    const editor = $("editor");
    if (editor.value !== md) editor.value = md;
    pintarCapa();
  }

  // ---------- Original ----------
  function pintarOriginal(item) {
    if (itemOriginal === item.id && $("original").childElementCount) return;
    itemOriginal = item.id;
    ultimaPagina = 0;
    F2M.original.mostrar($("original"), item, {});
  }

  const normalizar = t => String(t || "").replace(/\*\*/g, "").replace(/\s+/g, " ").trim().toLowerCase();

  // Página del n-ésimo título con ese texto (los títulos pueden repetirse: «Observaciones»…)
  function paginaDeTitulo(item, texto, ocurrencia) {
    const lista = (item && item.resultado && item.resultado.meta && item.resultado.meta.titulosPorPagina) || [];
    const buscado = normalizar(texto);
    const iguales = lista.filter(([t]) => normalizar(t) === buscado);
    const hallado = iguales[Math.min(ocurrencia || 0, iguales.length - 1)];
    return hallado ? hallado[1] : 0;
  }

  // Cuántas veces aparece antes ese mismo título en el Markdown
  function ocurrenciaDe(titulos, indice) {
    const buscado = normalizar(titulos[indice].texto);
    return titulos.slice(0, indice).filter(t => normalizar(t.texto) === buscado).length;
  }

  // Página del original que corresponde a lo visible en el editor (por el último título leído)
  function sincronizarOriginal(item) {
    if ($("original").hidden || !tieneOriginal(item)) return;
    const editor = $("editor");
    const maximo = editor.scrollHeight - editor.clientHeight;
    const posicion = Math.floor((maximo > 0 ? editor.scrollTop / maximo : 0) * editor.value.length);
    const titulos = F2M.vistaPrevia.titulos(editor.value);
    let indice = -1;
    while (indice + 1 < titulos.length && titulos[indice + 1].pos <= posicion) indice++;
    // Antes del primer título → página 1; título sin correspondencia → se queda donde está
    const pagina = indice < 0 ? 1 : paginaDeTitulo(item, titulos[indice].texto, ocurrenciaDe(titulos, indice)) || ultimaPagina || 1;
    if (pagina !== ultimaPagina) {
      ultimaPagina = pagina;
      F2M.original.irAPagina(pagina);
    }
  }

  function irAPaginaDeTitulo(item, texto, pos) {
    const titulos = F2M.vistaPrevia.titulos($("editor").value);
    const indice = titulos.findIndex(t => t.pos === pos);
    const pagina = paginaDeTitulo(item, texto, indice >= 0 ? ocurrenciaDe(titulos, indice) : 0);
    if (pagina && !$("original").hidden) {
      ultimaPagina = pagina;
      F2M.original.irAPagina(pagina);
    }
  }

  function liberar(id) {
    if (itemOriginal === id) itemOriginal = null;
    if (F2M.original) F2M.original.liberar(id);
  }

  // obtenerActivo: () => elemento activo de la lista
  function iniciar(obtenerActivo) {
    const editor = $("editor"), capa = $("editor-capa");
    editor.addEventListener("input", () => {
      cancelAnimationFrame(temporizadorCapa);
      temporizadorCapa = requestAnimationFrame(pintarCapa);      // el texto es transparente: pintar cuanto antes
    });
    editor.addEventListener("scroll", () => {
      capa.scrollTop = editor.scrollTop;
      if (marcoSincronia) return;
      marcoSincronia = setTimeout(() => { marcoSincronia = null; sincronizarOriginal(obtenerActivo()); }, 150);
    });
  }

  F2M.vistas = { paneles, pestanaActiva, hayAnchoParaALaPar, tieneOriginal, pintarEditor, pintarCapa, pintarOriginal, paginaDeTitulo, irAPaginaDeTitulo, sincronizarOriginal, liberar, iniciar, ANCHO_A_LA_PAR };
})(typeof globalThis !== "undefined" ? globalThis : this);
