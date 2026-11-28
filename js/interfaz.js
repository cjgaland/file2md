// ============================================================
//  interfaz.js — File2MD · pinta la pantalla a partir del estado
//  (lista de documentos, resultado, tokens, avisos y estructura).
//  Todo el texto del usuario se inserta con textContent: nunca como HTML.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  const U = () => F2M.utilidades;
  const $ = id => document.getElementById(id);

  const ETIQUETAS = { cola: "En cola", procesando: "Convirtiendo…", hecho: "Listo", error: "Error" };
  const numero = n => Number(n || 0).toLocaleString("es-ES");

  function tamano(bytes) {
    if (!bytes) return "—";
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1048576) return numero(Math.round(bytes / 1024)) + " KB";
    return (bytes / 1048576).toLocaleString("es-ES", { maximumFractionDigits: 1 }) + " MB";
  }

  function crear(etiqueta, clase, texto) {
    const el = document.createElement(etiqueta);
    if (clase) el.className = clase;
    if (texto !== undefined) el.textContent = texto;
    return el;
  }

  // Familia de formato → color del distintivo de la lista
  const FAMILIAS = { pdf: "pdf", docx: "word", docm: "word", dotx: "word", doc: "word", odt: "word", rtf: "word",
    xlsx: "hoja", ods: "hoja", csv: "hoja", tsv: "hoja", pptx: "presentacion",
    jpg: "imagen", jpeg: "imagen", png: "imagen", webp: "imagen", gif: "imagen", bmp: "imagen", html: "web", htm: "web", xhtml: "web" };

  // ---------- Lista ----------
  function detalleItem(item) {
    if (item.estado === "hecho") return `${item.resultado.meta.tipo} · ≈ ${numero(U().estimarTokens(item.markdown))} tokens`;
    if (item.estado === "procesando") return item.textoProgreso || "Convirtiendo…";
    if (item.estado === "error") return item.error;
    return item.pegado ? "Texto pegado" : tamano(item.tamano);
  }

  // <li> (elemento de lista) › tarjeta seleccionable (role=button) + botón × aparte
  function elementoItem(item, esActivo, manejadores) {
    const li = crear("li", "fila-item");
    const tarjeta = crear("div", "item");
    tarjeta.dataset.id = item.id;
    tarjeta.tabIndex = 0;
    tarjeta.setAttribute("role", "button");
    tarjeta.setAttribute("aria-current", esActivo ? "true" : "false");
    const ext = U().extension(item.nombre) || (item.pegado ? "txt" : "?");
    const textos = crear("div");
    textos.append(crear("div", "item-nombre", item.nombre), crear("div", "item-detalle", detalleItem(item)));
    const quitar = crear("button", "item-quitar", "×");
    quitar.type = "button";
    quitar.setAttribute("aria-label", `Quitar ${item.nombre} de la lista`);
    quitar.addEventListener("click", e => { e.stopPropagation(); manejadores.quitar(item.id); });
    const distintivo = crear("span", "item-ext", ext.slice(0, 4));
    distintivo.dataset.familia = FAMILIAS[ext] || "texto";
    tarjeta.append(distintivo, textos, crear("span", `item-estado ${item.estado}`, ETIQUETAS[item.estado]));
    if (item.estado === "procesando") {
      const barra = crear("div", "item-barra");
      const relleno = crear("div");
      relleno.style.width = Math.round(item.progreso * 100) + "%";
      barra.append(relleno);
      tarjeta.append(barra);
    }
    tarjeta.addEventListener("click", () => manejadores.seleccionar(item.id));
    tarjeta.addEventListener("keydown", e => {
      if (e.target === tarjeta && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); manejadores.seleccionar(item.id); }
    });
    li.append(tarjeta, quitar);
    return li;
  }

  // Repinta la lista sin perder el foco del teclado
  function lista(estado, manejadores) {
    const enfocado = document.activeElement;
    const fila = enfocado && enfocado.closest ? enfocado.closest(".fila-item") : null;
    const idFoco = fila ? fila.querySelector(".item").dataset.id : null;
    const enQuitar = !!(enfocado && enfocado.classList && enfocado.classList.contains("item-quitar"));
    $("lista").replaceChildren(...estado.items.map(it => elementoItem(it, it.id === estado.activo, manejadores)));
    if (idFoco) {
      const nuevo = document.querySelector(`.item[data-id="${idFoco}"]`);
      if (nuevo) (enQuitar ? nuevo.parentNode.querySelector(".item-quitar") : nuevo).focus({ preventScroll: true });
    }
    const hechos = estado.items.filter(i => i.estado === "hecho").length;
    const total = estado.items.length;
    $("lista-resumen").textContent = total ? `${total} documento${total > 1 ? "s" : ""} · ${hechos} listo${hechos === 1 ? "" : "s"}` : "Ningún documento todavía";
    $("btn-vaciar").hidden = total === 0;
  }

  function progreso(item, esActivo) {
    const li = document.querySelector(`.item[data-id="${item.id}"]`);
    if (li) {
      const relleno = li.querySelector(".item-barra > div");
      if (relleno) relleno.style.width = Math.round(item.progreso * 100) + "%";
      const detalle = li.querySelector(".item-detalle");
      if (detalle) detalle.textContent = detalleItem(item);
    }
    if (esActivo) {
      $("progreso-texto").textContent = item.textoProgreso || "Convirtiendo…";
      $("progreso-barra").style.width = Math.round(item.progreso * 100) + "%";
      document.querySelector("#progreso .barra").setAttribute("aria-valuenow", String(Math.round(item.progreso * 100)));
    }
  }

  // ---------- Resultado ----------
  const PANELES = ["vacio", "progreso", "error-activo", "editor-marco", "vista", "original"];

  function mostrar(lista) {
    for (const id of PANELES) $(id).hidden = !lista.includes(id);
    document.querySelector(".resultado-cuerpo").classList.toggle("a-la-par", lista.length > 1);
  }

  function botonesResultado(activo) {
    const listo = !!activo && activo.estado === "hecho";
    $("btn-copiar").disabled = !listo;
    $("btn-descargar").disabled = !listo;
    $("btn-compartir").hidden = !F2M.acciones.puedeCompartir();
    $("btn-compartir").disabled = !listo;
  }

  // Pestañas (Markdown, Vista previa, Original) y botón «A la par»
  function pestanas(estado, item, activa) {
    const listo = !!item && item.estado === "hecho";
    $("tab-original").hidden = !(listo && F2M.vistas.tieneOriginal(item));
    $("btn-alapar").hidden = !(listo && F2M.vistas.hayAnchoParaALaPar());
    $("btn-alapar").setAttribute("aria-pressed", String(!!estado.aLaPar));
    // «A la par»: el Markdown ya está siempre a la izquierda; las pestañas eligen el panel derecho
    $("tab-md").hidden = listo && !!estado.aLaPar && F2M.vistas.hayAnchoParaALaPar();
    for (const [id, clave] of [["tab-md", "md"], ["tab-vista", "vista"], ["tab-original", "original"]]) {
      $(id).setAttribute("aria-selected", String(activa === clave));
      $(id).tabIndex = activa === clave ? 0 : -1;
    }
  }

  function resultado(estado, item, pideReconvertir) {
    botonesResultado(item);
    $("resultado-nombre").textContent = item ? item.nombre : "Markdown";
    $("aviso-reconvertir").hidden = !pideReconvertir;
    if (!item || item.estado !== "hecho") pestanas(estado, item, "md");
    if (!item) return mostrar(["vacio"]);
    if (item.estado === "cola" || item.estado === "procesando") {
      mostrar(["progreso"]);
      return progreso(item, true);
    }
    if (item.estado === "error") {
      $("error-activo").textContent = item.error;
      return mostrar(["error-activo"]);
    }
    const lista = F2M.vistas.paneles(estado, item);
    pestanas(estado, item, F2M.vistas.pestanaActiva(lista));
    mostrar(lista);
    if (lista.includes("vista")) $("vista").innerHTML = F2M.vistaPrevia.aHtml(item.markdown);   // HTML saneado en vista-previa.js
    if (lista.includes("editor-marco")) F2M.vistas.pintarEditor(item.markdown);
    if (lista.includes("original")) F2M.vistas.pintarOriginal(item);
  }

  // ---------- Para Claude ----------
  function estadisticas(item) {
    const listo = item && item.estado === "hecho";
    const md = listo ? item.markdown : "";
    const tokens = U().estimarTokens(md);
    $("tok-md").textContent = listo ? numero(tokens) : "—";
    $("st-palabras").textContent = listo ? numero(U().contarPalabras(md)) : "—";
    $("st-caracteres").textContent = listo ? numero(md.length) : "—";
    $("st-original").textContent = item && !item.pegado ? tamano(item.tamano) : "—";
    F2M.panelClaude.pintar(item, tokens);
  }

  // Aviso preventivo: patrones típicos de datos personales de pacientes
  const PATRONES_PERSONALES = [
    ["DNI o NIE", /\b(?:[XYZ][ -]?\d{7}|\d{8})[ -]?[A-HJ-NP-TV-Z]\b/],
    ["NUHSA", /\bAN\d{10}\b/i],
    ["nº de historia", /\b(?:NHC|n[º°o]\.?\s*(?:de\s+)?historia)\b/i],
    ["fecha de nacimiento", /\bfecha\s+de\s+nacimiento\b|\bf\.\s?nac\b/i]
  ];

  function datosPersonales(md) {
    return PATRONES_PERSONALES.filter(([, re]) => re.test(md)).map(([nombre]) => nombre);
  }

  function avisos(item) {
    const caja = $("avisos");
    const hijos = [];
    if (item && item.estado === "hecho") {
      const encontrados = datosPersonales(item.markdown);
      if (encontrados.length) hijos.push(crear("p", "aviso", `Posibles datos personales (${encontrados.join(", ")}). Si son de pacientes, anonimiza el documento antes de subirlo a Claude.`));
      for (const a of item.avisos || []) hijos.push(crear("p", "aviso", a));
    }
    caja.replaceChildren(...hijos);
  }

  function estructura(item, alPulsar) {
    const ol = $("estructura");
    const titulos = item && item.estado === "hecho" ? F2M.vistaPrevia.titulos(item.markdown) : [];
    if (!titulos.length) {
      ol.replaceChildren(crear("li", "estructura-vacia", item && item.estado === "hecho" ? "El documento no tiene títulos." : "Los títulos del documento aparecerán aquí."));
      return;
    }
    ol.replaceChildren(...titulos.slice(0, 300).map(t => {
      const li = crear("li", "n" + t.nivel);
      const b = crear("button", "", t.texto);
      b.type = "button";
      b.title = t.texto;
      b.addEventListener("click", () => alPulsar(t.pos));
      li.append(b);
      return li;
    }));
  }

  function lote(estado) {
    const hechos = estado.items.filter(i => i.estado === "hecho");
    $("lote").hidden = hechos.length < 2;
    const tokens = hechos.reduce((s, i) => s + U().estimarTokens(i.markdown), 0);
    $("lote-resumen").textContent = `${hechos.length} documentos listos · ≈ ${numero(tokens)} tokens en total`;
  }

  // ---------- Avisos flotantes ----------
  let temporizador = null;
  function avisar(texto) {
    const el = $("aviso-flotante");
    el.textContent = texto;
    el.classList.add("visible");
    clearTimeout(temporizador);
    temporizador = setTimeout(() => el.classList.remove("visible"), 2800);
  }

  F2M.interfaz = { lista, progreso, resultado, pestanas, estadisticas, avisos, estructura, lote, avisar, tamano, datosPersonales };
})(typeof globalThis !== "undefined" ? globalThis : this);
