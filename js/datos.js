// ============================================================
//  datos.js — File2MD · capa de datos (preferencias del usuario)
//
//  Por diseño, File2MD NO guarda documentos ni su contenido: viven solo
//  en la memoria de la pestaña y desaparecen al cerrarla (protección de
//  datos). Aquí solo se recuerdan las opciones y el tema, en localStorage.
//  Si mañana cambiara el almacenamiento, solo habría que tocar este archivo.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  const CLAVE_OPCIONES = "file2md-opciones";
  const CLAVE_TEMA = "file2md-tema";
  const CLAVE_PORTADA = "file2md-portada-vista";

  const OPCIONES_POR_DEFECTO = Object.freeze({
    cabecera: true,
    quitarMargenes: true,
    marcarPaginas: false,
    ocr: true,
    idiomaOcr: "spa",
    notasOrador: true,
    imagenes: "marcar",
    quitarUrls: false
  });

  function leer(clave) {
    try { return localStorage.getItem(clave); } catch (e) { return null; }
  }

  function escribir(clave, valor) {
    try { localStorage.setItem(clave, valor); return true; } catch (e) { return false; }
  }

  // Solo se aceptan claves conocidas y del mismo tipo que el valor por defecto
  function validarOpciones(bruto) {
    const salida = Object.assign({}, OPCIONES_POR_DEFECTO);
    if (!bruto || typeof bruto !== "object") return salida;
    for (const clave of Object.keys(OPCIONES_POR_DEFECTO)) {
      if (typeof bruto[clave] === typeof OPCIONES_POR_DEFECTO[clave]) salida[clave] = bruto[clave];
    }
    return salida;
  }

  function leerOpciones() {
    try { return validarOpciones(JSON.parse(leer(CLAVE_OPCIONES) || "null")); } catch (e) { return validarOpciones(null); }
  }

  function guardarOpciones(opciones) {
    return escribir(CLAVE_OPCIONES, JSON.stringify(validarOpciones(opciones)));
  }

  const leerTema = () => leer(CLAVE_TEMA);
  const guardarTema = tema => (tema === "claro" || tema === "oscuro") && escribir(CLAVE_TEMA, tema);

  // Portada de bienvenida: "1" cuando ya se ha visto
  const leerPortadaVista = () => leer(CLAVE_PORTADA);
  const guardarPortadaVista = () => escribir(CLAVE_PORTADA, "1");

  F2M.datos = { OPCIONES_POR_DEFECTO, leerOpciones, guardarOpciones, validarOpciones, leerTema, guardarTema, leerPortadaVista, guardarPortadaVista };
  if (typeof module === "object" && module.exports) module.exports = F2M.datos;
})(typeof globalThis !== "undefined" ? globalThis : this);
