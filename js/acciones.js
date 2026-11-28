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

  function descargar(nombre, contenido, tipo) {
    const blob = contenido instanceof Blob ? contenido : new Blob([contenido], { type: tipo || "text/markdown;charset=utf-8" });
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

  F2M.acciones = { nombreMd, copiar, descargar, puedeCompartir, compartir, unir, zip };
})(typeof globalThis !== "undefined" ? globalThis : this);
