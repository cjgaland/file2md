// ============================================================
//  pdf-lineas.js — File2MD · del texto suelto del PDF a líneas en orden
//
//  Un PDF no guarda párrafos: guarda trozos de texto con su posición.
//  Aquí se reconstruye el orden de lectura:
//   1. Agrupar trozos en líneas (misma línea base).
//   2. Quitar encabezados, pies y números de página que se repiten.
//   3. Detectar maquetación a dos columnas y leer primero la izquierda
//      y luego la derecha (los títulos que cruzan ambas cortan la banda).
//
//  Entrada (por página): { numero, ancho, alto, items: [{ t, x, y, w, s, b }] }
//    t texto · x,y posición (y = línea base medida desde ARRIBA) · w ancho
//    s tamaño de letra · b negrita
//  Salida: líneas { pagina, y, x0, x1, s, b, items, texto, columna, colX0, colX1 }
//  Código puro (sin pdf.js): se prueba en Node con datos sintéticos.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});

  const ZONA_MARGEN = 0.1;          // 10 % superior e inferior de la página

  // ---------- Construcción de una línea ----------
  function tamanoDominante(items) {
    const pesos = new Map();
    for (const it of items) {
      const k = Math.round(it.s * 2) / 2;
      pesos.set(k, (pesos.get(k) || 0) + it.t.trim().length);
    }
    let mejor = items[0] ? items[0].s : 0, max = -1;
    for (const [k, p] of pesos) if (p > max || (p === max && k > mejor)) { mejor = k; max = p; }
    return mejor;
  }

  // Une los trozos de una línea poniendo espacios donde hay hueco
  function textoDeItems(items) {
    let texto = "";
    let prev = null;
    for (const it of items) {
      if (prev) {
        // Texto duplicado para simular negrita (se dibuja dos veces casi encima)
        if (it.t === prev.t && Math.abs(it.x - prev.x) < 1.5) continue;
        const hueco = it.x - (prev.x + prev.w);
        if (hueco > 0.18 * Math.min(it.s, prev.s) && !/\s$/.test(texto) && !/^\s/.test(it.t)) texto += " ";
      }
      texto += it.t;
      prev = it;
    }
    return texto.replace(/\s+/g, " ").trim();
  }

  function cerrarLinea(items, pagina) {
    const orden = items.slice().sort((a, b) => a.x - b.x);
    const conLetras = orden.filter(it => /[\p{L}\p{N}]/u.test(it.t));
    return {
      pagina,
      y: orden.reduce((m, it) => Math.max(m, it.y), -Infinity),
      x0: Math.min(...orden.map(it => it.x)),
      x1: Math.max(...orden.map(it => it.x + it.w)),
      s: tamanoDominante(orden),
      b: conLetras.length > 0 && conLetras.every(it => it.b),
      items: orden,
      texto: textoDeItems(orden)
    };
  }

  // Trozos con la misma línea base (con tolerancia para subíndices) → líneas
  function agruparEnLineas(items, pagina) {
    const orden = items.filter(it => it.t && it.t.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
    const grupos = [];
    for (const it of orden) {
      const ult = grupos[grupos.length - 1];
      if (ult && Math.abs(it.y - ult.y) <= Math.max(1.5, 0.45 * Math.min(it.s, ult.s))) {
        ult.items.push(it);
      } else {
        grupos.push({ y: it.y, s: it.s, items: [it] });
      }
    }
    return grupos.map(g => cerrarLinea(g.items, pagina)).filter(l => l.texto);
  }

  // ---------- Encabezados, pies y números de página ----------
  function enMargen(linea, alto) {
    return linea.y < alto * ZONA_MARGEN || linea.y > alto * (1 - ZONA_MARGEN);
  }

  function claveRepeticion(texto) {
    return String(texto).toLowerCase().replace(/\d+/g, "#").replace(/\s+/g, " ").trim();
  }

  function esNumeroDePagina(texto) {
    const t = String(texto).trim();
    return /^(p[áa]g(ina)?\.?|page|hoja)?\s*\d{1,4}(\s*(de|of|\/)\s*\d{1,4})?$/i.test(t) ||
      /^[-–—]\s*\d{1,4}\s*[-–—]$/.test(t) ||
      /^[ivxlc]{1,6}$/i.test(t);
  }

  // paginas: [{ alto, lineas }] → { paginas sin las líneas repetidas de margen, quitadas }
  function quitarCabecerasYPies(paginas) {
    const n = paginas.length;
    const cuenta = new Map();
    for (const p of paginas) {
      const vistas = new Set(p.lineas.filter(l => enMargen(l, p.alto)).map(l => claveRepeticion(l.texto)));
      for (const k of vistas) cuenta.set(k, (cuenta.get(k) || 0) + 1);
    }
    const umbral = Math.max(2, Math.ceil(n * 0.5));
    let quitadas = 0;
    const limpias = paginas.map(p => {
      const lineas = p.lineas.filter(l => {
        if (!enMargen(l, p.alto)) return true;
        const repetida = n >= 2 && (cuenta.get(claveRepeticion(l.texto)) || 0) >= umbral;
        const fuera = repetida || esNumeroDePagina(l.texto);
        if (fuera) quitadas++;
        return !fuera;
      });
      return Object.assign({}, p, { lineas });
    });
    return { paginas: limpias, quitadas };
  }

  // ---------- Dos columnas ----------
  // ¿La línea atraviesa la vertical x? (un trozo la pisa o el hueco es de palabra, no de columna)
  function cruza(linea, x) {
    let maxIzq = -Infinity, minDer = Infinity;
    for (const it of linea.items) {
      if (it.x < x - 1 && it.x + it.w > x + 1) return true;
      if (it.x + it.w <= x + 1) maxIzq = Math.max(maxIzq, it.x + it.w);
      else minDer = Math.min(minDer, it.x);
    }
    if (maxIzq === -Infinity || minDer === Infinity) return false;
    return minDer - maxIzq < Math.max(6, 0.9 * linea.s);
  }

  function mediana(valores) {
    if (!valores.length) return 0;
    const v = valores.slice().sort((a, b) => a - b);
    return v[Math.floor(v.length / 2)];
  }

  function anchoDe(items) {
    return Math.max(...items.map(it => it.x + it.w)) - Math.min(...items.map(it => it.x));
  }

  function evaluarGuia(lineas, x) {
    let cruzan = 0;
    const izq = [], der = [];
    for (const l of lineas) {
      if (cruza(l, x)) { cruzan++; continue; }
      const a = l.items.filter(it => it.x + it.w / 2 < x), b = l.items.filter(it => it.x + it.w / 2 >= x);
      if (a.length) izq.push(anchoDe(a));
      if (b.length) der.push(anchoDe(b));
    }
    return { x, cruzan, izq, der };
  }

  // Busca el canal vertical libre entre dos columnas de texto corrido
  function detectarGuia(lineas) {
    if (lineas.length < 8) return null;
    const minX = Math.min(...lineas.map(l => l.x0)), maxX = Math.max(...lineas.map(l => l.x1));
    const ancho = maxX - minX;
    if (ancho < 200) return null;
    let mejor = null;
    for (let x = minX + 0.3 * ancho; x <= minX + 0.7 * ancho; x += 2) {
      const e = evaluarGuia(lineas, x);
      const equilibrio = Math.min(e.izq.length, e.der.length);
      if (!mejor || e.cruzan < mejor.cruzan || (e.cruzan === mejor.cruzan && equilibrio > Math.min(mejor.izq.length, mejor.der.length))) mejor = e;
    }
    if (!mejor || mejor.izq.length < 4 || mejor.der.length < 4) return null;
    if (mejor.cruzan > 0.3 * lineas.length) return null;
    // Texto corrido: las líneas llenan casi toda su columna (en una tabla no ocurre)
    const llenaIzq = mediana(mejor.izq) >= 0.55 * (mejor.x - minX);
    const llenaDer = mediana(mejor.der) >= 0.55 * (maxX - mejor.x);
    return llenaIzq && llenaDer ? { x: mejor.x, minX, maxX } : null;
  }

  function conColumna(linea, columna, x0, x1) {
    return Object.assign({}, linea, { columna, colX0: x0, colX1: x1 });
  }

  // Margen izquierdo real de cada columna: el x de inicio más repetido (no el mínimo,
  // que puede ser un título o una tabla que sobresale)
  function conMargenes(lineas) {
    const porColumna = new Map();
    for (const l of lineas) {
      const cuenta = porColumna.get(l.columna) || new Map();
      const k = Math.round(l.x0);
      cuenta.set(k, (cuenta.get(k) || 0) + 1);
      porColumna.set(l.columna, cuenta);
    }
    const margen = new Map();
    for (const [col, cuenta] of porColumna) {
      let mejor = null, max = -1;
      for (const [x, n] of cuenta) if (n > max || (n === max && x < mejor)) { mejor = x; max = n; }
      margen.set(col, mejor);
    }
    return lineas.map(l => Object.assign({}, l, { margen: margen.get(l.columna) }));
  }

  // Ordena la página: bandas de dos columnas cortadas por líneas que las cruzan
  function ordenarPagina(lineas) {
    const r = ordenarColumnas(lineas);
    return { lineas: conMargenes(r.lineas), columnas: r.columnas };
  }

  function ordenarColumnas(lineas) {
    const minX = lineas.length ? Math.min(...lineas.map(l => l.x0)) : 0;
    const maxX = lineas.length ? Math.max(...lineas.map(l => l.x1)) : 0;
    const guia = detectarGuia(lineas);
    if (!guia) return { lineas: lineas.map(l => conColumna(l, -1, minX, maxX)), columnas: 1 };
    const salida = [];
    let izq = [], der = [];
    const volcar = () => { salida.push(...izq, ...der); izq = []; der = []; };
    for (const l of lineas) {
      if (cruza(l, guia.x)) { volcar(); salida.push(conColumna(l, -1, minX, maxX)); continue; }
      const a = l.items.filter(it => it.x + it.w / 2 < guia.x), b = l.items.filter(it => it.x + it.w / 2 >= guia.x);
      if (a.length) izq.push(conColumna(cerrarLinea(a, l.pagina), 0, minX, guia.x));
      if (b.length) der.push(conColumna(cerrarLinea(b, l.pagina), 1, guia.x, maxX));
    }
    volcar();
    return { lineas: salida, columnas: 2 };
  }

  // ---------- API ----------
  // paginas: [{ numero, ancho, alto, items }] · opciones: { quitarMargenes }
  function construirLineas(paginas, opciones) {
    const o = opciones || {};
    let conLineas = paginas.map(p => ({ numero: p.numero, alto: p.alto, lineas: agruparEnLineas(p.items || [], p.numero) }));
    let quitadas = 0;
    if (o.quitarMargenes !== false) {
      const r = quitarCabecerasYPies(conLineas);
      conLineas = r.paginas;
      quitadas = r.quitadas;
    }
    const lineas = [];
    let paginasDosColumnas = 0;
    for (const p of conLineas) {
      const r = ordenarPagina(p.lineas);
      if (r.columnas === 2) paginasDosColumnas++;
      lineas.push(...r.lineas);
    }
    return { lineas, quitadas, paginasDosColumnas };
  }

  F2M.pdfLineas = { construirLineas, agruparEnLineas, quitarCabecerasYPies, detectarGuia, ordenarPagina, esNumeroDePagina, textoDeItems, cerrarLinea };
  if (typeof module === "object" && module.exports) module.exports = F2M.pdfLineas;
})(typeof globalThis !== "undefined" ? globalThis : this);
