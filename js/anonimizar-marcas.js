// ============================================================
//  anonimizar-marcas.js — File2MD · agrupar, poner marcas y aplicar
//
//  - agrupar: un grupo por dato distinto, con todas sus apariciones, si se
//    propone marcado y un fragmento de contexto para revisarlo.
//  - asignarMarcas: [PACIENTE 1], [PROFESIONAL 2], [DNI], [TELÉFONO 2]…
//    El diccionario es de la sesión (solo en memoria): el mismo dato recibe
//    la misma marca en todos los documentos, para poder unirlos.
//    Las personas van siempre numeradas; lo demás, desde el segundo valor.
//  - aplicar: sustituye las apariciones elegidas; restos: lo que queda.
//  Funciones puras: devuelven objetos nuevos y no tocan los recibidos.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  const cargar = (clave, ruta) => F2M[clave] || (typeof require === "function" ? require(ruta) : null);
  const RG = cargar("anonReglas", "./anonimizar-reglas.js");
  const D = cargar("anonDetector", "./anonimizar-detector.js");
  const NB = cargar("anonNombres", "./anonimizar-nombres.js");

  const t = (tag, etiqueta, categoria, singular, plural, extra) => Object.assign({ tag, etiqueta, categoria, singular, plural }, extra);
  // fuerte: dispara el aviso antes de copiar o descargar · desmarcado: se propone sin marcar
  // sinNumero: la marca nunca lleva número (no identifica: «[MÁS DE 89 AÑOS]»)
  const TIPOS = {
    persona: t("", "Persona", "personas", "persona", "personas"),
    dni: t("DNI", "DNI", "identificadores", "DNI", "DNI", { fuerte: true }),
    nie: t("NIE", "NIE", "identificadores", "NIE", "NIE", { fuerte: true }),
    nuhsa: t("NUHSA", "NUHSA", "identificadores", "NUHSA", "NUHSA", { fuerte: true }),
    tsi: t("TARJETA SANITARIA", "Tarjeta sanitaria (CIP, TIS…)", "identificadores", "tarjeta sanitaria", "tarjetas sanitarias", { fuerte: true }),
    nhc: t("NHC", "Nº de historia", "identificadores", "nº de historia", "nº de historia", { fuerte: true }),
    referencia: t("Nº REFERENCIA", "Nº de episodio, petición…", "identificadores", "nº de episodio o petición", "nº de episodio o petición", { fuerte: true }),
    csv: t("CSV", "Código seguro de verificación", "identificadores", "código de verificación", "códigos de verificación", { fuerte: true }),
    enlace: t("ENLACE", "Enlace de verificación", "identificadores", "enlace de verificación", "enlaces de verificación", { fuerte: true }),
    nss: t("NSS", "Nº de Seguridad Social", "identificadores", "nº de Seguridad Social", "nº de Seguridad Social", { fuerte: true }),
    colegiado: t("Nº COLEGIADO", "Nº de colegiado", "identificadores", "nº de colegiado", "nº de colegiado"),
    iban: t("IBAN", "Cuenta bancaria (IBAN)", "identificadores", "IBAN", "IBAN", { fuerte: true }),
    tarjeta: t("TARJETA", "Tarjeta bancaria", "identificadores", "tarjeta bancaria", "tarjetas bancarias", { fuerte: true }),
    tel: t("TELÉFONO", "Teléfono", "contacto", "teléfono", "teléfonos", { fuerte: true }),
    email: t("CORREO", "Correo electrónico", "contacto", "correo", "correos", { fuerte: true }),
    direccion: t("DIRECCIÓN", "Domicilio", "contacto", "domicilio", "domicilios", { fuerte: true }),
    cp: t("CP", "Código postal", "contacto", "código postal", "códigos postales"),
    cama: t("CAMA", "Cama o habitación", "contacto", "cama o habitación", "camas o habitaciones"),
    matricula: t("MATRÍCULA", "Matrícula", "contacto", "matrícula", "matrículas"),
    fechaNac: t("FECHA NACIMIENTO", "Fecha de nacimiento", "fechas", "fecha de nacimiento", "fechas de nacimiento", { fuerte: true }),
    fecha: t("FECHA", "Otra fecha", "fechas", "fecha", "fechas", { desmarcado: true }),
    edad: t("MÁS DE 89 AÑOS", "Edad de 90 años o más", "indirectos", "edad de 90 o más", "edades de 90 o más", { desmarcado: true, sinNumero: true }),
    lugar: t("LUGAR", "Localidad o centro", "indirectos", "localidad o centro", "localidades o centros", { desmarcado: true }),
    profesion: t("PROFESIÓN", "Profesión", "indirectos", "profesión", "profesiones", { desmarcado: true }),
    otro: t("DATO", "Añadido por ti", "otros", "dato añadido", "datos añadidos")
  };
  const ROLES = { PACIENTE: "Paciente", FAMILIAR: "Familiar", PROFESIONAL: "Profesional", PERSONA: "Persona" };
  const CATEGORIAS = [["personas", "Personas"], ["identificadores", "Identificadores"], ["contacto", "Contacto, domicilio y ubicación"],
    ["fechas", "Fechas"], ["indirectos", "Datos indirectos (revísalos)"], ["otros", "Añadidos por ti"]];
  const CONTEXTO = 50;
  const RE_MARCA_PUESTA = /\[[A-ZÁÉÍÓÚÑº0-9 ]+\]/;

  // ---------- Agrupar ----------
  function contexto(md, ap) {
    const plano = s => s.replace(/\s+/g, " ");
    let antes = plano(md.slice(Math.max(0, ap.ini - CONTEXTO), ap.ini));
    let despues = plano(md.slice(ap.fin, ap.fin + CONTEXTO));
    if (ap.ini > CONTEXTO) antes = "…" + antes.replace(/^\S*\s?/, "");
    if (ap.fin + CONTEXTO < md.length) despues = despues.replace(/\s?\S*$/, "") + "…";
    return { antes, valor: plano(md.slice(ap.ini, ap.fin)), despues };
  }

  const palabrasClave = g => g.clave.slice(g.clave.indexOf("|") + 1).split(" ");
  // Una variante sin papel (PERSONA) puede ser parte de cualquiera; con papel, solo del mismo
  const compatibles = (variante, raiz) => variante === raiz || variante === "PERSONA";

  // «María López» o «Sr. López» dentro de «María López Ruiz» → la misma persona (si encaja el papel)
  function unirVariantes(grupos) {
    const raices = grupos.filter(g => g.tipo === "persona" && !g.padre);
    return grupos.map(g => {
      if (g.tipo !== "persona" || g.padre) return g;
      const mias = palabrasClave(g);
      const mayores = raices.filter(h => h !== g && compatibles(g.rol, h.rol) && palabrasClave(h).length > mias.length
        && mias.every(w => palabrasClave(h).includes(w)));
      return mayores.length === 1 ? Object.assign({}, g, { padre: mayores[0].clave }) : g;
    });
  }

  function agrupar(md, reclamos) {
    const mapa = new Map();
    for (const r of reclamos) {
      const previo = mapa.get(r.clave);
      const g = previo || { clave: r.clave, tipo: r.tipo, rol: r.rol, padre: r.padre || null, apariciones: [], formas: new Set() };
      g.apariciones.push({ ini: r.ini, fin: r.fin });
      g.formas.add(RG.palabras(md.slice(r.ini, r.fin)).join(" "));
      if (r.tipo === "fechaNac") g.tipo = "fechaNac";
      if (r.tipo === "persona") g.rol = D.mejorRol(g.rol, r.rol);
      if (!previo) mapa.set(r.clave, g);
    }
    // Se muestra la primera aparición del cuerpo (la de la cabecera suele ser el nombre del archivo)
    const cabecera = /^---\n[\s\S]*?\n---\n/.exec(md);
    const finCabecera = cabecera ? cabecera[0].length : 0;
    return unirVariantes([...mapa.values()]).map(g => {
      const muestra = g.apariciones.find(a => a.ini >= finCabecera) || g.apariciones[0];
      return Object.assign({}, g, {
        valor: md.slice(muestra.ini, muestra.fin).replace(/\s+/g, " ").trim(),
        marcado: !TIPOS[g.tipo].desmarcado,
        contexto: contexto(md, muestra)
      });
    });
  }

  const detectar = (md, opciones) => agrupar(String(md || ""), D.buscar(md, opciones));

  // ---------- Marcas ----------
  const diccionarioVacio = () => ({ marcas: new Map(), contadores: new Map() });

  function raizDe(g, porClave) {
    let x = g;
    for (let n = 0; x.padre && porClave.has(x.padre) && n < 10; n++) x = porClave.get(x.padre);
    return x;
  }

  // Devuelve el diccionario nuevo y la marca de cada grupo (sin tocar el diccionario recibido)
  function asignarMarcas(dic, grupos) {
    const marcas = new Map(dic.marcas);
    const contadores = new Map(dic.contadores);
    const porClave = new Map(grupos.map(g => [g.clave, g]));
    const orden = grupos.slice().sort((a, b) => a.apariciones[0].ini - b.apariciones[0].ini);
    for (const g of orden) {
      const r = raizDe(g, porClave);
      if (!marcas.has(r.clave)) {
        const base = r.tipo === "persona" ? r.rol || "PERSONA" : TIPOS[r.tipo].tag;
        const n = (contadores.get(base) || 0) + 1;
        contadores.set(base, n);
        const numerada = r.tipo === "persona" || (n > 1 && !TIPOS[r.tipo].sinNumero);
        marcas.set(r.clave, numerada ? `[${base} ${n}]` : `[${base}]`);
      }
      marcas.set(g.clave, marcas.get(r.clave));
    }
    return { dic: { marcas, contadores }, marcas };
  }

  // Papel que se muestra (el de la persona a la que pertenece una parte)
  const rolDe = (g, grupos) => raizDe(g, new Map(grupos.map(x => [x.clave, x]))).rol || "PERSONA";

  // Si un valor sin comillas de la cabecera queda con corchetes, se entrecomilla (YAML válido)
  function arreglarCabecera(md) {
    const m = /^---\n([\s\S]*?)\n---\n/.exec(md);
    if (!m) return md;
    const lineas = m[1].split("\n").map(l => {
      const i = l.indexOf(":");
      const v = i > 0 ? l.slice(i + 1).trim() : "";
      return v && v[0] !== '"' && RE_MARCA_PUESTA.test(v) ? l.slice(0, i) + ": " + JSON.stringify(v) : l;
    });
    return "---\n" + lineas.join("\n") + "\n---\n" + md.slice(m[0].length);
  }

  function aplicar(md, grupos, seleccion, marcas) {
    const cambios = [];
    for (const g of grupos) {
      if (!seleccion.has(g.clave) || !marcas.has(g.clave)) continue;
      for (const a of g.apariciones) cambios.push({ ini: a.ini, fin: a.fin, marca: marcas.get(g.clave) });
    }
    cambios.sort((a, b) => a.ini - b.ini);
    const partes = [];
    let pos = 0, hechas = 0, ultima = null;
    for (const c of cambios) {
      if (c.ini < pos) continue;
      hechas++;
      // Dos partes seguidas del mismo nombre («María» «López») quedan en una sola marca
      if (ultima === c.marca && /^[ \t_.,\-]*$/.test(md.slice(pos, c.ini))) { pos = c.fin; continue; }
      // «[PACIENTE 1](…» se leería como un enlace: se separa con un espacio
      partes.push(md.slice(pos, c.ini), c.marca + (md[c.fin] === "(" ? " " : ""));
      pos = c.fin;
      ultima = c.marca;
    }
    partes.push(md.slice(pos));
    return { markdown: arreglarCabecera(partes.join("")), sustituciones: hechas };
  }

  // Formas completas de los datos elegidos y palabras sueltas de cada persona (si son solo suyas)
  function diccionarioDeTexto(grupos, seleccion, marcas) {
    const porForma = new Map();
    const duenos = new Map();
    for (const g of grupos) {
      if (!seleccion.has(g.clave) || !marcas.has(g.clave)) continue;
      const marca = marcas.get(g.clave);
      for (const f of g.formas || []) if (f.length >= 3) porForma.set(f, marca);
      if (g.tipo !== "persona") continue;
      for (const w of g.clave.slice(g.clave.indexOf("|") + 1).split(" ")) {
        if (w.length >= 3 && !NB.PARADA.has(w)) duenos.set(w, (duenos.get(w) || new Set()).add(marca));
      }
    }
    const porPalabra = new Map();
    for (const [w, ms] of duenos) if (ms.size === 1 && !porForma.has(w)) porPalabra.set(w, [...ms][0]);
    return { porForma, porPalabra };
  }

  // Mismas sustituciones en otro texto (nombre del archivo o datos del documento). Aquí sí se
  // sustituyen las palabras sueltas de un nombre en cualquier orden («Garcia_Lopez_Maria»), y las
  // seguidas de la misma persona se juntan en una sola marca.
  function sustituirEnTexto(texto, grupos, seleccion, marcas, paraArchivo) {
    const s = String(texto || "");
    const { porForma, porPalabra } = diccionarioDeTexto(grupos, seleccion, marcas);
    if (!s || (!porForma.size && !porPalabra.size)) return s;
    const nt = RG.normalizar(s);
    const tramos = [];
    D.buscarVarios(nt, porForma.keys(), (ini, fin, f) => tramos.push({ ini, fin, marca: porForma.get(f) }), s);
    const libre = (a, b) => !tramos.some(x => a < x.fin && b > x.ini);
    D.buscarVarios(nt, porPalabra.keys(), (ini, fin, w) => { if (libre(ini, fin)) tramos.push({ ini, fin, marca: porPalabra.get(w) }); }, s);
    tramos.sort((a, b) => a.ini - b.ini);
    const unidos = [];
    for (const x of tramos) {
      const previo = unidos[unidos.length - 1];
      if (previo && previo.marca === x.marca && /^[ _.,\-*]*$/.test(s.slice(previo.fin, x.ini))) previo.fin = x.fin;
      else unidos.push(Object.assign({}, x));
    }
    let salida = s;
    for (const x of unidos.reverse()) {
      const marca = paraArchivo ? x.marca.replace(/[[\]]/g, "").replace(/\s+/g, "_") : x.marca;
      salida = salida.slice(0, x.ini) + marca + salida.slice(x.fin);
    }
    return salida;
  }

  // ---------- Pendientes y resumen ----------
  const restos = (grupos, descartados) => grupos.filter(g => g.marcado && !(descartados && descartados.has(g.clave)));

  // Aviso previo: identificadores, contacto y cualquier persona que no sea un profesional
  function hayFuertes(grupos) {
    const porClave = new Map(grupos.map(x => [x.clave, x]));
    return grupos.some(g => TIPOS[g.tipo].fuerte || (g.tipo === "persona" && (raizDe(g, porClave).rol || "PERSONA") !== "PROFESIONAL"));
  }

  // «2 personas, 1 DNI, 3 teléfonos» (sin contar las partes de un nombre)
  function resumen(grupos) {
    const cuenta = new Map();
    for (const g of grupos) if (!g.padre) cuenta.set(g.tipo, (cuenta.get(g.tipo) || 0) + 1);
    return Object.keys(TIPOS).filter(k => cuenta.has(k)).map(k => {
      const n = cuenta.get(k);
      return `${n} ${n === 1 ? TIPOS[k].singular : TIPOS[k].plural}`;
    }).join(", ");
  }

  F2M.anonMarcas = {
    TIPOS, ROLES, CATEGORIAS, agrupar, detectar, diccionarioVacio, asignarMarcas, rolDe,
    aplicar, sustituirEnTexto, restos, hayFuertes, resumen
  };
  if (typeof module === "object" && module.exports) module.exports = F2M.anonMarcas;
})(typeof globalThis !== "undefined" ? globalThis : this);
