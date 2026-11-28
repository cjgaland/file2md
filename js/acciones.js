// ============================================================
//  acciones.js — File2MD · copiar, descargar, compartir, ZIP y unir
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  const U = () => F2M.utilidades;

  function nombreMd(nombreOriginal) {
    return U().nombreSeguro(U().nombreBase(nombreOriginal)) + ".md";
  }

  async function copiar(texto) {
    try {
      await navigator.clipboard.writeText(texto);
      return true;
    } catch (e) {
      // Navegadores antiguos o sin permiso: método clásico
      const area = document.createElement("textarea");
      area.value = texto;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch (e2) { ok = false; }
      area.remove();
      return ok;
    }
  }

  // iPhone/iPad con la app instalada en la pantalla de inicio: allí una descarga abre el archivo
  // en la propia ventana, sin botón para volver. Se usa el menú «Compartir» (Guardar en Archivos).
  function esAppInstaladaIOS() {
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const instalada = navigator.standalone === true || (!!window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
    return ios && instalada;
  }

  function compartirComoArchivo(nombre, blob) {
    const tipo = /^text\//.test(blob.type) ? "text/plain" : blob.type || "application/octet-stream";
    const archivo = new File([blob], nombre, { type: tipo });
    if (!(navigator.canShare && navigator.canShare({ files: [archivo] }))) return false;
    navigator.share({ files: [archivo], title: nombre }).catch(() => {});
    return true;
  }

  function descargar(nombre, contenido, tipo) {
    const blob = contenido instanceof Blob ? contenido : new Blob([contenido], { type: tipo || "text/markdown;charset=utf-8" });
    if (esAppInstaladaIOS() && compartirComoArchivo(nombre, blob)) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nombre;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  // Compartir el .md (móvil: enviarlo a la app de Claude, al correo, a Archivos…)
  function archivoParaCompartir(nombre, texto) {
    return new File([texto], nombre, { type: "text/plain" });
  }

  function puedeCompartir() {
    try {
      return !!(navigator.canShare && navigator.canShare({ files: [archivoParaCompartir("prueba.md", "x")] }));
    } catch (e) {
      return false;
    }
  }

  async function compartir(nombre, texto) {
    try {
      await navigator.share({ files: [archivoParaCompartir(nombre, texto)], title: nombre });
      return "ok";
    } catch (e) {
      return e && e.name === "AbortError" ? "cancelado" : "error";
    }
  }

  const escaparRegExp = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  // Baja un nivel los títulos (# → ##), sin tocar lo que hay dentro de bloques de código
  function bajarTitulos(md) {
    let enCodigo = false;
    return md.split("\n").map(l => {
      if (/^\s*(```|~~~)/.test(l)) enCodigo = !enCodigo;
      return !enCodigo && /^#{1,5}\s/.test(l) ? "#" + l : l;
    }).join("\n");
  }

  // Varios documentos → un único .md: cada uno bajo su propio título de nivel 1
  function unir(documentos) {
    const VP = F2M.vistaPrevia;
    const partes = documentos.map(d => {
      const { meta, cuerpo } = VP.separarCabecera(d.markdown);
      const dato = clave => (meta.find(([k]) => k === clave) || [])[1];
      const titulo = dato("titulo") || U().tituloDesdeNombre(d.nombre);
      // Quita el título de nivel 1 si repite el del documento y, si quedan otros de nivel 1,
      // baja un nivel todos los títulos para que cuelguen del título del documento
      const sinTitulo = cuerpo.trim().replace(new RegExp("^#\\s+" + escaparRegExp(titulo) + "\\s*(\\n+|$)"), "");
      const texto = /^#\s/m.test(sinTitulo) ? bajarTitulos(sinTitulo) : sinTitulo;
      const origen = [d.nombre, dato("formato"), dato("paginas") && dato("paginas") + " págs."].filter(Boolean).join(" · ");
      return `# ${titulo}\n\n*Origen: ${origen}*\n\n${texto}`;
    });
    const hoy = new Date().toISOString().slice(0, 10);
    return U().cabeceraYAML({ titulo: "Recopilación de documentos", documentos: documentos.length, convertido: hoy }) + partes.join("\n\n---\n\n") + "\n";
  }

  function zip(documentos) {
    return U().crearZip(documentos.map(d => ({ nombre: nombreMd(d.nombre), texto: d.markdown })));
  }

  // ---------- Cabecera con metadatos editables ----------
  const ORDEN_CABECERA = ["titulo", "origen", "formato", "paginas", "diapositivas", "hojas", "servicio", "version_documento", "vigencia", "parte", "convertido"];

  function ordenarCampos(mapa) {
    const salida = {};
    for (const k of ORDEN_CABECERA) if (mapa.has(k)) salida[k] = mapa.get(k);
    for (const [k, v] of mapa) if (!(k in salida)) salida[k] = v;
    return salida;
  }

  // Sustituye o crea la cabecera YAML respetando el cuerpo (aunque se haya editado a mano).
  // extra: { titulo, servicio, version_documento, vigencia } · un valor vacío borra el campo
  function conCabecera(md, extra) {
    const { meta, cuerpo } = F2M.vistaPrevia.separarCabecera(md);
    const mapa = new Map(meta);
    for (const [k, v] of Object.entries(extra || {})) {
      if (v === undefined || v === null) continue;
      const limpio = String(v).replace(/\s+/g, " ").trim().slice(0, 200);
      if (limpio) mapa.set(k, limpio); else mapa.delete(k);
    }
    return U().cabeceraYAML(ordenarCampos(mapa)) + cuerpo.replace(/^\n+/, "");
  }

  // ---------- Dividir un documento largo por capítulos ----------
  function lineasDeTitulo(lineas) {
    const salida = [];
    let enCodigo = false;
    lineas.forEach((l, i) => {
      if (/^\s*(```|~~~)/.test(l)) enCodigo = !enCodigo;
      const m = !enCodigo && /^(#{1,6})\s+(.+?)\s*$/.exec(l);
      if (m) salida.push({ i, nivel: m[1].length, texto: m[2].replace(/\*\*/g, "") });
    });
    return salida;
  }

  function sinAcentos(s) {
    return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  function trozoNombre(texto) {
    return sinAcentos(texto).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "parte";
  }

  // Nivel por el que dividir: el menor que tenga al menos dos títulos (sin contar el del documento)
  function nivelParaDividir(titulos, tituloDoc) {
    for (const n of [1, 2, 3]) {
      const deNivel = titulos.filter(t => t.nivel === n && !(n === 1 && t.texto === tituloDoc));
      if (deNivel.length >= 2) return n;
    }
    return 0;
  }

  // md → [{ nombre, texto }] (vacío si no hay capítulos suficientes)
  function dividir(md, nombre) {
    const { meta, cuerpo } = F2M.vistaPrevia.separarCabecera(md);
    const datos = new Map(meta);
    const tituloDoc = datos.get("titulo") || U().tituloDesdeNombre(nombre);
    const lineas = cuerpo.split("\n");
    const titulos = lineasDeTitulo(lineas);
    const nivel = nivelParaDividir(titulos, tituloDoc);
    if (!nivel) return [];
    const cortes = titulos.filter(t => t.nivel === nivel && !(nivel === 1 && t.texto === tituloDoc));
    const trozos = [];
    const preambulo = lineas.slice(0, cortes[0].i).filter(l => l.replace(/^#\s+/, "").trim() !== tituloDoc).join("\n").trim();
    // Una introducción corta se une al primer capítulo; si es larga, va en su propio archivo
    const propia = preambulo.length > 300;
    if (propia) trozos.push({ titulo: "Introducción", texto: preambulo });
    cortes.forEach((c, k) => {
      const fin = k + 1 < cortes.length ? cortes[k + 1].i : lineas.length;
      const texto = lineas.slice(c.i, fin).join("\n").trim();
      trozos.push({ titulo: c.texto, texto: k === 0 && !propia && preambulo ? preambulo + "\n\n" + texto : texto });
    });
    const base = U().nombreSeguro(U().nombreBase(nombre));
    return trozos.map((t, k) => {
      const parte = `${k + 1} de ${trozos.length}`;
      const cab = new Map(datos);
      cab.set("titulo", `${tituloDoc} — ${t.titulo}`);
      cab.set("parte", parte);
      const intro = nivel === 1 ? `*Parte ${parte} de «${tituloDoc}»*` : `# ${tituloDoc}\n\n*Parte ${parte}*`;
      return {
        nombre: `${base}_${String(k + 1).padStart(2, "0")}_${trozoNombre(t.titulo)}.md`,
        texto: U().cabeceraYAML(ordenarCampos(cab)) + intro + "\n\n" + t.texto + "\n"
      };
    });
  }

  F2M.acciones = { nombreMd, copiar, descargar, esAppInstaladaIOS, compartirComoArchivo, puedeCompartir, compartir, unir, zip, conCabecera, dividir };
})(typeof globalThis !== "undefined" ? globalThis : this);
