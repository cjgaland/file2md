// ============================================================
//  app.js — File2MD · estado, cola de conversión y eventos
//
//  Los documentos solo viven en memoria (estado.items). Cada elemento
//  conserva su archivo original para poder volver a convertirlo con
//  otras opciones, y su Markdown final (que el usuario puede editar).
//  Nota: los elementos de la cola se modifican en su sitio a propósito,
//  porque la conversión en curso informa del progreso sobre ese objeto.
// ============================================================
(function () {
  "use strict";

  const F2M = window.F2M;
  const C = F2M.conversor, A = F2M.acciones, I = F2M.interfaz, V = F2M.version;
  const $ = id => document.getElementById(id);

  const CLAVES_RECONVERSION = ["quitarMargenes", "marcarPaginas", "ocr", "idiomaOcr", "notasOrador"];
  const RE_MENSAJE_PROPIO = /[áéíóúñ¿¡]|^(El|La|Los|Las|No|Este|Esta|Es|Hay|Ese|Ábrelo|Conversión)\s/;
  const MENSAJE_GENERICO = "No se ha podido convertir este archivo. Puede estar dañado, protegido o tener un formato poco habitual. Prueba a abrirlo y guardarlo de nuevo (por ejemplo, como PDF o .docx).";

  const estado = { items: [], activo: null, vista: "md", aLaPar: false, ultimoServicio: "", opciones: F2M.datos.leerOpciones(), trabajando: false, cancelar: null };
  let siguienteId = 1;

  const activo = () => estado.items.find(i => i.id === estado.activo) || null;
  const manejadores = { seleccionar, quitar };
  const hayTrabajoSinGuardar = () => estado.items.some(i => i.estado === "hecho" && !i.guardado);

  // ---------- Pintado ----------
  function pideReconvertir(item) {
    if (!item || item.estado !== "hecho" || item.pegado || !item.opcionesUsadas) return false;
    return CLAVES_RECONVERSION.some(k => item.opcionesUsadas[k] !== estado.opciones[k]);
  }

  function pintarPanelClaude(item) {
    I.estadisticas(item);
    F2M.anonPanel.pintarEstado(item);
    I.avisos(item);
    I.estructura(item, irATitulo);
    I.lote(estado);
  }

  function pintar() {
    const item = activo();
    I.lista(estado, manejadores);
    F2M.movil.contador(estado.items.length);
    I.resultado(estado, item, pideReconvertir(item));
    pintarPanelClaude(item);
  }

  let marcoPendiente = null;
  function pintarProgreso(item) {
    if (marcoPendiente) return;
    marcoPendiente = requestAnimationFrame(() => {
      marcoPendiente = null;
      I.progreso(item, item.id === estado.activo);
    });
  }

  // ---------- Cola de conversión ----------
  function nuevoItem(datos) {
    return Object.assign({
      id: siguienteId++, estado: "cola", progreso: 0, textoProgreso: "", resultado: null,
      markdown: "", editado: false, guardado: false, avisos: [], error: "", opcionesUsadas: null,
      datosDoc: estado.ultimoServicio ? { servicio: estado.ultimoServicio } : {}
    }, datos);
  }

  function encolar(nuevos) {
    if (!nuevos.length) return;
    estado.items = estado.items.concat(nuevos);
    estado.activo = nuevos[0].id;
    pintar();
    if (F2M.movil.esMovil()) F2M.movil.ir("resultado");
    procesarCola();
  }

  function anadirArchivos(archivos) {
    encolar(Array.from(archivos || []).filter(f => f && typeof f.size === "number")
      .map(f => nuevoItem({ nombre: f.name || "documento", tamano: f.size, archivo: f })));
  }

  function anadirPegado(contenido, nombre) {
    const limpio = F2M.utilidades.nombreSeguro(String(nombre || "texto-pegado").trim()) || "texto-pegado";
    encolar([nuevoItem({ nombre: limpio, pegado: contenido })]);
  }

  function mensajeError(e) {
    const m = e && e.message ? String(e.message) : "";
    if (m && RE_MENSAJE_PROPIO.test(m)) return m;
    // Detalle técnico solo en la consola (nunca contenido del documento)
    if (window.console) console.warn("File2MD · error técnico:", e && e.name, m.slice(0, 200));
    return MENSAJE_GENERICO;
  }

  // Markdown final: limpieza + cabecera + datos del documento que haya escrito el usuario
  function finalizarItem(item, resultado, opciones) {
    const md = C.finalizar(resultado, item.nombre, opciones);
    const datos = item.datosDoc || {};
    return Object.values(datos).some(v => String(v || "").trim()) ? A.conCabecera(md, datos) : md;
  }

  async function obtenerResultado(item, opciones, ctx) {
    if (item.pegado) return C.convertirPegado(item.pegado, opciones);
    if (item.tamano > C.MAX_MB * 1024 * 1024) throw new Error(`El archivo pesa más de ${C.MAX_MB} MB. Divídelo en partes más pequeñas.`);
    const bytes = new Uint8Array(await item.archivo.arrayBuffer());
    return C.convertirArchivo({ nombre: item.nombre, bytes }, opciones, ctx);
  }

  async function convertirItem(item) {
    let cancelado = false;
    estado.cancelar = () => { cancelado = true; };
    const opciones = Object.assign({}, estado.opciones);
    Object.assign(item, { estado: "procesando", progreso: 0, textoProgreso: "Preparando…", error: "" });
    pintar();
    const ctx = {
      progreso: (f, texto) => { item.progreso = Math.max(0, Math.min(1, f || 0)); if (texto) item.textoProgreso = texto; pintarProgreso(item); },
      cancelado: () => cancelado
    };
    try {
      const resultado = await obtenerResultado(item, opciones, ctx);
      if (cancelado) throw Object.assign(new Error("Conversión cancelada."), { name: "Cancelado" });
      Object.assign(item, {
        resultado, avisos: resultado.avisos, estado: "hecho", editado: false, guardado: false,
        markdown: finalizarItem(item, resultado, opciones), opcionesUsadas: opciones
      });
    } catch (e) {
      Object.assign(item, { estado: "error", error: e && e.name === "Cancelado" ? "Conversión cancelada." : mensajeError(e) });
    }
    estado.cancelar = null;
    pintar();
  }

  async function procesarCola() {
    if (estado.trabajando) return;
    estado.trabajando = true;
    try {
      let item;
      while ((item = estado.items.find(i => i.estado === "cola"))) await convertirItem(item);
    } finally {
      estado.trabajando = false;
    }
  }

  // ---------- Selección y lista ----------
  function seleccionar(id) {
    aplicarDatosPendientes();
    estado.activo = id;
    pintar();
    if (F2M.movil.esMovil()) F2M.movil.ir("resultado");
  }

  function quitar(id) {
    const item = estado.items.find(i => i.id === id);
    if (!item) return;
    if (item.estado === "procesando" && estado.cancelar) estado.cancelar();
    const indice = estado.items.indexOf(item);
    F2M.vistas.liberar(id);
    estado.items = estado.items.filter(i => i.id !== id);
    if (!estado.items.length) F2M.anonPanel.olvidar();     // sin documentos, las marcas de la sesión sobran
    if (estado.activo === id) {
      const vecino = estado.items[Math.min(indice, estado.items.length - 1)];
      estado.activo = vecino ? vecino.id : null;
    }
    pintar();
  }

  // «Cancelar» actúa sobre el documento que se ve: si aún está en cola, se quita de la lista
  function cancelarActivo() {
    const item = activo();
    if (!item) return;
    if (item.estado === "procesando" && estado.cancelar) estado.cancelar();
    else if (item.estado === "cola") quitar(item.id);
  }

  function vaciar() {
    if (hayTrabajoSinGuardar() && !window.confirm("Hay documentos convertidos que no has descargado ni copiado. ¿Vaciar la lista de todos modos?")) return;
    if (estado.cancelar) estado.cancelar();
    estado.items = [];
    F2M.anonPanel.olvidar();                  // las marcas de la sesión también se olvidan
    if (F2M.original) F2M.original.liberarTodo();
    estado.activo = null;
    pintar();
  }

  // ---------- Opciones ----------
  function aplicarLimpieza() {
    for (const it of estado.items) {
      if (it.estado === "hecho" && !it.editado) it.markdown = finalizarItem(it, it.resultado, estado.opciones);
    }
  }

  function cambiarOpcion(clave, valor) {
    estado.opciones = Object.assign({}, estado.opciones, { [clave]: valor });
    F2M.datos.guardarOpciones(estado.opciones);
    if (!CLAVES_RECONVERSION.includes(clave)) aplicarLimpieza();
    pintar();
  }

  function iniciarOpciones() {
    for (const el of document.querySelectorAll("[data-opcion]")) {
      const clave = el.dataset.opcion;
      if (el.type === "checkbox") el.checked = !!estado.opciones[clave];
      else el.value = estado.opciones[clave];
      el.addEventListener("change", () => cambiarOpcion(clave, el.type === "checkbox" ? el.checked : el.value));
    }
  }

  function reconvertir() {
    const item = activo();
    if (!item || item.pegado) return;
    if (item.editado && !window.confirm("Has corregido o anonimizado este documento. Si lo vuelves a convertir, se perderán esos cambios. ¿Continuar?")) return;
    Object.assign(item, { estado: "cola", progreso: 0 });
    pintar();
    procesarCola();
  }

  // ---------- Editor y estructura ----------
  let temporizadorEditor = null;
  function alEditar() {
    const item = activo();
    if (!item || item.estado !== "hecho") return;
    Object.assign(item, { markdown: $("editor").value, editado: true, guardado: false });
    F2M.panelClaude.olvidarRelleno();          // si se edita la cabecera a mano, los campos se releen
    clearTimeout(temporizadorEditor);
    temporizadorEditor = setTimeout(() => { pintarPanelClaude(item); I.lista(estado, manejadores); }, 350);
  }

  // Salta a un título: calcula las líneas visuales (el cuadro parte las líneas largas)
  function irATitulo(pos) {
    const item = activo();
    if (item && !F2M.vistas.paneles(estado, item).includes("editor-marco")) cambiarVista("md");
    const editor = $("editor");
    if (item) F2M.vistas.irAPaginaDeTitulo(item, editor.value.slice(pos).split("\n")[0].replace(/^#+\s+/, ""), pos);
    const estilo = getComputedStyle(editor);
    const alto = parseFloat(estilo.lineHeight) || 22;
    const anchoCaracter = (parseFloat(estilo.fontSize) || 13.5) * 0.6;
    const porLinea = Math.max(20, Math.floor((editor.clientWidth - 56) / anchoCaracter));
    const visuales = editor.value.slice(0, pos).split("\n").slice(0, -1).reduce((s, l) => s + Math.max(1, Math.ceil(l.length / porLinea)), 0);
    editor.focus({ preventScroll: true });
    editor.setSelectionRange(pos, pos);
    editor.scrollTop = Math.max(0, visuales * alto - 30);
  }

  function cambiarVista(vista) {
    estado.vista = vista;
    pintar();
  }

  // ---------- Acciones sobre el resultado ----------
  function marcarGuardado(items) {
    for (const it of items) it.guardado = true;
  }

  // Antes de que el texto salga de la app: aviso si quedan datos de pacientes sin revisar
  const puedeSalir = items => F2M.anonPanel.antesDeEnviar(items);

  async function copiar() {
    const item = activo();
    if (!item || item.estado !== "hecho" || !(await puedeSalir([item]))) return;
    const ok = await A.copiar(item.markdown);
    if (ok) marcarGuardado([item]);
    I.avisar(ok ? "Copiado. Pégalo en Claude o en el conocimiento de tu Proyecto." : "No se ha podido copiar. Vuelve a pulsar «Copiar» o usa «Descargar .md».");
  }

  async function descargar() {
    const item = activo();
    if (!item || item.estado !== "hecho" || !(await puedeSalir([item]))) return;
    A.descargar(A.nombreMd(item.nombre), item.markdown);
    marcarGuardado([item]);
    I.avisar("Descargado: " + A.nombreMd(item.nombre));
  }

  async function compartir() {
    const item = activo();
    if (!item || item.estado !== "hecho" || !(await puedeSalir([item]))) return;
    const r = await A.compartir(A.nombreMd(item.nombre), item.markdown);
    if (r === "ok") marcarGuardado([item]);
    if (r === "error") I.avisar("No se ha podido compartir. Vuelve a pulsar «Compartir» o usa «Descargar .md».");
  }

  const listos = () => estado.items.filter(i => i.estado === "hecho");

  async function descargarZip() {
    const docs = listos();
    if (!docs.length || !(await puedeSalir(docs))) return;
    A.descargar("File2MD_documentos.zip", new Blob([A.zip(docs)], { type: "application/zip" }));
    marcarGuardado(docs);
  }

  async function unirTodo() {
    const docs = listos();
    if (!docs.length || !(await puedeSalir(docs))) return;
    A.descargar("File2MD_recopilacion.md", A.unir(docs));
    marcarGuardado(docs);
    I.avisar(`${docs.length} documentos unidos en un solo .md`);
  }

  // ---------- Entrada: arrastrar, elegir, pegar, foto, ejemplo ----------
  const llevaArchivos = e => !!(e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files"));

  function iniciarArrastre() {
    const zona = $("zona");
    let dentro = 0;
    window.addEventListener("dragenter", e => { if (llevaArchivos(e)) { dentro++; zona.classList.add("encima"); } });
    window.addEventListener("dragleave", e => { if (llevaArchivos(e) && --dentro <= 0) { dentro = 0; zona.classList.remove("encima"); } });
    window.addEventListener("dragover", e => { if (llevaArchivos(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } });
    window.addEventListener("drop", e => {
      if (!llevaArchivos(e)) return;
      e.preventDefault();                       // evita que el navegador abra el archivo
      dentro = 0;
      zona.classList.remove("encima");
      anadirArchivos(e.dataTransfer.files);
    });
  }

  function iniciarSelectores() {
    const zona = $("zona");
    zona.addEventListener("click", () => $("selector").click());
    zona.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("selector").click(); } });
    for (const id of ["selector", "selector-foto"]) {
      $(id).addEventListener("change", e => { anadirArchivos(e.target.files); e.target.value = ""; });
    }
    $("btn-foto").addEventListener("click", () => $("selector-foto").click());
    $("btn-ejemplo").addEventListener("click", cargarEjemplo);
  }

  async function cargarEjemplo() {
    try {
      const r = await fetch("ejemplos/ejemplo_guia_sepsis.pdf");
      if (!r.ok) throw new Error("sin ejemplo");
      const blob = await r.blob();
      anadirArchivos([new File([blob], "ejemplo_guia_sepsis.pdf", { type: "application/pdf" })]);
    } catch (e) {
      I.avisar("No se ha podido cargar el ejemplo. Comprueba la conexión.");
    }
  }

  let pegadoCapturado = null;
  function iniciarPegar() {
    const dlg = $("dlg-pegar"), zona = $("pegar-zona");
    $("btn-pegar").addEventListener("click", () => {
      pegadoCapturado = null;
      zona.replaceChildren();
      dlg.showModal();
      zona.focus();
    });
    zona.addEventListener("paste", e => {
      e.preventDefault();
      const html = e.clipboardData.getData("text/html"), texto = e.clipboardData.getData("text/plain");
      pegadoCapturado = { html, texto };
      zona.textContent = texto || "(Contenido con formato pegado)";     // vista simple, sin interpretar HTML
    });
    zona.addEventListener("input", () => { pegadoCapturado = null; });
    $("btn-pegar-convertir").addEventListener("click", () => {
      const contenido = pegadoCapturado || { html: "", texto: zona.innerText || "" };
      if (!contenido.html && !String(contenido.texto).trim()) return I.avisar("Pega primero algún texto.");
      anadirPegado(contenido, $("pegar-nombre").value);
      dlg.close();
    });
    document.addEventListener("paste", pegarEnCualquierSitio);
  }

  // Ctrl/⌘ + V fuera de los cuadros de texto: convierte directamente lo pegado (también capturas)
  function pegarEnCualquierSitio(e) {
    if (document.querySelector("dialog[open]")) return;
    if (e.target && e.target.closest && e.target.closest("textarea, input, select, [contenteditable='true']")) return;
    const archivos = Array.from((e.clipboardData && e.clipboardData.files) || []);
    if (archivos.length) { e.preventDefault(); anadirArchivos(archivos); return; }
    const html = e.clipboardData.getData("text/html"), texto = e.clipboardData.getData("text/plain");
    if (!html && !texto.trim()) return;
    e.preventDefault();
    anadirPegado({ html, texto }, "texto-pegado-" + siguienteId);
    I.avisar("Texto pegado: convirtiéndolo a Markdown…");
  }

  // ---------- Cabecera, información e instalación ----------
  function iniciarTema() {
    const aplicar = tema => {
      document.documentElement.setAttribute("data-tema", tema);
      $("meta-tema").setAttribute("content", tema === "oscuro" ? "#1e1a17" : "#b3471b");
    };
    aplicar(document.documentElement.getAttribute("data-tema") || "claro");
    $("btn-tema").addEventListener("click", () => {
      const nuevo = document.documentElement.getAttribute("data-tema") === "oscuro" ? "claro" : "oscuro";
      aplicar(nuevo);
      F2M.datos.guardarTema(nuevo);
    });
  }

  function ajustarEnlacesManual() {
    if (!A.esAppInstaladaIOS()) return;
    for (const a of document.querySelectorAll('a[href^="docs/manual"]')) {
      a.removeAttribute("download");
      a.target = "_blank";
      a.rel = "noopener";
    }
  }

  function iniciarInfo() {
    ajustarEnlacesManual();
    const dlg = $("dlg-info");
    const correo = `mailto:${F2M.config.correoSugerencias}?subject=${encodeURIComponent("Sugerencia – File2MD v" + V.VERSION)}`;
    for (const id of ["pie-sugerencias", "info-sugerencias"]) $(id).href = correo;
    for (const id of ["enlace-anonimizar", "info-anonimizador"]) $(id).href = F2M.config.urlAnonimizador;
    $("pie-version").textContent = "v" + V.VERSION;
    $("info-version").textContent = "v" + V.VERSION;
    $("info-fecha").textContent = "Publicada el " + V.FECHA;
    $("info-novedades").replaceChildren(...V.NOVEDADES.map(n => Object.assign(document.createElement("li"), { textContent: n })));
    for (const id of ["btn-info", "pie-ayuda"]) $(id).addEventListener("click", () => dlg.showModal());
    $("btn-cerrar-info").addEventListener("click", () => dlg.close());
    dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
    const comprobar = async () => {
      $("info-estado-version").textContent = "Comprobando…";
      const texto = await V.comprobar(true);
      $("info-estado-version").textContent = texto;
      I.avisar(texto);
    };
    $("info-actualizar").addEventListener("click", comprobar);
    $("pie-actualizar").addEventListener("click", comprobar);
  }

  function iniciarInstalacion() {
    let aviso = null;
    window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); aviso = e; $("btn-instalar").hidden = false; });
    $("btn-instalar").addEventListener("click", async () => {
      if (!aviso) return;
      aviso.prompt();
      await aviso.userChoice.catch(() => null);
      aviso = null;
      $("btn-instalar").hidden = true;
    });
    window.addEventListener("appinstalled", () => { $("btn-instalar").hidden = true; I.avisar("File2MD instalada como app."); });
  }

  function iniciarImpresion() {
    window.addEventListener("beforeprint", () => {
      const item = activo();
      if (item && item.estado === "hecho") $("vista").innerHTML = F2M.vistaPrevia.aHtml(item.markdown);
      $("impresion-cabecera").textContent = `File2MD v${V.VERSION} · ${item ? item.nombre : ""} · ${new Date().toLocaleDateString("es-ES")}`;
    });
    window.addEventListener("afterprint", pintar);
  }

  // ---------- Arranque ----------
  function iniciarEventos() {
    $("editor").addEventListener("input", alEditar);
    $("tab-md").addEventListener("click", () => cambiarVista("md"));
    $("tab-vista").addEventListener("click", () => cambiarVista("vista"));
    $("tab-original").addEventListener("click", () => cambiarVista("original"));
    $("btn-alapar").addEventListener("click", () => { estado.aLaPar = !estado.aLaPar; pintar(); });
    window.matchMedia(F2M.vistas.ANCHO_A_LA_PAR).addEventListener("change", pintar);
    document.querySelector(".pestanas").addEventListener("keydown", e => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const visibles = [["tab-md", "md"], ["tab-vista", "vista"], ["tab-original", "original"]].filter(([id]) => !$(id).hidden);
      const actual = Math.max(0, visibles.findIndex(([id]) => $(id).getAttribute("aria-selected") === "true"));
      const [id, vista] = visibles[(actual + (e.key === "ArrowRight" ? 1 : visibles.length - 1)) % visibles.length];
      cambiarVista(vista);
      $(id).focus();
    });
    $("btn-copiar").addEventListener("click", copiar);
    $("btn-descargar").addEventListener("click", descargar);
    $("btn-compartir").addEventListener("click", compartir);
    $("btn-zip").addEventListener("click", descargarZip);
    $("btn-unir").addEventListener("click", unirTodo);
    $("btn-vaciar").addEventListener("click", vaciar);
    $("btn-reconvertir").addEventListener("click", reconvertir);
    $("btn-cancelar").addEventListener("click", cancelarActivo);
    window.addEventListener("beforeunload", e => { if (hayTrabajoSinGuardar()) { e.preventDefault(); e.returnValue = ""; } });
  }

  // ---------- v1.1: herramientas, datos del documento, portada y «Compartir» ----------
  function iniciarHerramientas() {
    $("btn-instruccion").addEventListener("click", async () => {
      const item = activo();
      if (!item) return;
      const ok = await A.copiar(F2M.calidad.instruccionClaude(item.nombre));
      I.avisar(ok ? "Instrucción copiada: abre Claude, adjunta el documento original y pégala." : "No se ha podido copiar la instrucción.");
    });
    $("btn-dividir").addEventListener("click", async () => {
      const item = activo();
      const partes = item ? A.dividir(item.markdown, item.nombre) : [];
      if (partes.length < 2 || !(await puedeSalir([item]))) return;
      const base = F2M.utilidades.nombreSeguro(F2M.utilidades.nombreBase(item.nombre));
      A.descargar(`${base}_capitulos.zip`, new Blob([F2M.utilidades.crearZip(partes)], { type: "application/zip" }));
      marcarGuardado([item]);
      I.avisar(`${partes.length} capítulos descargados en un .zip`);
    });
  }

  // Solo se aplican los campos que el usuario ha tocado, y al documento en el que los escribió
  let temporizadorDatos = null;
  let datosPendientes = null;          // { item, campos }

  function aplicarDatosPendientes() {
    clearTimeout(temporizadorDatos);
    if (!datosPendientes) return;
    const { item, campos } = datosPendientes;
    datosPendientes = null;
    if (campos.servicio && campos.servicio.trim()) estado.ultimoServicio = campos.servicio.trim();
    Object.assign(item, { datosDoc: Object.assign({}, item.datosDoc, campos), markdown: A.conCabecera(item.markdown, campos), guardado: false });
    pintar();
  }

  function alCambiarDatos(e) {
    const item = activo();
    if (!item || item.estado !== "hecho") return;
    const clave = Object.keys(F2M.panelClaude.CAMPOS).find(k => F2M.panelClaude.CAMPOS[k] === e.target.id);
    if (datosPendientes && datosPendientes.item !== item) aplicarDatosPendientes();
    datosPendientes = datosPendientes || { item, campos: {} };
    datosPendientes.campos[clave] = e.target.value;
    clearTimeout(temporizadorDatos);
    temporizadorDatos = setTimeout(aplicarDatosPendientes, 400);
  }

  function iniciarDatosDocumento() {
    for (const id of Object.values(F2M.panelClaude.CAMPOS)) $(id).addEventListener("input", alCambiarDatos);
  }

  async function recibirCompartidos() {
    const r = await F2M.compartido.recoger();
    if (!r) return;
    if (r.error) return I.avisar("No se ha podido recibir el archivo compartido. Ábrelo desde «Elegir archivos».");
    if (!r.archivos.length && !r.texto.trim()) return I.avisar("No ha llegado ningún archivo válido (vacío o de más de 150 MB).");
    if (F2M.portada.estaVisible()) { F2M.portada.ocultar(); F2M.datos.guardarPortadaVista(); }
    if (r.archivos.length) anadirArchivos(r.archivos);
    else if (r.texto.trim()) anadirPegado({ html: "", texto: r.texto }, "texto-compartido");
  }

  function iniciar() {
    F2M.movil.iniciar();
    F2M.vistas.iniciar(activo);
    F2M.portada.iniciar({ alEmpezar: () => $("zona").focus(), alVerEjemplo: cargarEjemplo });
    $("btn-portada").addEventListener("click", () => F2M.portada.mostrar());
    F2M.anonPanel.iniciar({
      activo, seleccionar, avisar: I.avisar,
      actualizar: (item, cambios) => { Object.assign(item, cambios); F2M.panelClaude.olvidarRelleno(); pintar(); }
    });
    iniciarHerramientas();
    iniciarDatosDocumento();
    iniciarOpciones();
    iniciarEventos();
    iniciarArrastre();
    iniciarSelectores();
    iniciarPegar();
    iniciarTema();
    iniciarInfo();
    iniciarInstalacion();
    iniciarImpresion();
    V.iniciar();
    pintar();
    recibirCompartidos();
  }

  F2M.app = { hayTrabajoSinGuardar, anadirArchivos, anadirPegado, estado };
  iniciar();
})();
