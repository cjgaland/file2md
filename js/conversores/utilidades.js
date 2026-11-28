// ============================================================
//  utilidades.js — File2MD · piezas comunes a todos los conversores
//
//  Todo ocurre en el navegador: ningún archivo sale del dispositivo.
//  Se carga como script clásico (window.F2M.utilidades) y también con
//  require() en Node para los tests (globalThis.F2M.utilidades).
//
//  Contenido:
//   - Decodificación de texto (UTF-8, UTF-16 con BOM, Windows-1252).
//   - Lectura de ZIP (DOCX, ODT, PPTX, XLSX) con DecompressionStream.
//   - Escritura de ZIP sin compresión (descargar varios .md juntos).
//   - Ayudas para XML (por nombre de etiqueta con prefijo: "w:p").
//   - Limpieza final del Markdown y cabecera de metadatos (YAML).
//   - Estimación de tokens.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});

  // ---------- Nombres de archivo ----------
  function extension(nombre) {
    const m = /\.([a-z0-9]+)$/i.exec(String(nombre || ""));
    return m ? m[1].toLowerCase() : "";
  }

  function nombreBase(nombre) {
    const limpio = String(nombre || "documento").replace(/^.*[\\/]/, "");
    return limpio.replace(/\.[a-z0-9]+$/i, "") || "documento";
  }

  // Título legible a partir del nombre del archivo: "protocolo_sepsis-v2" → "protocolo sepsis-v2"
  function tituloDesdeNombre(nombre) {
    return nombreBase(nombre).replace(/[_]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 140) || "Documento";
  }

  // Nombre de archivo seguro para descargar (sin caracteres problemáticos en Windows/macOS)
  function nombreSeguro(nombre) {
    return String(nombre || "documento")
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 150) || "documento";
  }

  // ---------- Texto ----------
  function decodificarTexto(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) {
      return new TextDecoder("utf-8").decode(b.subarray(3));
    }
    if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b.subarray(2));
    if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b.subarray(2));
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(b);
    } catch (e) {
      // No es UTF-8 válido: lo más probable en documentos españoles antiguos es Windows-1252
      try { return new TextDecoder("windows-1252").decode(b); } catch (e2) { return new TextDecoder("utf-8").decode(b); }
    }
  }

  function escaparHTML(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Celda de tabla Markdown: una sola línea y sin romper la tabla con «|»
  function celdaMd(texto) {
    return String(texto == null ? "" : texto)
      .replace(/\r?\n+/g, " ")
      .replace(/\s+/g, " ")
      .replace(/\|/g, "\\|")
      .trim();
  }

  // Filas (array de arrays de texto) → tabla Markdown. La primera fila es la cabecera.
  function tablaMd(filas) {
    const limpias = (filas || []).map(f => (f || []).map(celdaMd));
    const columnas = limpias.reduce((m, f) => Math.max(m, f.length), 0);
    if (!columnas || !limpias.length) return "";
    const rellena = f => {
      const c = f.slice();
      while (c.length < columnas) c.push("");
      return "| " + c.join(" | ") + " |";
    };
    const lineas = [rellena(limpias[0]), "|" + " --- |".repeat(columnas)];
    for (let i = 1; i < limpias.length; i++) lineas.push(rellena(limpias[i]));
    return lineas.join("\n");
  }

  // ---------- ZIP: lectura ----------
  // Límites frente a «bombas ZIP» (archivos diminutos que al descomprimirse ocupan gigas)
  const MAX_ENTRADAS_ZIP = 5000;
  const MAX_BYTES_ENTRADA = 150 * 1024 * 1024;
  const MAX_BYTES_ZIP = 300 * 1024 * 1024;
  const MENSAJE_DEMASIADO_GRANDE = "El documento ocupa demasiado al descomprimirlo (más de 300 MB) o está dañado. Divídelo en partes más pequeñas.";

  async function inflar(datos, limite) {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("Este navegador es demasiado antiguo para abrir archivos de Office. Actualízalo o usa Chrome, Edge o Safari recientes.");
    }
    const lector = new Blob([datos]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
    const trozos = [];
    let total = 0;
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      total += value.length;
      if (limite && total > limite) {
        lector.cancel().catch(() => {});
        throw new Error(MENSAJE_DEMASIADO_GRANDE);
      }
      trozos.push(value);
    }
    const salida = new Uint8Array(total);
    let o = 0;
    for (const t of trozos) { salida.set(t, o); o += t.length; }
    return salida;
  }

  // Devuelve un objeto con .nombres(), .tiene(nombre), .leer(nombre) y .texto(nombre)
  function abrirZip(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let fin = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { fin = i; break; }
    }
    if (fin < 0) throw new Error("El archivo está dañado o no es un documento de Office válido.");
    const entradas = new Map();
    const total = dv.getUint16(fin + 10, true);
    if (total > MAX_ENTRADAS_ZIP) throw new Error(MENSAJE_DEMASIADO_GRANDE);
    let p = dv.getUint32(fin + 16, true);
    const utf8 = new TextDecoder("utf-8");
    let declarado = 0;
    for (let k = 0; k < total && p + 46 <= b.length && dv.getUint32(p, true) === 0x02014b50; k++) {
      const lnom = dv.getUint16(p + 28, true), lext = dv.getUint16(p + 30, true), lcom = dv.getUint16(p + 32, true);
      const nombre = utf8.decode(b.subarray(p + 46, p + 46 + lnom));
      entradas.set(nombre, {
        metodo: dv.getUint16(p + 10, true),
        comprimido: dv.getUint32(p + 20, true),
        local: dv.getUint32(p + 42, true)
      });
      declarado += dv.getUint32(p + 24, true);
      p += 46 + lnom + lext + lcom;
    }
    if (declarado > MAX_BYTES_ZIP) throw new Error(MENSAJE_DEMASIADO_GRANDE);
    let consumido = 0;

    async function leer(nombre) {
      const e = entradas.get(nombre);
      if (!e) return null;
      const lnom = dv.getUint16(e.local + 26, true), lext = dv.getUint16(e.local + 28, true);
      const ini = e.local + 30 + lnom + lext;
      const datos = b.subarray(ini, ini + e.comprimido);
      if (e.metodo === 0) return datos;
      if (e.metodo !== 8) throw new Error("El documento usa un tipo de compresión no compatible.");
      const salida = await inflar(datos, Math.min(MAX_BYTES_ENTRADA, MAX_BYTES_ZIP - consumido));
      consumido += salida.length;
      return salida;
    }

    return {
      nombres: () => Array.from(entradas.keys()),
      tiene: nombre => entradas.has(nombre),
      leer,
      texto: async nombre => {
        const d = await leer(nombre);
        return d ? new TextDecoder("utf-8").decode(d) : null;
      }
    };
  }

  // ---------- ZIP: escritura (sin compresión) ----------
  let tablaCrc = null;
  function crc32(bytes) {
    if (!tablaCrc) {
      tablaCrc = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        tablaCrc[n] = c >>> 0;
      }
    }
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) crc = tablaCrc[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  // Evita nombres repetidos: «acta.md», «acta (2).md»…
  function nombreUnico(nombre, usados) {
    let n = nombre;
    if (usados.has(n.toLowerCase())) {
      const ext = (n.match(/\.[^.]+$/) || [""])[0];
      const base = n.slice(0, n.length - ext.length);
      let k = 2;
      while (usados.has(`${base} (${k})${ext}`.toLowerCase())) k++;
      n = `${base} (${k})${ext}`;
    }
    usados.add(n.toLowerCase());
    return n;
  }

  // ficheros: [{ nombre, texto }] → Uint8Array con un .zip válido
  function crearZip(ficheros, fecha) {
    const cod = new TextEncoder();
    const d = fecha || new Date();
    const horaDos = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
    const fechaDos = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const locales = [], centrales = [];
    const usados = new Set();
    let desplazamiento = 0;
    for (const f of ficheros) {
      const nombre = nombreUnico(nombreSeguro(f.nombre), usados);
      const bNom = cod.encode(nombre), datos = cod.encode(f.texto || ""), crc = crc32(datos);
      const loc = new Uint8Array(30 + bNom.length), lv = new DataView(loc.buffer);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true); lv.setUint16(10, horaDos, true); lv.setUint16(12, fechaDos, true);
      lv.setUint32(14, crc, true); lv.setUint32(18, datos.length, true); lv.setUint32(22, datos.length, true);
      lv.setUint16(26, bNom.length, true); lv.setUint16(28, 0, true); loc.set(bNom, 30);
      const cen = new Uint8Array(46 + bNom.length), cv = new DataView(cen.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true); cv.setUint16(12, horaDos, true);
      cv.setUint16(14, fechaDos, true); cv.setUint32(16, crc, true); cv.setUint32(20, datos.length, true);
      cv.setUint32(24, datos.length, true); cv.setUint16(28, bNom.length, true);
      cv.setUint32(42, desplazamiento, true); cen.set(bNom, 46);
      locales.push(loc, datos); centrales.push(cen);
      desplazamiento += loc.length + datos.length;
    }
    const tamCentral = centrales.reduce((s, c) => s + c.length, 0);
    const finCentral = new Uint8Array(22), fv = new DataView(finCentral.buffer);
    fv.setUint32(0, 0x06054b50, true); fv.setUint16(8, centrales.length, true); fv.setUint16(10, centrales.length, true);
    fv.setUint32(12, tamCentral, true); fv.setUint32(16, desplazamiento, true);
    const partes = [...locales, ...centrales, finCentral];
    const salida = new Uint8Array(partes.reduce((s, p) => s + p.length, 0));
    let o = 0;
    for (const p of partes) { salida.set(p, o); o += p.length; }
    return salida;
  }

  // ---------- XML ----------
  function parsearXML(texto) {
    if (typeof DOMParser === "undefined") throw new Error("DOMParser no disponible en este entorno.");
    const doc = new DOMParser().parseFromString(texto, "application/xml");
    const err = doc.getElementsByTagName("parsererror");
    if (err && err.length) throw new Error("El documento contiene XML dañado y no se puede leer.");
    return doc;
  }

  // Hijos elemento de un nodo (sin texto ni comentarios)
  function hijos(nodo) {
    const out = [];
    for (let n = nodo && nodo.firstChild; n; n = n.nextSibling) if (n.nodeType === 1) out.push(n);
    return out;
  }

  // Todos los descendientes con ese nombre cualificado ("w:p", "a:t", "text:h"…)
  function descendientes(nodo, nombre) {
    return nodo ? Array.from(nodo.getElementsByTagName(nombre)) : [];
  }

  function atributo(nodo, nombre) {
    return nodo && nodo.getAttribute ? nodo.getAttribute(nombre) : null;
  }

  // ---------- Limpieza final del Markdown ----------
  const OPCIONES_LIMPIEZA = {
    imagenes: "marcar",      // "marcar" → [Imagen: texto alternativo] · "quitar" → nada · "conservar"
    quitarUrls: false,       // [texto](url) → texto
    compactar: true          // une líneas en blanco repetidas, quita espacios sobrantes
  };

  const VINETAS = /^(\s*)[•●◦○▪■□➢►▸‣⁃∙·\uF0B7\uF0A7\uF076\uF0D8\uF0FC\uF06C\uF02D]\s+/;

  function compactarLineas(t) {
    const out = [];
    let enCodigo = false;
    for (let l of t.split("\n")) {
      if (/^\s*(```|~~~)/.test(l)) enCodigo = !enCodigo;
      if (!enCodigo) {
        l = l.replace(/[ \t]+$/g, "").replace(VINETAS, "$1- ");
        // Espacios múltiples dentro del texto (respetando sangrías y tablas)
        if (!/^\s*\|/.test(l)) l = l.replace(/(\S) {2,}(?=\S)/g, "$1 ");
      }
      out.push(l);
    }
    return out.join("\n")
      .replace(/^#{1,6}\s*$/gm, "")          // títulos vacíos
      .replace(/\*\*\s*\*\*/g, "")            // negritas vacías
      .replace(/\n{3,}/g, "\n\n")
      .replace(/^\s*\n/, "");
  }

  function limpiarMarkdown(md, opciones) {
    const o = Object.assign({}, OPCIONES_LIMPIEZA, opciones || {});
    let t = String(md || "")
      .replace(/\r\n?/g, "\n")
      .replace(/^\uFEFF/, "")
      .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, "")   // caracteres invisibles y guiones blandos
      .replace(/\u00A0/g, " ")
      .replace(/[\u2028\u2029]/g, "\n");

    // Las imágenes en base64 se eliminan siempre: son miles de tokens inútiles
    t = t.replace(/!\[([^\]]*)\]\(data:[^)]*\)/g, (m, alt) => (alt ? `[Imagen: ${alt}]` : "[Imagen]"));
    if (o.imagenes !== "conservar") {
      t = t.replace(/!\[([^\]]*)\]\((?:[^()]|\([^)]*\))*\)/g, (m, alt) => {
        if (o.imagenes === "quitar") return "";
        const a = String(alt || "").trim();
        return a ? `[Imagen: ${a}]` : "[Imagen]";
      });
    }
    if (o.imagenes === "quitar") t = t.replace(/^\s*\[Imagen(?::[^\]]*)?\]\s*$/gm, "");

    if (o.quitarUrls) t = t.replace(/(^|[^!])\[([^\]]+)\]\((?:[^()]|\([^)]*\))*\)/g, "$1$2");

    if (o.compactar) t = compactarLineas(t);
    return t.trim() + "\n";
  }

  // ---------- Cabecera de metadatos (YAML) ----------
  function valorYAML(v) {
    const s = String(v == null ? "" : v).replace(/\s+/g, " ").trim();
    const seguro = /^[\wáéíóúüñÁÉÍÓÚÜÑ .,()/-]+$/.test(s) && !/^[-?:,[\]{}#&*!|>'"%@`]/.test(s) && !/:\s/.test(s);
    return seguro ? s : JSON.stringify(s);
  }

  function cabeceraYAML(meta) {
    const lineas = [];
    for (const [clave, valor] of Object.entries(meta || {})) {
      if (valor === undefined || valor === null || valor === "") continue;
      lineas.push(`${clave}: ${valorYAML(valor)}`);
    }
    return lineas.length ? `---\n${lineas.join("\n")}\n---\n\n` : "";
  }

  // ---------- Tokens ----------
  // Estimación orientativa para modelos tipo Claude en español: las letras rinden
  // unos 4 caracteres por token; números, signos y símbolos, bastante menos.
  function estimarTokens(texto) {
    const t = String(texto || "");
    if (!t) return 0;
    const espacios = (t.match(/\s/g) || []).length;
    const simbolos = (t.match(/[^\sA-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g) || []).length;
    const letras = t.length - simbolos - espacios;
    return Math.max(1, Math.round((letras + espacios) / 4.2 + simbolos / 1.8));
  }

  function contarPalabras(texto) {
    return (String(texto || "").match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9]+/g) || []).length;
  }

  // Une líneas partidas por ajuste de línea (texto plano, OCR): la línea no acaba en
  // puntuación y la siguiente empieza en minúscula. También deshace «trata-\nmiento».
  function unirLineasPartidas(texto) {
    const out = [];
    for (const actual of String(texto || "").split("\n")) {
      const l = actual.replace(/\s+$/, "");
      const prev = out.length ? out[out.length - 1] : "";
      const esLista = /^\s*([-*+•]|\d{1,3}[.)]|[a-z][.)])\s/.test(l);
      const unir = l.trim() && prev.trim() && !esLista && !/^\s*#/.test(prev) && !/^\s*\|/.test(prev) &&
        !/[.!?…:;]$/.test(prev.trim()) && /^\s*[a-záéíóúüñ(«"]/.test(l);
      if (unir) {
        out[out.length - 1] = /[a-záéíóúüñ]-$/i.test(prev) ? prev.slice(0, -1) + l.trim() : prev + " " + l.trim();
      } else {
        out.push(l);
      }
    }
    return out.join("\n");
  }

  F2M.utilidades = {
    extension, nombreBase, tituloDesdeNombre, nombreSeguro,
    decodificarTexto, escaparHTML, celdaMd, tablaMd,
    inflar, abrirZip, crc32, crearZip,
    parsearXML, hijos, descendientes, atributo,
    OPCIONES_LIMPIEZA, limpiarMarkdown, cabeceraYAML,
    estimarTokens, contarPalabras, unirLineasPartidas
  };

  if (typeof module === "object" && module.exports) module.exports = F2M.utilidades;
})(typeof globalThis !== "undefined" ? globalThis : this);
