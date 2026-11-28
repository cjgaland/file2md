// ============================================================
//  anonimizar-revision.js — File2MD · cuadro «Revisar datos personales»
//
//  Lista agrupada (personas, identificadores, contacto, fechas…) con una
//  casilla por dato, su contexto, la marca que lo sustituirá y cuántas
//  veces aparece. Permite añadir algo más que ocultar. Nada cambia hasta
//  pulsar «Anonimizar». Todo el texto se inserta con textContent.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  const M = () => F2M.anonMarcas;
  const $ = id => document.getElementById(id);

  // { grupos, marcas, marcados: Map(clave → bool), secciones, alAnadir, alAplicar }
  let estado = null;

  function crear(etiqueta, clase, texto) {
    const el = document.createElement(etiqueta);
    if (clase) el.className = clase;
    if (texto !== undefined) el.textContent = texto;
    return el;
  }

  function casilla(marcada, etiquetaAccesible) {
    const c = crear("input");
    c.type = "checkbox";
    c.checked = marcada;
    if (etiquetaAccesible) c.setAttribute("aria-label", etiquetaAccesible);
    return c;
  }

  const rolDe = g => M().rolDe(g, estado.grupos);
  const esProfesional = g => g.tipo === "persona" && rolDe(g) === "PROFESIONAL";

  function etiquetaTipo(g) {
    if (g.tipo !== "persona") return M().TIPOS[g.tipo].etiqueta;
    const rol = M().ROLES[rolDe(g)];
    return g.padre ? `${rol} · parte del nombre` : rol;
  }

  // Las partes de un nombre van justo debajo de la persona a la que pertenecen
  function ordenados(grupos) {
    const porClave = new Map(grupos.map(g => [g.clave, g]));
    const raizIni = g => { let x = g; for (let n = 0; x.padre && porClave.has(x.padre) && n < 10; n++) x = porClave.get(x.padre); return x.apariciones[0].ini; };
    return grupos.slice().sort((a, b) => raizIni(a) - raizIni(b) || (a.padre ? 1 : 0) - (b.padre ? 1 : 0) || a.apariciones[0].ini - b.apariciones[0].ini);
  }

  // ---------- Filas y secciones ----------
  function fila(g) {
    const marca = estado.marcas.get(g.clave) || "";
    const label = crear("label", "anon-fila");
    const c = casilla(!!estado.marcados.get(g.clave), `${g.valor} (${etiquetaTipo(g)}) → ${marca}`);
    c.dataset.clave = g.clave;
    c.addEventListener("change", () => { estado.marcados.set(g.clave, c.checked); refrescar(); });
    const texto = crear("span", "anon-texto");
    const linea = crear("span", "anon-linea");
    linea.append(crear("span", "anon-valor", g.valor), crear("span", "anon-tipo", etiquetaTipo(g)));
    const contexto = crear("span", "anon-contexto");
    contexto.append(g.contexto.antes, crear("mark", "", g.contexto.valor), g.contexto.despues);
    texto.append(linea, contexto);
    label.append(c, texto, crear("span", "anon-marca", marca), crear("span", "anon-veces", g.apariciones.length > 1 ? "×" + g.apariciones.length : ""));
    const li = crear("li");
    li.append(label);
    return li;
  }

  function marcarTodos(grupos, valor) {
    for (const g of grupos) estado.marcados.set(g.clave, valor);
    for (const c of $("anon-lista").querySelectorAll("input[data-clave]")) c.checked = !!estado.marcados.get(c.dataset.clave);
    refrescar();
  }

  function seccion(categoria, titulo, grupos) {
    const sec = crear("section", "anon-grupo");
    const cab = crear("div", "anon-grupo-cab");
    const lab = crear("label", "anon-todos");
    const todos = casilla(false, "Marcar o desmarcar todo: " + titulo);
    todos.addEventListener("change", () => marcarTodos(grupos, todos.checked));
    lab.append(todos, crear("span", "anon-grupo-titulo", titulo));
    cab.append(lab, crear("span", "anon-cuenta", String(grupos.filter(g => !g.padre).length)));
    const info = { todos, grupos, sub: null, profesionales: grupos.filter(esProfesional) };
    if (categoria === "personas" && info.profesionales.length) {
      const sub = crear("label", "anon-sub");
      info.sub = casilla(false, "Marcar o desmarcar los profesionales");
      info.sub.addEventListener("change", () => marcarTodos(info.profesionales, info.sub.checked));
      sub.append(info.sub, " Profesionales (Dr., Fdo.…)");
      cab.append(sub);
    }
    const ul = crear("ul", "anon-filas");
    ul.append(...grupos.map(fila));
    sec.append(cab, ul);
    estado.secciones.push(info);
    return sec;
  }

  function pintarLista() {
    const lista = $("anon-lista");
    const desplazamiento = lista.scrollTop;
    const porCategoria = new Map(M().CATEGORIAS.map(([k]) => [k, []]));
    for (const g of ordenados(estado.grupos)) porCategoria.get(M().TIPOS[g.tipo].categoria).push(g);
    estado.secciones = [];
    const hijos = M().CATEGORIAS.filter(([k]) => porCategoria.get(k).length).map(([k, t]) => seccion(k, t, porCategoria.get(k)));
    if (!hijos.length) hijos.push(crear("p", "anon-vacio", "No se ha encontrado ningún dato personal. Si ves alguno, escríbelo en «Añadir algo más que ocultar»: se buscará en todo el documento."));
    lista.replaceChildren(...hijos);
    lista.scrollTop = desplazamiento;
    refrescar();
  }

  // Casillas de grupo, filas apagadas, resumen y texto del botón
  function refrescar() {
    const marcado = g => !!estado.marcados.get(g.clave);
    const ajustar = (c, grupos) => {
      if (!c) return;
      const n = grupos.filter(marcado).length;
      c.checked = n > 0 && n === grupos.length;
      c.indeterminate = n > 0 && n < grupos.length;
    };
    for (const s of estado.secciones) { ajustar(s.todos, s.grupos); ajustar(s.sub, s.profesionales); }
    for (const c of $("anon-lista").querySelectorAll("input[data-clave]")) c.closest(".anon-fila").classList.toggle("apagada", !c.checked);
    const elegidos = estado.grupos.filter(marcado);
    const veces = elegidos.reduce((s, g) => s + g.apariciones.length, 0);
    $("anon-resumen").textContent = estado.grupos.length
      ? `${elegidos.length} de ${estado.grupos.length} datos marcados · ${veces} ${veces === 1 ? "sustitución" : "sustituciones"}`
      : "";
    $("anon-aplicar").textContent = elegidos.length ? `Anonimizar ${elegidos.length}` : "Anonimizar";
  }

  // ---------- Añadir y aplicar ----------
  const error = texto => { $("anon-error").textContent = texto || ""; };

  function alAnadir(e) {
    e.preventDefault();
    if (!estado) return;
    const entrada = $("anon-termino");
    const texto = entrada.value.replace(/\s+/g, " ").trim();
    if (texto.length < 2) return error("Escribe al menos dos letras o números.");
    const antes = new Set(estado.grupos.map(g => g.clave));
    const r = estado.alAnadir(texto, $("anon-rol").value);
    const nuevos = r.grupos.filter(g => !antes.has(g.clave));
    if (!nuevos.length) return error("No aparece en el documento, o ya está en la lista.");
    Object.assign(estado, { grupos: r.grupos, marcas: r.marcas });
    for (const g of nuevos) estado.marcados.set(g.clave, true);
    entrada.value = "";
    error("");
    pintarLista();
    const primera = $("anon-lista").querySelector(`input[data-clave="${CSS.escape(nuevos[0].clave)}"]`);
    if (primera) { primera.scrollIntoView({ block: "nearest" }); primera.focus(); }
  }

  function alAplicar() {
    if (!estado) return;
    const seleccion = new Set(estado.grupos.filter(g => estado.marcados.get(g.clave)).map(g => g.clave));
    if (!seleccion.size) return error("Marca al menos un dato, o pulsa «Cancelar».");
    const aplicar = estado.alAplicar;
    cerrar();
    aplicar(seleccion);
  }

  function cerrar() {
    const dlg = $("dlg-anon");
    if (dlg.open) dlg.close();
    estado = null;
  }

  // opciones: { nombreDoc, grupos, marcas, marcados, alAnadir(texto, rol) → { grupos, marcas }, alAplicar(seleccion) }
  function abrir(opciones) {
    estado = Object.assign({ secciones: [] }, opciones, { marcados: new Map(opciones.marcados) });
    $("anon-doc").textContent = opciones.nombreDoc;
    $("anon-termino").value = "";
    error("");
    $("dlg-anon").showModal();
    $("anon-lista").scrollTop = 0;
    pintarLista();
    const primera = $("anon-lista").querySelector("input");
    (primera || $("anon-termino")).focus();
  }

  function iniciar() {
    $("anon-anadir").addEventListener("submit", alAnadir);
    $("anon-aplicar").addEventListener("click", alAplicar);
    $("anon-cancelar").addEventListener("click", cerrar);
    $("anon-cerrar").addEventListener("click", cerrar);
    $("anon-termino").addEventListener("input", () => error(""));
    $("dlg-anon").addEventListener("close", () => { estado = null; });
  }

  F2M.anonRevision = { iniciar, abrir, cerrar };
})(typeof globalThis !== "undefined" ? globalThis : this);
