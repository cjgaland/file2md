// ============================================================
//  resaltado.js — File2MD · coloreado del Markdown del editor
//
//  F2M.resaltado.aHtml(md) devuelve HTML con el texto ESCAPADO y envuelto
//  en <span class="r-...">. Invariante crítica: al quitar las etiquetas y
//  desescapar (&amp; &lt; &gt; &quot;) se obtiene exactamente la entrada,
//  carácter a carácter; si no, la capa se desalinea del textarea.
//
//  Se procesa línea a línea y con barridos lineales (sin expresiones
//  regulares con retroceso). Por encima de LIMITE caracteres la
//  integración no resalta (aquí solo se expone la constante).
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});

  const LIMITE = 400000;
  const MAX_BUSQUEDA_CURSIVA = 400; // alcance máximo para cerrar *…* o _…_
  const MAX_PROFUNDIDAD = 3;

  const ENTIDADES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
  const hayEscapable = /[&<>"]/;
  const esc = t => (hayEscapable.test(t) ? t.replace(/[&<>"]/g, c => ENTIDADES[c]) : t);
  const env = (clase, html) => '<span class="' + clase + '">' + html + "</span>";

  const esEspacio = c => c === " " || c === "\t" || c === "\r" || c === "\n" || c === undefined || c === "";
  const esAlfanum = c => c !== undefined && c !== "" && (/[0-9A-Za-z]/.test(c) || c > "\u007f");

  // Busca `aguja` desde `desde`. `memo` recuerda que ya no hay más apariciones,
  // para que muchos marcadores sin cerrar no hagan el coste cuadrático.
  function buscar(texto, aguja, desde, memo) {
    if (memo[aguja] === true) return -1;
    const i = texto.indexOf(aguja, desde);
    if (i < 0) memo[aguja] = true;
    return i;
  }

  // Cierre de cursiva: marcador `m` precedido de no-espacio y, para `_`,
  // no seguido de alfanumérico; para `*`, no seguido de otro `*`.
  function cierreCursiva(t, m, desde) {
    const tope = Math.min(t.length, desde + MAX_BUSQUEDA_CURSIVA);
    for (let j = desde; j < tope; j++) {
      const c = t[j];
      if (c === "\\") { j++; continue; }
      if (c !== m || esEspacio(t[j - 1])) continue;
      if (m === "*" && (t[j + 1] === "*" || t[j - 1] === "*")) continue;
      if (m === "_" && esAlfanum(t[j + 1])) continue;
      return j;
    }
    return -1;
  }

  // Marcado en línea: código, comentarios, imágenes, enlaces, negrita y cursiva.
  function enLinea(t, nivel) {
    let salida = "";
    let pendiente = 0; // inicio del texto plano aún sin volcar
    const memo = {};
    const n = t.length;
    const volcar = hasta => { if (hasta > pendiente) salida += esc(t.slice(pendiente, hasta)); };
    const emitir = (desde, hasta, html) => { volcar(desde); salida += html; pendiente = hasta; return hasta; };

    let i = 0;
    while (i < n) {
      const c = t[i];
      let fin = -1;
      if (c === "\\") { i += 2; continue; }

      if (c === "`") {
        let k = i; while (t[k] === "`") k++;
        const j = buscar(t, t.slice(i, k), k, memo);
        if (j > k) { fin = j + (k - i); i = emitir(i, fin, env("r-codigo", esc(t.slice(i, fin)))); continue; }
        i = k; continue;
      }
      if (c === "<" && t.startsWith("<!--", i)) {
        const j = buscar(t, "-->", i + 4, memo);
        if (j >= 0) { i = emitir(i, j + 3, env("r-comentario", esc(t.slice(i, j + 3)))); continue; }
      }
      if (c === "[") {
        if (t.startsWith("[Imagen]", i) || t.startsWith("[Imagen:", i)) {
          const j = buscar(t, "]", i + 7, memo);
          if (j >= 0) { i = emitir(i, j + 1, env("r-imagen", esc(t.slice(i, j + 1)))); continue; }
        }
        const j = buscar(t, "]", i + 1, memo);
        if (j > i && t[j + 1] === "(") {
          const p = buscar(t, ")", j + 2, memo);
          if (p >= 0) {
            const html = env("r-enlace", esc(t.slice(i, j + 1)) + env("r-url", esc(t.slice(j + 1, p + 1))));
            i = emitir(i, p + 1, html); continue;
          }
        }
      }
      if (c === "*" && t[i + 1] === "*") {
        const j = buscar(t, "**", i + 2, memo);
        if (j > i + 2) {
          const dentro = nivel < MAX_PROFUNDIDAD ? enLinea(t.slice(i + 2, j), nivel + 1) : esc(t.slice(i + 2, j));
          i = emitir(i, j + 2, env("r-negrita", "**" + dentro + "**")); continue;
        }
        i += 2; continue;
      }
      if ((c === "*" || c === "_") && !esEspacio(t[i + 1]) && t[i + 1] !== c) {
        if (c === "*" || !esAlfanum(t[i - 1])) {
          const j = cierreCursiva(t, c, i + 1);
          if (j > i + 1) { i = emitir(i, j + 1, env("r-cursiva", esc(t.slice(i, j + 1)))); continue; }
        }
      }
      i++;
    }
    volcar(n);
    return salida;
  }

  // ---------- Detección de líneas ----------
  function espaciosIniciales(s) {
    let k = 0; while (s[k] === " " || s[k] === "\t") k++;
    return k;
  }

  // Valla de código: hasta 3 espacios + 3 o más ` o ~. Devuelve { car, largo, resto } o null.
  function valla(s) {
    const k = espaciosIniciales(s);
    const car = s[k];
    if (k > 3 || (car !== "`" && car !== "~")) return null;
    let f = k; while (s[f] === car) f++;
    return f - k >= 3 ? { car, largo: f - k, resto: s.slice(f) } : null;
  }

  function soloCaracteres(s, permitidos) {
    for (let k = 0; k < s.length; k++) if (permitidos.indexOf(s[k]) < 0) return false;
    return true;
  }

  function esRegla(s) {
    const r = s.trim();
    if (r.length < 3) return false;
    const c = r[0];
    return (c === "-" || c === "*" || c === "_") && soloCaracteres(r, c);
  }

  function lineaTitulo(s) {
    const k = espaciosIniciales(s);
    let f = k; while (s[f] === "#") f++;
    const n = f - k;
    if (k > 3 || n < 1 || n > 6 || (f < s.length && s[f] !== " " && s[f] !== "\t")) return null;
    const html = esc(s.slice(0, k)) + env("r-marca", esc(s.slice(k, f))) + enLinea(s.slice(f), 0);
    return env("r-titulo r-t" + n, html);
  }

  function lineaTabla(s) {
    const k = espaciosIniciales(s);
    if (s[k] !== "|") return null;
    if (s.indexOf("-") >= 0 && soloCaracteres(s, "|-: \t")) return env("r-tabla r-tabla-sep", esc(s));
    const celdas = s.slice(k).split("|");
    let html = esc(s.slice(0, k));
    for (let c = 0; c < celdas.length; c++) {
      if (c > 0) html += env("r-marca", "|");
      html += enLinea(celdas[c], 0);
    }
    return env("r-tabla", html);
  }

  function lineaCita(s) {
    let k = espaciosIniciales(s);
    if (s[k] !== ">") return null;
    let html = esc(s.slice(0, k));
    while (s[k] === ">") {
      html += env("r-marca", "&gt;");
      k++;
      if (s[k] === " ") { html += " "; k++; }
    }
    return env("r-cita", html + enLinea(s.slice(k), 0));
  }

  // Viñeta o numeración: -, *, +, 1. 1) a) seguida de espacio.
  function lineaLista(s) {
    const k = espaciosIniciales(s);
    let f = k;
    const c = s[k];
    if (c === "-" || c === "*" || c === "+") f = k + 1;
    else if (c >= "0" && c <= "9") {
      while (s[f] >= "0" && s[f] <= "9" && f - k < 9) f++;
      if (s[f] !== "." && s[f] !== ")") return null;
      f++;
    } else if (c !== undefined && /[A-Za-z]/.test(c) && s[k + 1] === ")") f = k + 2;
    else return null;
    if (s[f] !== " " && s[f] !== "\t") return null;
    return esc(s.slice(0, k)) + env("r-marca", esc(s.slice(k, f))) + enLinea(s.slice(f), 0);
  }

  function lineaNormal(s) {
    if (esRegla(s)) return env("r-regla", esc(s));
    return lineaTitulo(s) || lineaTabla(s) || lineaCita(s) || lineaLista(s) || enLinea(s, 0);
  }

  // Cabecera YAML: primera línea "---" y un "---" de cierre posterior. Devuelve el índice de cierre o -1.
  function cierreCabecera(lineas) {
    if (lineas[0].replace(/\r$/, "").trimEnd() !== "---") return -1;
    for (let i = 1; i < lineas.length; i++) {
      if (lineas[i].replace(/\r$/, "").trimEnd() === "---") return i;
    }
    return -1;
  }

  function lineaYaml(s) {
    let f = 0;
    while (f < s.length && s[f] !== ":" && s[f] !== " " && s[f] !== "#") f++;
    if (f > 0 && s[f] === ":") return env("r-clave", esc(s.slice(0, f))) + esc(s.slice(f));
    return esc(s);
  }

  function aHtml(md) {
    const lineas = String(md == null ? "" : md).split("\n");
    const salida = new Array(lineas.length);
    const fin = cierreCabecera(lineas);
    let abierta = null; // valla de código abierta
    for (let i = 0; i < lineas.length; i++) {
      const s = lineas[i];
      if (i <= fin) {
        const interior = i > 0 && i < fin;
        const html = interior ? lineaYaml(s) : esc(s);
        salida[i] = (i === 0 ? '<span class="r-cabecera">' : "") + html + (i === fin ? "</span>" : "");
        continue;
      }
      const v = valla(s);
      if (abierta) {
        const cierra = v && v.car === abierta.car && v.largo >= abierta.largo && v.resto.trim() === "";
        salida[i] = env("r-bloque", esc(s));
        if (cierra) abierta = null;
      } else if (v && !(v.car === "`" && v.resto.indexOf("`") >= 0)) {
        abierta = v;
        salida[i] = env("r-bloque", esc(s));
      } else {
        salida[i] = lineaNormal(s);
      }
    }
    return salida.join("\n");
  }

  F2M.resaltado = { aHtml, LIMITE };
  if (typeof module !== "undefined" && module.exports) module.exports = F2M.resaltado;
})(typeof globalThis !== "undefined" ? globalThis : this);
