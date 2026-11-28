// ============================================================
//  doc.js — File2MD · Word 97-2003 (.doc binario, contenedor OLE/CFB)
//  Lectura mínima y a mano: solo el texto del cuerpo principal.
// ============================================================
(function (raiz) {
  "use strict";
  const F2M = (raiz.F2M = raiz.F2M || {});
  F2M.conversores = F2M.conversores || {};
  const U = () => F2M.utilidades;

  const FIN_CADENA = 0xfffffffe;
  const MAX_SECTORES = 1 << 22; // freno contra cadenas circulares en archivos dañados
  const AVISO_BASICO = "Conversión básica de Word 97-2003: se pierden negritas y estilos. Para un resultado mejor, ábrelo en Word o Pages y guárdalo como .docx";
  const ERR_DANADO = "Este archivo .doc está dañado o no se puede leer. Prueba a abrirlo en Word o Pages y guardarlo como .docx";

  // ---------- Lector OLE / Compound File ----------
  function leerCFB(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const firma = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
    if (bytes.length < 512 || firma.some((v, i) => bytes[i] !== v)) throw new Error(ERR_DANADO);
    const tam = 1 << dv.getUint16(0x1e, true);
    const tamMini = 1 << dv.getUint16(0x20, true);
    const corte = dv.getUint32(0x38, true);
    const sector = id => {
      const ini = (id + 1) * tam;
      if (ini + tam > bytes.length + tam) throw new Error(ERR_DANADO);
      return bytes.subarray(ini, Math.min(ini + tam, bytes.length));
    };
    const fat = leerFat(dv, sector, tam);
    const cadena = (inicio, tabla) => {
      const ids = [];
      for (let id = inicio; id < FIN_CADENA && id < tabla.length && ids.length < MAX_SECTORES; id = tabla[id]) ids.push(id);
      return ids;
    };
    const unir = partes => {
      const out = new Uint8Array(partes.reduce((s, p) => s + p.length, 0));
      let o = 0;
      for (const p of partes) { out.set(p, o); o += p.length; }
      return out;
    };
    const flujoFat = inicio => unir(cadena(inicio, fat).map(sector));
    const dir = leerDirectorio(flujoFat(dv.getUint32(0x30, true)));
    const raizE = dir.find(e => e.tipo === 5);
    const miniFlujo = raizE ? flujoFat(raizE.inicio) : new Uint8Array(0);
    const nMini = dv.getUint32(0x40, true) ? dv.getUint32(0x3c, true) : FIN_CADENA;
    const bMini = flujoFat(nMini);
    const miniFat = new Uint32Array(bMini.length >> 2);
    const dvMini = new DataView(bMini.buffer, bMini.byteOffset, bMini.byteLength);
    for (let i = 0; i < miniFat.length; i++) miniFat[i] = dvMini.getUint32(i * 4, true);

    function leerFlujo(entrada) {
      if (entrada.tamano >= corte) return flujoFat(entrada.inicio).subarray(0, entrada.tamano);
      const trozos = cadena(entrada.inicio, miniFat).map(id => miniFlujo.subarray(id * tamMini, (id + 1) * tamMini));
      return unir(trozos).subarray(0, entrada.tamano);
    }
    return {
      nombres: () => dir.filter(e => e.tipo === 2).map(e => e.nombre),
      flujo: nombre => {
        const e = dir.find(x => x.tipo === 2 && x.nombre === nombre);
        return e ? leerFlujo(e) : null;
      }
    };
  }

  // Tabla FAT: 109 sectores en la cabecera + cadena DIFAT
  function leerFat(dv, sector, tam) {
    const ids = [];
    for (let i = 0; i < 109; i++) {
      const v = dv.getUint32(0x4c + i * 4, true);
      if (v < FIN_CADENA) ids.push(v);
    }
    let dif = dv.getUint32(0x44, true);
    for (let n = dv.getUint32(0x48, true); n > 0 && dif < FIN_CADENA; n--) {
      const b = sector(dif);
      const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
      const por = tam / 4 - 1;
      for (let i = 0; i < por; i++) {
        const v = d.getUint32(i * 4, true);
        if (v < FIN_CADENA) ids.push(v);
      }
      dif = d.getUint32(por * 4, true);
    }
    const fat = [];
    for (const id of ids) {
      const b = sector(id);
      const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
      for (let i = 0; i + 4 <= b.length; i += 4) fat.push(d.getUint32(i, true));
    }
    return Uint32Array.from(fat);
  }

  function leerDirectorio(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const out = [];
    for (let p = 0; p + 128 <= bytes.length; p += 128) {
      const lon = Math.max(0, Math.min(dv.getUint16(p + 0x40, true), 64) - 2);
      out.push({
        nombre: new TextDecoder("utf-16le").decode(bytes.subarray(p, p + lon)),
        tipo: bytes[p + 0x42],
        inicio: dv.getUint32(p + 0x74, true),
        tamano: dv.getUint32(p + 0x78, true)
      });
    }
    return out;
  }

  // ---------- FIB y tabla de piezas (Clx) ----------
  function leerPiezas(palabra, tabla) {
    const dv = new DataView(palabra.buffer, palabra.byteOffset, palabra.byteLength);
    const csw = dv.getUint16(0x20, true);
    const posLw = 0x22 + csw * 2;
    const cslw = dv.getUint16(posLw, true);
    const ccpText = dv.getUint32(posLw + 2 + 3 * 4, true);
    const posBlob = posLw + 2 + cslw * 4 + 2;
    const fcClx = dv.getUint32(posBlob + 33 * 8, true);
    const lcbClx = dv.getUint32(posBlob + 33 * 8 + 4, true);
    const t = new DataView(tabla.buffer, tabla.byteOffset, tabla.byteLength);
    let p = fcClx;
    const fin = fcClx + lcbClx;
    while (p < fin && tabla[p] === 1) p += 3 + t.getUint16(p + 1, true);
    if (tabla[p] !== 2) throw new Error(ERR_DANADO);
    const n = Math.floor((t.getUint32(p + 1, true) - 4) / 12);
    const plc = p + 5;
    const piezas = [];
    for (let i = 0; i < n; i++) {
      piezas.push({
        cpIni: t.getUint32(plc + i * 4, true),
        cpFin: t.getUint32(plc + (i + 1) * 4, true),
        fc: t.getUint32(plc + (n + 1) * 4 + i * 8 + 2, true)
      });
    }
    return { piezas, ccpText };
  }

  function extraerTexto(palabra, piezas, ccpText) {
    const partes = [];
    for (const pz of piezas) {
      if (pz.cpIni >= ccpText) break;
      const len = Math.min(pz.cpFin, ccpText) - pz.cpIni;
      const comprimido = (pz.fc & 0x40000000) !== 0;
      const ini = comprimido ? (pz.fc & 0x3fffffff) / 2 : pz.fc;
      const fin = ini + (comprimido ? len : len * 2);
      if (len <= 0 || fin > palabra.length) continue;
      partes.push(new TextDecoder(comprimido ? "windows-1252" : "utf-16le").decode(palabra.subarray(ini, fin)));
    }
    return partes.join("");
  }

  // ---------- Limpieza del texto ----------
  // Quita códigos de campo (\x13 … \x14) y conserva el resultado (\x14 … \x15)
  function resolverCampos(t) {
    let out = "";
    const pila = [];
    for (const c of t) {
      if (c === "\x13") pila.push(false);
      else if (c === "\x14") { if (pila.length) pila[pila.length - 1] = true; }
      else if (c === "\x15") pila.pop();
      else if (pila.every(Boolean)) out += c;
    }
    return out;
  }

  function normalizarCaracteres(t) {
    return t
      .replace(/[\x01\x08]+/g, "[Imagen]")
      .replace(/[\x02\x05]/g, "")
      .replace(/\x1e/g, "-").replace(/\x1f/g, "")
      .replace(/\x0b/g, "\n").replace(/\xa0/g, " ")
      .replace(/\x0c/g, "\r")
      .replace(/\t/g, " ");
  }

  // Devuelve bloques {tipo:"p",texto} o {tipo:"tabla",filas}
  function trocear(t) {
    const bloques = [];
    let buf = "", fila = [], tabla = [], prevCelda = false;
    const cerrarTabla = () => { if (tabla.length) bloques.push({ tipo: "tabla", filas: tabla }); tabla = []; };
    for (const c of t) {
      if (c === "\x07") {
        if (prevCelda && !buf && fila.length) { tabla.push(fila); fila = []; prevCelda = false; continue; }
        fila.push(buf); buf = ""; prevCelda = true;
      } else if (c === "\r") {
        prevCelda = false;
        if (fila.length === 0) { cerrarTabla(); bloques.push({ tipo: "p", texto: buf }); } else buf += " ";
        if (fila.length === 0) buf = "";
      } else {
        buf += c; prevCelda = false;
      }
    }
    if (buf || fila.length) bloques.push({ tipo: "p", texto: buf + fila.join(" ") });
    cerrarTabla();
    return bloques;
  }

  const VINETA = /^[•·\uF0B7\uF0A7•▪●○]\s*/;
  function formatearParrafo(texto) {
    const t = texto.replace(/[ ]{2,}/g, " ").trim();
    if (!t) return null;
    if (VINETA.test(t)) return { lista: true, texto: "- " + t.replace(VINETA, "") };
    if (/^-\s+\S/.test(t) || /^\d{1,3}[.)]\s+\S/.test(t)) return { lista: true, texto: t };
    const palabras = t.split(/\s+/).length;
    if (palabras <= 8 && /[A-ZÁÉÍÓÚÑ]/.test(t) && t === t.toUpperCase() && !/[.:;]$/.test(t) && !t.includes("\n")) {
      return { lista: false, texto: "## " + t };
    }
    return { lista: false, texto: t };
  }

  function bloquesAMarkdown(bloques) {
    const salida = [];
    let enLista = false;
    for (const b of bloques) {
      if (b.tipo === "tabla") { salida.push(U().tablaMd(b.filas)); enLista = false; continue; }
      const p = formatearParrafo(b.texto);
      if (!p) continue;
      if (p.lista && enLista) salida[salida.length - 1] += "\n" + p.texto;
      else salida.push(p.texto);
      enLista = p.lista;
    }
    return salida.join("\n\n");
  }

  // ---------- Detección de formatos equivocados ----------
  function inicioTexto(bytes) {
    return new TextDecoder("latin1").decode(bytes.subarray(0, 512)).trimStart().toLowerCase();
  }

  async function delegarSiNoEsDoc(bytes, ctx) {
    const ini = inicioTexto(bytes);
    const aviso = "El archivo tenía extensión .doc pero en realidad es ";
    const C = F2M.conversores;
    if (ini.startsWith("{\\rtf") && C.rtf) {
      const r = await C.rtf.convertir(bytes, ctx);
      return { ...r, avisos: [aviso + "un RTF; se ha convertido como tal.", ...r.avisos] };
    }
    if (/^(<!doctype html|<html|<head|<body)/.test(ini)) {
      if (!C.html) throw new Error("Este .doc es en realidad una página web (HTML) y no se puede convertir aquí. Cámbiale la extensión a .html e inténtalo de nuevo.");
      const r = await C.html.convertir(bytes, ctx);
      return { ...r, avisos: [aviso + "una página HTML; se ha convertido como tal.", ...r.avisos] };
    }
    if (bytes[0] === 0x50 && bytes[1] === 0x4b && C.docx) {
      const r = await C.docx.convertir(bytes, ctx);
      return { ...r, avisos: [aviso + "un .docx; se ha convertido como tal.", ...r.avisos] };
    }
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
      throw new Error("Este archivo es en realidad un .docx moderno. Cámbiale la extensión a .docx e inténtalo de nuevo.");
    }
    return null;
  }

  async function convertir(bytes, ctx) {
    const delegado = await delegarSiNoEsDoc(bytes, ctx);
    if (delegado) return delegado;
    const cfb = leerCFB(bytes);
    const nombres = cfb.nombres();
    if (nombres.includes("EncryptionInfo") || nombres.includes("EncryptedPackage")) {
      throw new Error("Este documento está protegido con contraseña; quítasela y vuelve a intentarlo.");
    }
    const palabra = cfb.flujo("WordDocument");
    if (!palabra || palabra.length < 0x200) {
      throw new Error("Este archivo no es un documento de Word: parece un Excel o un PowerPoint antiguo con la extensión cambiada.");
    }
    const flags = new DataView(palabra.buffer, palabra.byteOffset, palabra.byteLength).getUint16(0x0a, true);
    if (flags & 0x0100) throw new Error("Este documento de Word está protegido con contraseña; quítasela y vuelve a intentarlo.");
    const tabla = cfb.flujo(flags & 0x0200 ? "1Table" : "0Table");
    if (!tabla) throw new Error(ERR_DANADO);
    const { piezas, ccpText } = leerPiezas(palabra, tabla);
    const texto = normalizarCaracteres(resolverCampos(extraerTexto(palabra, piezas, ccpText)));
    return { markdown: bloquesAMarkdown(trocear(texto)), avisos: [AVISO_BASICO], meta: { tipo: "Word 97-2003 (DOC)" } };
  }

  F2M.conversores.doc = { tipo: "Word 97-2003 (DOC)", extensiones: ["doc"], convertir };
  if (typeof module === "object" && module.exports) module.exports = F2M.conversores.doc;
})(typeof globalThis !== "undefined" ? globalThis : this);
