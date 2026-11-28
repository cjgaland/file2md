// ============================================================
//  anonimizar-tablas.js — File2MD · datos en tablas Markdown y en líneas «Etiqueta:»
//
//  - Fila de cabecera con al menos dos etiquetas conocidas («Paciente | DNI |
//    Teléfono»): cada columna etiquetada aporta sus celdas (listados de Excel).
//  - «Etiqueta | valor» en la misma fila (tablas de dos columnas de un informe).
//  - Una línea que es solo «Paciente:» y el valor en la línea siguiente (PDF).
//  Un identificador tiene que llevar algún dígito («Documento: Protocolo…» no
//  es un DNI). Lo llama anonimizar-detector.js, que le pasa sus ayudas.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  const cargar = (clave, ruta) => F2M[clave] || (typeof require === "function" ? require(ruta) : null);
  const RG = cargar("anonReglas", "./anonimizar-reglas.js");
  const NB = cargar("anonNombres", "./anonimizar-nombres.js");
  const { normalizar } = RG;
  const SOLO_NOMBRE = /^[\p{L} ,.'’ª-]+$/u;
  const CON_DIGITOS = new Set(["dni", "nie", "nuhsa", "tsi", "nhc", "nss", "tel", "cp", "fechaNac", "referencia", "cama", "csv"]);

  function celdas(linea, base) {
    const salida = [];
    let ini = linea.indexOf("|") + 1;
    for (let i = ini; i <= linea.length; i++) {
      if (i < linea.length && !(linea[i] === "|" && linea[i - 1] !== "\\")) continue;
      const bruto = linea.slice(ini, i);
      const a = ini + (bruto.length - bruto.trimStart().length);
      const b = Math.max(a, i - (bruto.length - bruto.trimEnd().length));
      salida.push({ ini: base + a, fin: base + b, texto: linea.slice(a, b) });
      ini = i + 1;
    }
    if (salida.length && !salida[salida.length - 1].texto && /\|\s*$/.test(linea)) salida.pop();
    return salida;
  }

  const esFila = linea => /^\s*\|/.test(linea);
  const esSeparador = linea => linea.includes("|") && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(linea);

  // Valor de una celda o de una línea, con la etiqueta que lo precede
  function valorEtiquetado(ctx, ini, fin, info) {
    const { tx } = ctx;
    const { reclamo, anadirNombre, esPlausible } = ctx.ayudas;
    while (ini < fin && /[\s*_]/.test(tx[ini])) ini++;
    while (fin > ini && /[\s*_]/.test(tx[fin - 1])) fin--;
    const texto = tx.slice(ini, fin);
    if (!texto || texto.length > 120 || /^[-–—.]+$/.test(texto) || RG.etiquetaDe(texto)) return;
    if (info.tipo !== "persona") {
      if (CON_DIGITOS.has(info.tipo) ? /\d/.test(texto) : info.tipo !== "email" || texto.includes("@")) ctx.r.anadir(reclamo(info.tipo, ini, fin, tx));
      return;
    }
    const tokens = texto.split(/[\s,]+/).filter(Boolean);
    const soloParada = tokens.every(w => NB.PARADA.has(normalizar(w)) || NB.PARTICULAS.has(w));
    if (SOLO_NOMBRE.test(texto) && /\p{Lu}/u.test(texto) && !soloParada) {
      if (info.generica && !esPlausible(tokens)) return;
      ctx.r.anadir(reclamo("persona", ini, fin, tx, { rol: info.rol }));
    } else anadirNombre(ctx, ini, info.rol, !!info.generica, fin);
  }

  function filaEtiquetaValor(ctx, cs) {
    for (let j = 1; j < cs.length; j++) {
      const info = RG.etiquetaDe(cs[j - 1].texto);
      if (info && info.tipo) valorEtiquetado(ctx, cs[j].ini, cs[j].fin, info);
    }
  }

  // La fila de cabecera define columnas si tiene al menos dos etiquetas conocidas
  function tabla(ctx, lineas, inicios, i) {
    const cab = celdas(lineas[i], inicios[i]);
    const infos = cab.map(c => RG.etiquetaDe(c.texto));
    const columnas = infos.filter(Boolean).length >= 2;
    filaEtiquetaValor(ctx, cab);
    let k = i + 2;
    for (; k < lineas.length && esFila(lineas[k]); k++) {
      const cs = celdas(lineas[k], inicios[k]);
      if (columnas) cs.forEach((c, j) => { if (infos[j] && infos[j].tipo) valorEtiquetado(ctx, c.ini, c.fin, infos[j]); });
      filaEtiquetaValor(ctx, cs);
    }
    return k - 1;
  }

  // «Paciente:» sola en una línea y el valor en la siguiente (frecuente al convertir un PDF)
  function lineaEtiqueta(ctx, lineas, inicios, i) {
    const limpia = lineas[i].replace(/[*_#>\s]+/g, " ").trim();
    if (!/:$/.test(limpia)) return;
    const info = RG.etiquetaDe(limpia);
    if (!info || !info.tipo) return;
    let j = i + 1;
    while (j < lineas.length && !lineas[j].trim()) j++;
    if (j < lineas.length && !esFila(lineas[j])) valorEtiquetado(ctx, inicios[j], inicios[j] + lineas[j].length, info);
  }

  // ctx: { tx, r (tramos reclamados), ayudas: { reclamo, anadirNombre, esPlausible } }
  function recorrer(ctx) {
    const lineas = ctx.tx.split("\n");
    const inicios = [];
    let pos = 0;
    for (const l of lineas) { inicios.push(pos); pos += l.length + 1; }
    for (let i = 0; i < lineas.length; i++) {
      if (esFila(lineas[i]) && esSeparador(lineas[i + 1] || "")) i = tabla(ctx, lineas, inicios, i);
      else if (!esFila(lineas[i])) lineaEtiqueta(ctx, lineas, inicios, i);
    }
  }

  F2M.anonTablas = { recorrer, celdas };
  if (typeof module === "object" && module.exports) module.exports = F2M.anonTablas;
})(typeof globalThis !== "undefined" ? globalThis : this);
