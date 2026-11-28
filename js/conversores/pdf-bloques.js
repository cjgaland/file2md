// ============================================================
//  pdf-bloques.js — File2MD · de líneas ordenadas a Markdown
//
//  Recibe las líneas de pdf-lineas.js y decide qué es cada cosa:
//   - Tablas: varias líneas seguidas con huecos alineados en columnas.
//   - Títulos: letra más grande que el cuerpo (nivel por tamaño) o
//     líneas cortas en negrita / MAYÚSCULAS (nivel inferior).
//   - Listas: viñetas (•, –, símbolos de Word) o «1.», «a)».
//   - Párrafos: une líneas partidas y deshace guiones de fin de línea.
//  Las negritas dentro del texto se conservan (**…**): suelen marcar
//  avisos y dosis importantes.
//  Código puro (sin pdf.js): se prueba en Node con datos sintéticos.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  const U = () => F2M.utilidades;
  const L = () => F2M.pdfLineas;

  const RE_VINETA = /^[•●◦○▪■□➢►▸‣⁃∙·\-–—*\uF0B7\uF0A7\uF076\uF0D8\uF0FC\uF06C\uF0A8\uF0E0\uF0DE](?:\s+|(?=[\p{L}¿¡(]))/u;
  const RE_NUMERO = /^(\d{1,2}|[a-zA-Z]|[ivxIVX]{1,4})[.)]\s+/;
  const RE_GUIAS = /(\s*[.·…_]){4,}\s*\d{0,4}\s*$/;           // índices: «Introducción ........ 3»

  const redondear = s => Math.round(s * 2) / 2;
  const tieneLetras = t => /\p{L}{2}/u.test(t);
  const tieneAlfanum = t => /[\p{L}\p{N}]/u.test(t);

  // ---------- Tamaño del texto normal ----------
  function tamanoCuerpo(lineas) {
    const pesos = new Map();
    for (const l of lineas) pesos.set(redondear(l.s), (pesos.get(redondear(l.s)) || 0) + l.texto.length);
    let cuerpo = 10, max = -1;
    for (const [s, p] of pesos) if (p > max) { cuerpo = s; max = p; }
    return cuerpo;
  }

  // ---------- Tramos de texto con negrita ----------
  function runsDeLinea(linea) {
    const runs = [];
    let prev = null;
    for (const it of linea.items) {
      if (prev && it.t === prev.t && Math.abs(it.x - prev.x) < 1.5) continue;
      const hueco = prev ? it.x - (prev.x + prev.w) : 0;
      const espacio = prev && hueco > 0.18 * Math.min(it.s, prev.s) && !/\s$/.test(prev.t) && !/^\s/.test(it.t) ? " " : "";
      const b = !!it.b && tieneAlfanum(it.t);
      const ult = runs[runs.length - 1];
      if (ult && (ult.b === b || !tieneAlfanum(it.t))) ult.t += espacio + it.t;   // signos sueltos: con el tramo anterior
      else runs.push({ t: espacio + it.t, b });
      prev = it;
    }
    const limpios = runs.map(r => ({ t: r.t.replace(/\s+/g, " "), b: r.b }));
    if (limpios.length) limpios[limpios.length - 1].t = limpios[limpios.length - 1].t.replace(RE_GUIAS, "");
    return limpios;
  }

  // Une dos secuencias de tramos: «trata-» + «miento» → «tratamiento»
  function unirRuns(a, b) {
    if (!a.length) return b.slice();
    if (!b.length) return a.slice();
    const izq = a.map(r => Object.assign({}, r)), der = b.map(r => Object.assign({}, r));
    const ult = izq[izq.length - 1], pri = der[0];
    if (/\p{Ll}-\s*$/u.test(ult.t) && /^\s*\p{Ll}/u.test(pri.t)) {
      ult.t = ult.t.replace(/-\s*$/, "");
      pri.t = pri.t.replace(/^\s+/, "");
    } else if (!/\s$/.test(ult.t)) {
      pri.t = " " + pri.t.replace(/^\s+/, "");
    }
    if (ult.b === pri.b) { ult.t += pri.t; der.shift(); }
    return izq.concat(der);
  }

  function runsATexto(runs) {
    const todo = runs.every(r => r.b || !tieneAlfanum(r.t));
    const md = runs.map(r => {
      if (!r.b || todo || !tieneAlfanum(r.t)) return r.t;
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(r.t);
      return `${m[1]}**${m[2]}**${m[3]}`;
    }).join("");
    const texto = md.replace(/\s+/g, " ").trim();
    return todo && runs.some(r => r.b) && texto ? `**${texto}**` : texto;
  }

  // ---------- Tablas ----------
  function segmentos(linea) {
    const umbral = Math.max(8, linea.s);
    const grupos = [];
    for (const it of linea.items) {
      const g = grupos[grupos.length - 1];
      if (g && it.x - g.x1 <= umbral) { g.items.push(it); g.x1 = Math.max(g.x1, it.x + it.w); }
      else grupos.push({ x0: it.x, x1: it.x + it.w, items: [it] });
    }
    return grupos.map(g => ({ x0: g.x0, x1: g.x1, texto: L().textoDeItems(g.items) })).filter(s => s.texto);
  }

  function calcularAnclas(filas, tol) {
    const xs = filas.flatMap(f => f.segs.map(s => s.x0)).sort((a, b) => a - b);
    const grupos = [];
    for (const x of xs) {
      const g = grupos[grupos.length - 1];
      if (g && x - g.ult <= tol) { g.suma += x; g.n++; g.ult = x; } else grupos.push({ suma: x, n: 1, ult: x });
    }
    const minimo = Math.max(2, Math.ceil(filas.length * 0.4));
    return grupos.filter(g => g.n >= minimo).map(g => g.suma / g.n);
  }

  function columnaDe(x, anclas, tol) {
    let k = 0;
    for (let i = 0; i < anclas.length; i++) if (anclas[i] <= x + tol) k = i;
    return k;
  }

  function esMarcadorLista(texto) {
    const t = texto.trim();
    return RE_VINETA.test(t) || /^(\d{1,2}|[a-z])[.)]$/.test(t) || /^[•●◦○▪■\-–\uF0B7\uF0A7]$/.test(t);
  }

  // Recorre líneas seguidas con dos o más «celdas» separadas por huecos amplios
  // ¿La línea l continúa la anterior dentro de una tabla? (también si la tabla sigue en la página siguiente)
  function contiguaEnTabla(l, prev) {
    if (l.columna !== prev.columna) return false;
    if (l.pagina === prev.pagina + 1) return true;
    return l.pagina === prev.pagina && l.y - prev.y <= 3 * l.s;
  }

  // Recoge líneas con dos o más celdas; las de una sola celda muy pegadas a la anterior
  // son texto partido dentro de una celda (continuación de la fila)
  function recogerFilas(lineas, i, lead) {
    const filas = [];
    for (let j = i; j < lineas.length; j++) {
      const l = lineas[j], prev = lineas[j - 1];
      if (filas.length && !contiguaEnTabla(l, prev)) break;
      const segs = segmentos(l);
      const multi = segs.length >= 2 && !esMarcadorLista(segs[0].texto);
      const pegada = filas.length && l.pagina === prev.pagina && l.y - prev.y <= 1.25 * lead * l.s;
      if (multi) filas.push({ j, segs, s: l.s, y: l.y, pagina: l.pagina });
      else if (pegada && segs.length >= 1) filas.push({ j, segs, s: l.s, y: l.y, pagina: l.pagina, cont: true });
      else break;
    }
    return filas;
  }

  // Dentro de una tabla, las filas se separan más que las líneas de una misma celda
  function separacionDeFilas(filas) {
    const huecos = [];
    for (let k = 1; k < filas.length; k++) if (filas[k].pagina === filas[k - 1].pagina) huecos.push(filas[k].y - filas[k - 1].y);
    const minimo = huecos.length ? Math.min(...huecos) : 0;
    const hayFilas = huecos.some(h => h >= 1.35 * minimo);
    return { minimo, hayFilas };
  }

  function filasDeTabla(filas, anclas, tol) {
    const salida = [];
    const sep = separacionDeFilas(filas);
    let choques = 0;
    filas.forEach((f, n) => {
      const celdas = anclas.map(() => "");
      for (const s of f.segs) {
        const k = columnaDe(s.x0, anclas, tol);
        if (celdas[k] && !f.cont) choques++;
        celdas[k] = celdas[k] ? celdas[k] + " " + s.texto : s.texto;
      }
      const prev = filas[n - 1];
      const pegada = sep.hayFilas && prev && prev.pagina === f.pagina && f.y - prev.y <= 1.15 * sep.minimo;
      const continua = salida.length && (f.cont || celdas[0] === "" || pegada);
      if (salida.length > 1 && celdas.join("|") === salida[0].join("|")) return;   // cabecera repetida en cada página
      if (continua) {
        const ult = salida[salida.length - 1];
        salida[salida.length - 1] = ult.map((c, k) => (celdas[k] ? (c ? c + " " + celdas[k] : celdas[k]) : c));
      } else {
        salida.push(celdas);
      }
    });
    return { filas: salida, choques };
  }

  function buscarTabla(lineas, i, lead) {
    const filas = recogerFilas(lineas, i, lead);
    const reales = filas.filter(f => !f.cont);
    if (reales.length < 2) return null;
    const tol = Math.max(4, 1.2 * reales[0].s);
    const anclas = calcularAnclas(reales, tol);
    if (anclas.length < 2 || (reales.length === 2 && anclas.length < 3)) return null;
    const { filas: tabla, choques } = filasDeTabla(filas, anclas, tol);
    if (choques > 0.4 * reales.length || tabla.length < 2) return null;
    return { fin: filas[filas.length - 1].j + 1, filas: tabla };
  }

  function detectarTablas(lineas, lead) {
    const tablas = new Map();
    for (let i = 0; i < lineas.length; i++) {
      const t = buscarTabla(lineas, i, lead || 1.2);
      if (t) { tablas.set(i, t); i = t.fin - 1; }
    }
    return tablas;
  }

  // ---------- Interlineado del documento ----------
  // Distancia entre líneas de un mismo párrafo, en múltiplos del tamaño de letra
  // (1,2 sencillo; 1,5 en muchos documentos administrativos). Se toma la menor
  // distancia frecuente, porque la mayor suele ser la separación entre párrafos.
  function calcularInterlineado(lineas) {
    const cuenta = new Map();
    let total = 0;
    for (let i = 1; i < lineas.length; i++) {
      const a = lineas[i - 1], b = lineas[i];
      if (a.pagina !== b.pagina || a.columna !== b.columna || Math.abs(a.s - b.s) > 0.1 * a.s) continue;
      const r = (b.y - a.y) / b.s;
      if (r < 0.9 || r > 3) continue;
      const k = Math.round(r * 20);
      cuenta.set(k, (cuenta.get(k) || 0) + 1);
      total++;
    }
    if (!total) return 1.2;
    const apoyo = k => (cuenta.get(k - 1) || 0) + (cuenta.get(k) || 0) + (cuenta.get(k + 1) || 0);
    const claves = [...cuenta.keys()].sort((x, y) => x - y);
    const k = claves.find(c => apoyo(c) >= Math.max(2, total * 0.15));
    return (k !== undefined ? k : claves[0]) / 20;
  }

  // ---------- Títulos ----------
  function profundidadNumerada(texto) {
    const m = /^(\d+(?:\.\d+)+)\.?\s/.exec(texto);
    return m ? m[1].split(".").length : 0;
  }

  function esTituloPorTamano(l, cuerpo) {
    return l.s >= cuerpo * 1.12 && tieneLetras(l.texto) && l.texto.length <= 160;
  }

  function esTituloPorEstilo(l, siguiente, cuerpo) {
    const t = l.texto.trim();
    if (t.length < 3 || t.length > 110 || !tieneLetras(t) || l.s < cuerpo * 0.95) return false;
    if (/[.,;]$/.test(t) || RE_VINETA.test(t)) return false;
    const mayusculas = t === t.toUpperCase() && (t.match(/\p{Lu}/gu) || []).length >= 4 && t.length <= 80;
    if (!l.b && !mayusculas) return false;
    // Párrafo entero en negrita: la línea llena la columna y la siguiente sigue en negrita pegada
    const llena = l.x1 - l.x0 > 0.85 * ((l.colX1 - l.colX0) || 1);
    const pegada = siguiente && siguiente.pagina === l.pagina && siguiente.b && siguiente.y - l.y <= 1.5 * l.s;
    return !(llena && pegada);
  }

  function nivelesDeTitulo(lineas, enTabla, cuerpo) {
    const porTamano = lineas.filter((l, i) => !enTabla[i] && esTituloPorTamano(l, cuerpo));
    const tamanos = [...new Set(porTamano.map(l => redondear(l.s)))].sort((a, b) => b - a);
    const base = Math.min(4, Math.max(2, tamanos.length + 1));
    return lineas.map((l, i) => {
      if (enTabla[i]) return 0;
      if (esTituloPorTamano(l, cuerpo)) return Math.min(3, tamanos.indexOf(redondear(l.s)) + 1);
      if (!esTituloPorEstilo(l, lineas[i + 1], cuerpo)) return 0;
      const prof = profundidadNumerada(l.texto);
      return Math.min(6, base + (prof > 1 ? prof - 1 : 0));
    });
  }

  // ---------- Párrafos y listas ----------
  function marcadorDeLista(texto) {
    const t = texto.trim();
    let m = RE_VINETA.exec(t);
    if (m) return { marca: "-", largo: m[0].length };
    m = RE_NUMERO.exec(t);
    if (m) return { marca: m[1] + (/\)/.test(m[0]) ? ")" : "."), largo: m[0].length };
    return null;
  }

  // Quita los primeros «largo» caracteres (la viñeta) de los tramos
  function quitarPrefijo(runs, largo) {
    let resto = largo;
    const out = [];
    for (const r of runs) {
      if (resto <= 0) { out.push(r); continue; }
      const t = r.t.replace(/^\s+/, "");
      if (t.length <= resto) { resto -= t.length; continue; }
      out.push({ t: t.slice(resto), b: r.b });
      resto = 0;
    }
    return out;
  }

  const esIndice = l => RE_GUIAS.test(l.texto);

  // ¿La línea l continúa el bloque? lead = interlineado del documento (múltiplo del tamaño)
  function sigue(bloque, l, lead) {
    const p = bloque.ultima;
    const prevTexto = p.texto.trim();
    if (Math.abs(l.s - p.s) > 0.15 * Math.max(l.s, p.s) || esIndice(p) || esIndice(l)) return false;
    if (l.pagina !== p.pagina || l.columna !== p.columna) {
      return !/[.!?:]$/.test(prevTexto) && /^[\p{Ll}(,;]/u.test(l.texto.trim());
    }
    const salto = l.y - p.y;
    const limite = Math.max(lead * 1.22, lead + 0.25) * Math.max(l.s, p.s);
    if (salto <= 0 || salto > limite) return false;
    if (bloque.tipo === "lista") return l.x0 > bloque.x + 0.4 * l.s;
    const anchoCol = (p.colX1 - p.colX0) || 1;
    const hueco = p.colX1 - p.x1;
    if (hueco > Math.max(0.12 * anchoCol, 3 * p.s) && /[.!?:]$/.test(prevTexto)) return false;
    if (hueco > Math.max(0.25 * anchoCol, 4 * p.s) && /^[\p{Lu}¿¡]/u.test(l.texto.trim())) return false;
    const margen = p.margen !== undefined ? p.margen : p.colX0;
    if (l.x0 - p.x0 > 1.2 * l.s && l.x0 > margen + 1.2 * l.s) return false;   // sangría de primera línea
    return true;
  }

  function anadirTitulo(bloques, l, nivel, prev, lead) {
    const texto = l.texto.trim().replace(/:$/, "").replace(RE_GUIAS, "");
    const ult = bloques[bloques.length - 1];
    if (ult && ult.tipo === "titulo" && ult.nivel === nivel && prev && prev.pagina === l.pagina && l.y - prev.y <= Math.max(1.7, lead * 1.25) * l.s) {
      ult.texto += " " + texto;
    } else {
      bloques.push({ tipo: "titulo", nivel, texto, pagina: l.pagina });
    }
  }

  const sangrada = l => l.x0 >= (l.margen !== undefined ? l.margen : l.colX0 || 0) + 1.5 * l.s;

  function nuevoBloque(l) {
    const marca = marcadorDeLista(l.texto);
    if (marca) return { tipo: "lista", marca: marca.marca, x: l.x0, s: l.s, runs: quitarPrefijo(runsDeLinea(l), marca.largo), pagina: l.pagina, ultima: l };
    return { tipo: "parrafo", runs: runsDeLinea(l), pagina: l.pagina, ultima: l, x: l.x0, s: l.s, sangrado: sangrada(l) };
  }

  // «-», «–», «·» o «*» al principio de línea solo son viñeta si la línea anterior terminó la frase
  function esVinetaDudosa(l, actual) {
    return /^[·\-–—*]/.test(l.texto.trim()) && actual && !/[.:;!?]$/.test(actual.ultima.texto.trim());
  }

  // Viñetas dibujadas como gráfico (sin texto): dos o más párrafos seguidos, todos sangrados igual → lista
  function inferirListas(bloques) {
    const salida = bloques.slice();
    const candidato = b => b && b.tipo === "parrafo" && b.sangrado;
    for (let i = 0; i < salida.length; i++) {
      if (!candidato(salida[i])) continue;
      let j = i + 1;
      while (candidato(salida[j]) && Math.abs(salida[j].x - salida[i].x) <= 2) j++;
      if (j - i >= 2) {
        for (let k = i; k < j; k++) salida[k] = Object.assign({}, salida[k], { tipo: "lista", marca: "-" });
      }
      i = j - 1;
    }
    return salida;
  }

  function construirBloques(lineas) {
    const lead = calcularInterlineado(lineas);
    const tablas = detectarTablas(lineas, lead);
    const enTabla = lineas.map(() => false);
    for (const [i, t] of tablas) for (let k = i; k < t.fin; k++) enTabla[k] = true;
    const cuerpo = tamanoCuerpo(lineas.filter((l, i) => !enTabla[i]));
    const niveles = nivelesDeTitulo(lineas, enTabla, cuerpo);
    const bloques = [];
    let actual = null;
    for (let i = 0; i < lineas.length; i++) {
      const l = lineas[i];
      if (tablas.has(i)) {
        bloques.push({ tipo: "tabla", filas: tablas.get(i).filas, pagina: l.pagina });
        actual = null;
        i = tablas.get(i).fin - 1;
      } else if (niveles[i]) {
        anadirTitulo(bloques, l, niveles[i], lineas[i - 1], lead);
        actual = null;
      } else if (actual && (!marcadorDeLista(l.texto) || esVinetaDudosa(l, actual)) && sigue(actual, l, lead)) {
        actual.runs = unirRuns(actual.runs, runsDeLinea(l));
        actual.ultima = l;
        if (actual.tipo === "parrafo") actual.sangrado = actual.sangrado && sangrada(l);
      } else {
        actual = nuevoBloque(l);
        bloques.push(actual);
      }
    }
    return asignarNivelesDeLista(inferirListas(degradarTitulosLargos(bloques)));
  }

  // Un «título» de más de 180 caracteres es en realidad un párrafo destacado
  function degradarTitulosLargos(bloques) {
    return bloques.map(b => (b.tipo === "titulo" && b.texto.length > 180 ? { tipo: "parrafo", runs: [{ t: b.texto, b: false }], pagina: b.pagina } : b));
  }

  function asignarNivelesDeLista(bloques) {
    const salida = bloques.slice();
    for (let i = 0; i < salida.length; i++) {
      if (salida[i].tipo !== "lista") continue;
      let j = i;
      while (j < salida.length && salida[j].tipo === "lista") j++;
      const minX = Math.min(...salida.slice(i, j).map(b => b.x));
      for (let k = i; k < j; k++) {
        const b = salida[k];
        salida[k] = Object.assign({}, b, { nivel: Math.min(3, Math.round((b.x - minX) / (1.5 * (b.s || 10)))) });
      }
      i = j - 1;
    }
    return salida;
  }

  // ---------- Markdown ----------
  function bloqueAMarkdown(b) {
    if (b.tipo === "titulo") return { md: "#".repeat(b.nivel) + " " + b.texto, lista: false };
    if (b.tipo === "tabla") return { md: U().tablaMd(b.filas), lista: false };
    if (b.tipo === "lista") return { md: "  ".repeat(b.nivel || 0) + b.marca + " " + runsATexto(b.runs), lista: true };
    return { md: runsATexto(b.runs), lista: false };
  }

  // extras: [{ pagina, markdown }] (páginas pasadas por OCR) que se intercalan en su sitio
  function renderizar(bloques, opciones, extras) {
    const o = opciones || {};
    const pendientes = (extras || []).slice().sort((a, b) => a.pagina - b.pagina);
    const partes = [];
    let paginaActual = 0;
    const marcarPagina = p => {
      if (o.marcarPaginas && p > paginaActual) partes.push({ md: `<!-- Página ${p} -->`, lista: false });
      paginaActual = Math.max(paginaActual, p);
    };
    const volcarExtras = hasta => {
      while (pendientes.length && pendientes[0].pagina <= hasta) {
        const e = pendientes.shift();
        marcarPagina(e.pagina);
        if (e.markdown.trim()) partes.push({ md: e.markdown.trim(), lista: false });
      }
    };
    for (const b of bloques) {
      volcarExtras(b.pagina);
      marcarPagina(b.pagina);
      const p = bloqueAMarkdown(b);
      if (p.md.trim()) partes.push(p);
    }
    volcarExtras(Infinity);
    return partes.reduce((acc, p, i) => acc + (i === 0 ? "" : p.lista && partes[i - 1].lista ? "\n" : "\n\n") + p.md, "");
  }

  F2M.pdfBloques = { construirBloques, renderizar, tamanoCuerpo, segmentos, detectarTablas, calcularInterlineado, marcadorDeLista, unirRuns, runsATexto };
  if (typeof module === "object" && module.exports) module.exports = F2M.pdfBloques;
})(typeof globalThis !== "undefined" ? globalThis : this);
