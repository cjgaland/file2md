// ============================================================
//  panel-claude.js — File2MD · novedades v1.1 del panel «Para Claude»
//  - Barras de ahorro de tokens frente al original (PDF o foto).
//  - Semáforo de fiabilidad con motivos y consejo (calidad.js).
//  - Herramientas: instrucción para que Claude transcriba y dividir.
//  - Datos del documento (título, servicio, versión, vigencia).
//  Todo el texto se inserta con textContent.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  const $ = id => document.getElementById(id);
  const numero = n => Number(n || 0).toLocaleString("es-ES");

  function crear(etiqueta, clase, texto) {
    const el = document.createElement(etiqueta);
    if (clase) el.className = clase;
    if (texto !== undefined) el.textContent = texto;
    return el;
  }

  const listo = item => !!item && item.estado === "hecho";

  // ---------- Barras de ahorro ----------
  function fila(etiqueta, barras) {
    const pista = crear("div", "ahorro-pista");
    for (const [clase, fraccion] of barras) {
      const b = crear("div", "ahorro-barra " + clase);
      b.style.width = Math.max(1.5, Math.min(100, fraccion * 100)) + "%";
      pista.append(b);
    }
    const f = crear("div", "ahorro-fila");
    f.append(crear("span", "", etiqueta), pista);
    return f;
  }

  function ahorro(item, tokens) {
    const caja = $("ahorro");
    const original = listo(item) ? F2M.calidad.tokensDelOriginal(item.resultado) : null;
    caja.hidden = !original;
    if (!original) return caja.replaceChildren();
    const maximo = Math.max(original.hasta, tokens, 1);
    const medio = (original.desde + original.hasta) / 2;
    const pct = Math.round((1 - tokens / medio) * 100);
    const rango = original.desde === original.hasta ? numero(original.desde) : `${numero(original.desde)}–${numero(original.hasta)}`;
    const resumen = crear("p", "ahorro-resumen");
    if (pct > 5) resumen.append("Ahorras ", crear("strong", "", `≈ ${pct} %`), ` (original: ≈ ${rango} tokens)`);
    else resumen.append(`Similar al original (≈ ${rango} tokens)`);
    caja.replaceChildren(
      fila(original.etiqueta, [["original", original.hasta / maximo], ["original-min", original.desde / maximo]]),
      fila("Markdown", [["md", tokens / maximo]]),
      resumen
    );
    caja.setAttribute("aria-label", `${original.etiqueta}: ${rango} tokens; Markdown: ${numero(tokens)} tokens`);
  }

  // ---------- Semáforo ----------
  function semaforo(item) {
    const caja = $("semaforo");
    const ev = listo(item) ? F2M.calidad.evaluar(item.resultado, item.markdown) : null;
    caja.hidden = !ev;
    if (!ev) return caja.replaceChildren();
    caja.className = "semaforo " + ev.nivel;
    const motivos = crear("ul", "semaforo-motivos");
    for (const m of ev.motivos) motivos.append(crear("li", "", m));
    const hijos = [crear("span", "semaforo-luz"), crear("p", "semaforo-titulo", ev.titulo)];
    if (ev.motivos.length) hijos.push(motivos);
    hijos.push(crear("p", "semaforo-consejo", ev.consejo));
    caja.replaceChildren(...hijos);
    caja.setAttribute("role", "status");
  }

  // ---------- Herramientas ----------
  function herramientas(item) {
    $("herramientas").hidden = !listo(item);
    if (!listo(item)) return;
    const partes = F2M.acciones.dividir(item.markdown, item.nombre).length;
    $("btn-dividir").hidden = partes < 2;
    $("dividir-ayuda").hidden = partes < 2;
    $("dividir-ayuda").textContent = `Crea ${partes} archivos .md, uno por apartado y cada uno con su cabecera: Claude encuentra mejor la información en archivos temáticos.`;
  }

  // ---------- Datos del documento ----------
  let rellenadoPara = null;
  const CAMPOS = { titulo: "dato-titulo", servicio: "dato-servicio", version_documento: "dato-version", vigencia: "dato-vigencia" };

  // Rellena los campos solo al cambiar de documento (para no pisar lo que se está escribiendo)
  function datosDoc(item) {
    $("datos-doc").hidden = !listo(item);
    if (!listo(item) || rellenadoPara === item.id) return;
    rellenadoPara = item.id;
    const { meta } = F2M.vistaPrevia.separarCabecera(item.markdown);
    const cabecera = new Map(meta);
    for (const [clave, id] of Object.entries(CAMPOS)) $(id).value = cabecera.get(clave) || "";
  }

  function leerCampos() {
    const salida = {};
    for (const [clave, id] of Object.entries(CAMPOS)) salida[clave] = $(id).value;
    return salida;
  }

  const olvidarRelleno = () => { rellenadoPara = null; };

  function pintar(item, tokens) {
    ahorro(item, tokens);
    semaforo(item);
    herramientas(item);
    datosDoc(item);
  }

  F2M.panelClaude = { pintar, ahorro, semaforo, herramientas, datosDoc, leerCampos, olvidarRelleno, CAMPOS };
})(typeof globalThis !== "undefined" ? globalThis : this);
