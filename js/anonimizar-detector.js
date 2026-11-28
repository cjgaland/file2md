// ============================================================
//  anonimizar-detector.js — File2MD · busca datos personales en el Markdown
//
//  Recibe el texto y devuelve los tramos encontrados: posición, tipo, una
//  clave (el mismo dato escrito de otra forma comparte clave) y, si es una
//  persona, su papel (PACIENTE, FAMILIAR, PROFESIONAL o PERSONA).
//  No guarda ni envía nada.
//  Fases, de más fiable a menos (un tramo reclamado no se vuelve a marcar):
//   1. zonas excluidas (marcas ya puestas y campos técnicos de la cabecera)
//   2. términos que añade el usuario
//   3. identificadores (DNI, NUHSA, NHC…) y fecha de nacimiento
//   4. tablas Markdown (cabeceras de columna y «etiqueta | valor») y
//      líneas «Etiqueta:» seguidas del valor
//   5. teléfono, domicilio, profesión y código postal
//   6. nombres por etiqueta («Paciente:»), por tratamiento («Dra.»), lugares
//      y centros, y nombres sin etiqueta (nombre de pila conocido + apellido)
//   7. otras fechas y edad de 90 años o más
//   8. cada nombre encontrado se busca en todo el documento, y también
//      sus partes sueltas («María» de «María López Ruiz»)
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  const cargar = (clave, ruta) => F2M[clave] || (typeof require === "function" ? require(ruta) : null);
  const RG = cargar("anonReglas", "./anonimizar-reglas.js");
  const NB = cargar("anonNombres", "./anonimizar-nombres.js");
  const TB = cargar("anonTablas", "./anonimizar-tablas.js");
  const { normalizar, palabras } = RG;

  const REEMPLAZABLES = new Set(["persona", "otro"]);
  const NUMERICOS = new Set(["dni", "nie", "nuhsa", "tsi", "nhc", "nss", "colegiado", "iban", "tarjeta", "cp", "matricula", "csv", "referencia", "cama"]);
  const PRIORIDAD_ROL = ["PACIENTE", "FAMILIAR", "PROFESIONAL", "PERSONA"];
  const RE_MARCA = /\[(?:PACIENTE|FAMILIAR|PROFESIONAL|PERSONA|DATO|DNI|NIE|NUHSA|TARJETA SANITARIA|NHC|NSS|Nº COLEGIADO|Nº REFERENCIA|IBAN|TARJETA|CSV|ENLACE|TELÉFONO|CORREO|DIRECCIÓN|CP|MATRÍCULA|CAMA|FECHA NACIMIENTO|FECHA|MÁS DE 89 AÑOS|LUGAR|PROFESIÓN)(?: \d+)?\]/g;
  const NW = "(?:\\p{Lu}[\\p{Ll}ª]+(?:-\\p{Lu}[\\p{Ll}ª]+)?|\\p{Lu}{2,}(?:-\\p{Lu}{2,})?)";
  const RE_NOMBRE = new RegExp(NW + "(?:[ \\t]+(?:(?:de|del|la|las|los|da|di|van|von)[ \\t]+)*" + NW + "){0,3}", "uy");
  const RE_SECUENCIA = new RegExp("(^|[^\\p{L}\\d])(" + NW + "(?:[ \\t]+(?:(?:de|del|la|las|los)[ \\t]+)*" + NW + "){1,3})", "gu");
  const CAMPOS_TECNICOS = /^(formato|paginas|diapositivas|hojas|convertido|parte|documentos|vigencia|version_documento)\s*:/;
  const SEPARADOR = /^[ \t_.,\-*]+$/;
  const MAX_PALABRAS = 8;
  const RE_NOMBRE_TRAS_COMA = /^,[ \t]*(\p{Lu}[\p{Ll}ª]+|\p{Lu}{2,})(?:[ \t]+(\p{Lu}[\p{Ll}ª]+|\p{Lu}{2,}))?/u;

  // ---------- Claves ----------
  function claveDe(tipo, valor) {
    if (tipo === "fecha" || tipo === "fechaNac") return "fecha|" + (RG.fechaCanonica(valor) || normalizar(valor).trim());
    if (tipo === "tel") return "tel|" + valor.replace(/\D/g, "").replace(/^(?:0034|34)(?=\d{9}$)/, "");
    if (NUMERICOS.has(tipo)) return tipo + "|" + valor.replace(/[\s.\-/]/g, "").toUpperCase();
    if (tipo === "persona") return "persona|" + [...new Set(palabras(valor).filter(w => !NB.PARTICULAS.has(w)))].sort().join(" ");
    return tipo + "|" + palabras(valor).join(" ");
  }

  // ---------- Tramos reclamados (ordenados y sin solapes) ----------
  function crearReclamos() {
    const lista = [];
    const indice = a => { let lo = 0, hi = lista.length; while (lo < hi) { const m = (lo + hi) >> 1; if (lista[m].fin <= a) lo = m + 1; else hi = m; } return lo; };
    function anadir(r) {
      if (!(r.fin > r.ini)) return false;
      const desde = indice(r.ini);
      let hasta = desde;
      while (hasta < lista.length && lista[hasta].ini < r.fin) hasta++;
      // Solo cede lo que el nuevo tramo engloba entero y es un nombre o un término (lo amplía)
      for (let i = desde; i < hasta; i++) {
        const x = lista[i];
        if (!REEMPLAZABLES.has(x.tipo) || x.ini < r.ini || x.fin > r.fin || (x.ini === r.ini && x.fin === r.fin)) return false;
      }
      lista.splice(desde, hasta - desde, r);
      return true;
    }
    // Inicio del primer tramo reclamado a partir de pos (un nombre no se mete en otro dato)
    const limite = pos => { const i = indice(pos); return i < lista.length ? Math.max(pos, lista[i].ini) : Infinity; };
    return { lista, anadir, limite };
  }

  const reclamo = (tipo, ini, fin, md, extra) => Object.assign({ tipo, ini, fin, clave: claveDe(tipo, md.slice(ini, fin)) }, extra);

  // ---------- Nombres ----------
  const esPlausible = tokens => tokens.some(w => { const n = normalizar(w); return NB.NOMBRES.has(n) || NB.APELLIDOS.has(n); });

  // Captura un nombre que empieza en «desde»; se corta en palabras de parada y antes de «limite»
  function capturarNombre(tx, desde, limite) {
    let ini = desde;
    while (ini < tx.length && /[ \t*_]/.test(tx[ini])) ini++;
    RE_NOMBRE.lastIndex = ini;
    const m = RE_NOMBRE.exec(tx);
    if (!m) return null;
    const toks = [];
    for (const t of m[0].matchAll(/\S+/g)) toks.push({ w: t[0], i: ini + t.index });
    let n = toks.length;
    for (let k = 0; k < toks.length; k++) {
      const t = toks[k];
      if (t.i + t.w.length > limite || (!NB.PARTICULAS.has(t.w) && NB.PARADA.has(normalizar(t.w)))) { n = k; break; }
    }
    while (n > 0 && NB.PARTICULAS.has(toks[n - 1].w.toLowerCase())) n--;
    if (n === 0) return null;
    const tokens = toks.slice(0, n).map(t => t.w);
    let fin = toks[n - 1].i + toks[n - 1].w.length;
    // Formato «APELLIDOS, NOMBRE» (Diraya): se añaden los nombres de pila que siguen a la coma
    const coma = n === toks.length && RE_NOMBRE_TRAS_COMA.exec(tx.slice(fin, fin + 60));
    if (coma && NB.NOMBRES.has(normalizar(coma[1]))) {
      const dos = coma[2] && NB.NOMBRES.has(normalizar(coma[2]));
      const largo = dos ? coma[0].length : coma[0].indexOf(coma[1]) + coma[1].length;
      if (fin + largo <= limite) { fin += largo; tokens.push(coma[1]); if (dos) tokens.push(coma[2]); }
    }
    return { ini, fin, tokens };
  }

  function anadirNombre(ctx, desde, rol, plausible, hasta) {
    const lim = Math.min(ctx.r.limite(desde), hasta === undefined ? Infinity : hasta);
    const cap = capturarNombre(ctx.tx, desde, lim);
    if (!cap || (plausible && !esPlausible(cap.tokens))) return false;
    return ctx.r.anadir(reclamo("persona", cap.ini, cap.fin, ctx.tx, { rol }));
  }

  // ---------- Fase 1: zonas excluidas ----------
  function excluir(ctx) {
    const excluido = (ini, fin) => ctx.r.anadir({ tipo: "_excluido", ini, fin, clave: "" });
    for (const m of ctx.tx.matchAll(RE_MARCA)) excluido(m.index, m.index + m[0].length);
    const cab = /^---\n([\s\S]*?)\n---\n/.exec(ctx.tx);
    if (!cab) return;
    // De la cabecera se revisan los valores (título, origen, servicio…), salvo los campos técnicos
    let pos = 4;
    for (const linea of cab[1].split("\n")) {
      excluido(pos, pos + (CAMPOS_TECNICOS.test(linea) ? linea.length : linea.indexOf(":") + 1));
      pos += linea.length + 1;
    }
  }

  // ---------- Búsqueda flexible ----------
  // Secuencias de palabras normalizadas («maria lopez ruiz») en el texto normalizado: sin tildes ni
  // mayúsculas y con espacios, «_», «-», «,», «.» o «*» entre palabras. Recorre las palabras una sola
  // vez y prueba de 1 a N palabras seguidas (gana la más larga): tiempo lineal aunque haya miles de nombres.
  // Con «tx» (el texto original), un nombre no cruza un salto de línea.
  function buscarVarios(nt, secuencias, alEncontrar, tx) {
    const original = tx || nt;
    const conjunto = new Set([...secuencias].filter(Boolean));
    if (!conjunto.size) return;
    let maximo = 1;
    for (const s of conjunto) maximo = Math.min(MAX_PALABRAS, Math.max(maximo, s.split(" ").length));
    const toks = [];
    for (const m of nt.matchAll(/[\p{L}\d]+/gu)) toks.push({ w: m[0], ini: m.index, fin: m.index + m[0].length });
    for (let i = 0; i < toks.length; i++) {
      let actual = toks[i].w, hasta = conjunto.has(actual) ? i : -1, encontrada = actual;
      for (let k = i + 1; k < toks.length && k - i < maximo; k++) {
        if (!SEPARADOR.test(original.slice(toks[k - 1].fin, toks[k].ini))) break;
        actual += " " + toks[k].w;
        if (conjunto.has(actual)) { hasta = k; encontrada = actual; }
      }
      if (hasta < 0) continue;
      alEncontrar(toks[i].ini, toks[hasta].fin, encontrada);
      i = hasta;
    }
  }

  // ---------- Fase 2: términos del usuario ----------
  function terminos(ctx, lista) {
    const porSecuencia = new Map();
    for (const t of lista || []) porSecuencia.set(palabras(t.texto).join(" "), t);
    buscarVarios(ctx.nt, porSecuencia.keys(), (ini, fin, sec) => {
      const t = porSecuencia.get(sec);
      if (!t) return;
      const tipo = t.rol === "OTRO" ? "otro" : "persona";
      ctx.r.anadir({ tipo, ini, fin, clave: claveDe(tipo, t.texto), rol: tipo === "persona" ? t.rol : undefined, origen: "usuario" });
    }, ctx.tx);
  }

  // ---------- Patrones (grupo 1: borde, 2: etiqueta, 3: dato) ----------
  function patrones(ctx, reglas) {
    for (const regla of reglas) {
      regla.re.lastIndex = 0;
      for (const m of ctx.tx.matchAll(regla.re)) {
        if (regla.filtro && !regla.filtro(m[3])) continue;
        const ini = m.index + m[1].length + m[2].length;
        ctx.r.anadir(reclamo(regla.tipo, ini, ini + m[3].length, ctx.tx));
      }
    }
  }

  // Valor tras «Domicilio:» o «Profesión:» hasta el final de la línea, «|», «;» o un punto y mayúscula
  function valoresConEtiqueta(ctx, re, tipo, maximo) {
    const { tx, nt, r } = ctx;
    for (const m of nt.matchAll(re)) {
      const desde = m.index + m[0].length;
      const tope = Math.min(tx.length, desde + maximo, r.limite(desde));
      let i = desde;
      for (; i < tope; i++) {
        const c = tx[i];
        if (c === "\n" || c === "|" || c === ";") break;
        const abreviatura = /(^|[^\p{L}])\p{L}{1,4}$/u.test(tx.slice(Math.max(desde, i - 6), i));
        if (c === "." && /\s/.test(tx[i + 1] || "") && /\p{Lu}/u.test(tx[i + 2] || "") && !abreviatura) break;
      }
      while (i > desde && /[\s*_.,]/.test(tx[i - 1])) i--;
      if (i - desde >= 3) r.anadir(reclamo(tipo, desde, i, tx));
    }
  }

  // Localidad («Natural de», «Vive en»…) y centros pequeños («Consultorio de», «C.S.»…)
  function lugares(ctx) {
    for (const re of [RG.RE_LUGAR, RG.RE_CENTRO]) {
      for (const m of ctx.nt.matchAll(re)) {
        const desde = m.index + m[0].length;
        const cap = capturarNombre(ctx.tx, desde, ctx.r.limite(desde));
        if (cap) ctx.r.anadir(reclamo("lugar", cap.ini, cap.fin, ctx.tx));
      }
    }
  }

  // ---------- Fase 6: nombres ----------
  function nombresPorContexto(ctx) {
    for (const m of ctx.nt.matchAll(RG.RE_ETIQUETA)) {
      const info = RG.ETIQUETAS.get(m[2].replace(/ +/g, " "));
      if (info) anadirNombre(ctx, m.index + m[0].length, info.rol, !!info.generica);
    }
    for (const m of ctx.tx.matchAll(RG.RE_TITULO)) {
      const info = RG.infoTitulo(m[2]);
      anadirNombre(ctx, m.index + m[0].length, info.rol, !!info.plausible);
    }
  }

  function palabraAnterior(tx, pos) {
    let j = pos - 1;
    while (j >= 0 && /[ \t./]/.test(tx[j])) j--;
    const fin = j + 1;
    while (j >= 0 && /\p{L}/u.test(tx[j])) j--;
    return normalizar(tx.slice(j + 1, fin));
  }

  // Sin etiqueta: un nombre de pila conocido seguido de al menos un apellido
  function nombresSinEtiqueta(ctx) {
    for (const m of ctx.tx.matchAll(RE_SECUENCIA)) {
      const base = m.index + m[1].length;
      const toks = [...m[2].matchAll(/\S+/g)].map(t => ({ w: normalizar(t[0]), i: base + t.index }));
      for (let k = 0; k < toks.length; k++) {
        if (!NB.NOMBRES.has(toks[k].w) || NB.AMBIGUOS.has(toks[k].w)) continue;
        if (NB.LUGARES.has(k ? toks[k - 1].w : palabraAnterior(ctx.tx, base))) break;
        const cap = capturarNombre(ctx.tx, toks[k].i, ctx.r.limite(toks[k].i));
        if (cap && cap.tokens.filter(w => !NB.PARTICULAS.has(w.toLowerCase())).length >= 2) {
          ctx.r.anadir(reclamo("persona", cap.ini, cap.fin, ctx.tx, { rol: "PERSONA" }));
        }
        break;
      }
    }
  }

  function mejorRol(a, b) {
    if (!a) return b || "PERSONA";
    if (!b) return a;
    return PRIORIDAD_ROL.indexOf(a) <= PRIORIDAD_ROL.indexOf(b) ? a : b;
  }

  // ---------- Fase 8: propagar los nombres ----------
  function propagar(ctx) {
    const { tx, nt, r } = ctx;
    const porSecuencia = new Map();
    const rolDe = new Map();
    for (const x of r.lista) {
      if (x.tipo !== "persona") continue;
      porSecuencia.set(palabras(tx.slice(x.ini, x.fin)).join(" "), x.clave);
      rolDe.set(x.clave, mejorRol(rolDe.get(x.clave), x.rol));
    }
    const mayuscula = i => /\p{Lu}/u.test(tx[i] || "");
    const suelta = ini => mayuscula(ini) && !NB.LUGARES.has(palabraAnterior(tx, ini));
    buscarVarios(nt, porSecuencia.keys(), (ini, fin, sec) => {
      const clave = porSecuencia.get(sec);
      if (clave && (sec.includes(" ") || suelta(ini))) r.anadir({ tipo: "persona", ini, fin, clave, rol: rolDe.get(clave) });
    }, tx);
    // Partes sueltas que pertenecen a un único nombre de varias palabras
    const duenos = new Map();
    for (const clave of rolDe.keys()) {
      for (const w of clave.slice("persona|".length).split(" ")) {
        if (w.length >= 3 && !NB.PARADA.has(w) && !NB.AMBIGUOS.has(w)) duenos.set(w, (duenos.get(w) || new Set()).add(clave));
      }
    }
    const partes = new Map();
    for (const [w, s] of duenos) { const [padre] = s; if (s.size === 1 && padre !== "persona|" + w) partes.set(w, padre); }
    buscarVarios(nt, partes.keys(), (ini, fin, w) => {
      const padre = partes.get(w);
      if (padre && suelta(ini)) r.anadir({ tipo: "persona", ini, fin, clave: "persona|" + w, padre, rol: rolDe.get(padre) });
    }, tx);
  }

  // ---------- Búsqueda completa ----------
  function buscar(md, opciones) {
    const tx = String(md || "");
    const ayudas = { reclamo, anadirNombre, esPlausible };
    const ctx = { tx, nt: normalizar(tx), r: crearReclamos(), ayudas };
    excluir(ctx);
    terminos(ctx, opciones && opciones.terminos);
    patrones(ctx, RG.FUERTES);
    TB.recorrer(ctx);
    patrones(ctx, [RG.TELEFONO]);
    valoresConEtiqueta(ctx, RG.RE_DOMICILIO, "direccion", 120);
    valoresConEtiqueta(ctx, RG.RE_PROFESION, "profesion", 60);
    patrones(ctx, [RG.CALLE].concat(RG.POSTALES));
    nombresPorContexto(ctx);
    lugares(ctx);
    nombresSinEtiqueta(ctx);
    patrones(ctx, RG.FECHAS.concat([RG.EDAD]));
    propagar(ctx);
    return ctx.r.lista.filter(x => x.tipo[0] !== "_");
  }

  F2M.anonDetector = { buscar, buscarVarios, claveDe, capturarNombre, mejorRol };
  if (typeof module === "object" && module.exports) module.exports = F2M.anonDetector;
})(typeof globalThis !== "undefined" ? globalThis : this);
