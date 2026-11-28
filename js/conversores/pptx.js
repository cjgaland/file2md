// ============================================================
//  pptx.js — File2MD · PowerPoint (.pptx)
//  Una sección por diapositiva, en el orden real de la presentación.
// ============================================================
(function (raiz) {
  "use strict";
  const F2M = (raiz.F2M = raiz.F2M || {});
  F2M.conversores = F2M.conversores || {};
  const U = () => F2M.utilidades;

  const ERR_DANADO = "Este archivo .pptx está dañado o no es una presentación válida. Prueba a abrirlo en PowerPoint o Keynote y guardarlo de nuevo.";
  const ERR_CIFRADO = "Este archivo está protegido con contraseña o es un PowerPoint antiguo (.ppt). Quita la contraseña o guárdalo como .pptx y vuelve a intentarlo.";
  const TIPOS_TITULO = new Set(["title", "ctrTitle"]);
  const TIPOS_OMITIDOS = new Set(["dt", "ftr", "sldNum", "sldImg"]);
  const TIPOS_VINETAS = new Set(["body", "obj"]);
  const CUADRICULA_EMU = 91440; // 0,1 pulgadas: tolerancia para agrupar «misma fila»

  // ---------- Rutas y relaciones ----------
  function resolverRuta(base, destino) {
    if (destino.startsWith("/")) return destino.slice(1);
    const partes = base.split("/").slice(0, -1);
    for (const p of destino.split("/")) {
      if (p === "..") partes.pop(); else if (p && p !== ".") partes.push(p);
    }
    return partes.join("/");
  }

  async function leerRelaciones(zip, rutaPartes) {
    const ruta = rutaPartes.replace(/([^/]+)$/, "_rels/$1.rels");
    const texto = await zip.texto(ruta);
    const mapa = new Map();
    if (!texto) return mapa;
    for (const r of U().descendientes(U().parsearXML(texto), "Relationship")) {
      mapa.set(r.getAttribute("Id"), { destino: resolverRuta(rutaPartes, r.getAttribute("Target") || ""), tipo: r.getAttribute("Type") || "" });
    }
    return mapa;
  }

  // ---------- Texto de párrafos ----------
  function textoParrafo(p) {
    let out = "";
    for (const n of U().hijos(p)) {
      if (n.nodeName === "a:r") out += U().descendientes(n, "a:t").map(t => t.textContent).join("");
      else if (n.nodeName === "a:br") out += " ";
      else if (n.nodeName === "a:fld" && !/slidenum|datetime/i.test(n.getAttribute("type") || "")) out += n.textContent;
    }
    return out.replace(/\s+/g, " ").trim();
  }

  function parrafosDe(sp) {
    const cuerpo = U().hijos(sp).find(h => h.nodeName === "p:txBody");
    return cuerpo ? U().hijos(cuerpo).filter(h => h.nodeName === "a:p") : [];
  }

  function marcadorDe(sp) {
    const ph = U().descendientes(sp, "p:ph")[0];
    return ph ? { tipo: ph.getAttribute("type") || "obj" } : null;
  }

  function posicion(nodo) {
    const off = U().descendientes(nodo, "a:off")[0];
    if (!off) return null;
    return { x: Number(off.getAttribute("x")) || 0, y: Math.round((Number(off.getAttribute("y")) || 0) / CUADRICULA_EMU) };
  }

  // ---------- Elementos de una diapositiva ----------
  function lineasDeForma(sp, marcador) {
    const vinetas = marcador && TIPOS_VINETAS.has(marcador.tipo);
    const lineas = [];
    for (const p of parrafosDe(sp)) {
      const t = textoParrafo(p);
      if (!t) continue;
      const pPr = U().hijos(p).find(h => h.nodeName === "a:pPr");
      const nivel = Math.min(Number(pPr && pPr.getAttribute("lvl")) || 0, 6);
      const numerada = !!pPr && U().hijos(pPr).some(h => h.nodeName === "a:buAutoNum");
      const conVineta = !!pPr && U().hijos(pPr).some(h => h.nodeName === "a:buChar");
      const marca = numerada ? "1. " : vinetas || conVineta || nivel > 0 ? "- " : "";
      lineas.push("  ".repeat(marca ? nivel : 0) + marca + t);
    }
    return lineas;
  }

  function tablaDe(marco) {
    const filas = U().descendientes(marco, "a:tr").map(tr =>
      U().hijos(tr).filter(c => c.nodeName === "a:tc").map(c =>
        U().descendientes(c, "a:p").map(textoParrafo).filter(Boolean).join(" ")));
    return U().tablaMd(filas);
  }

  function elementosDe(arbol, titulo) {
    const out = [];
    for (const n of U().hijos(arbol)) {
      if (n.nodeName === "p:grpSp") { out.push(...elementosDe(n, titulo)); continue; }
      const pos = posicion(n);
      if (n.nodeName === "p:sp") {
        const m = marcadorDe(n);
        if (m && (TIPOS_TITULO.has(m.tipo) || TIPOS_OMITIDOS.has(m.tipo))) {
          if (TIPOS_TITULO.has(m.tipo)) titulo.push(parrafosDe(n).map(textoParrafo).filter(Boolean).join(" "));
          continue;
        }
        out.push({ pos, texto: lineasDeForma(n, m).join("\n") });
      } else if (n.nodeName === "p:graphicFrame" && U().descendientes(n, "a:tbl").length) {
        out.push({ pos, texto: tablaDe(n) });
      } else if (n.nodeName === "p:pic") {
        const d = (U().descendientes(n, "p:cNvPr")[0] || { getAttribute: () => "" }).getAttribute("descr");
        out.push({ pos, texto: d && d.trim() ? `[Imagen: ${d.trim()}]` : "" });
      }
    }
    return out;
  }

  // Orden de lectura por posición (arriba→abajo, izquierda→derecha) si todas las formas la traen
  function ordenar(elementos) {
    if (!elementos.every(e => e.pos)) return elementos;
    return elementos.slice().sort((a, b) => a.pos.y - b.pos.y || a.pos.x - b.pos.x);
  }

  async function notasDe(zip, rutaDiapo) {
    const rel = Array.from((await leerRelaciones(zip, rutaDiapo)).values()).find(r => /\/notesSlide$/.test(r.tipo));
    const texto = rel && (await zip.texto(rel.destino));
    if (!texto) return "";
    const arbol = U().descendientes(U().parsearXML(texto), "p:spTree")[0];
    if (!arbol) return "";
    return U().hijos(arbol).filter(n => n.nodeName === "p:sp" && (marcadorDe(n) || {}).tipo === "body")
      .map(n => parrafosDe(n).map(textoParrafo).filter(Boolean).join(" ")).filter(Boolean).join(" ");
  }

  async function convertirDiapositiva(zip, ruta, numero, conNotas) {
    const arbol = U().descendientes(U().parsearXML(await zip.texto(ruta)), "p:spTree")[0];
    const titulo = [];
    const elementos = arbol ? ordenar(elementosDe(arbol, titulo)) : [];
    const t = titulo.filter(Boolean).join(" ");
    const partes = [`## Diapositiva ${numero}${t ? ": " + t : ""}`, ...elementos.map(e => e.texto).filter(Boolean)];
    const notas = conNotas ? await notasDe(zip, ruta) : "";
    if (notas) partes.push(`> Notas: ${notas}`);
    return partes.join("\n\n");
  }

  // ---------- Conversión ----------
  async function abrir(bytes) {
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Error(ERR_CIFRADO);
    let zip;
    try { zip = U().abrirZip(bytes); } catch (e) { throw new Error(ERR_DANADO); }
    if (!zip.tiene("ppt/presentation.xml")) throw new Error(ERR_DANADO);
    return zip;
  }

  async function titulo(zip) {
    if (!zip.tiene("docProps/core.xml")) return undefined;
    const t = U().descendientes(U().parsearXML(await zip.texto("docProps/core.xml")), "dc:title")[0];
    return t && t.textContent.trim() ? t.textContent.trim() : undefined;
  }

  async function convertir(bytes, ctx) {
    const zip = await abrir(bytes);
    const pres = U().parsearXML(await zip.texto("ppt/presentation.xml"));
    const rels = await leerRelaciones(zip, "ppt/presentation.xml");
    const rutas = U().descendientes(pres, "p:sldId").map(s => rels.get(s.getAttribute("r:id"))).filter(Boolean).map(r => r.destino);
    if (!rutas.length) throw new Error("Esta presentación no tiene diapositivas que convertir.");
    const conNotas = !(ctx && ctx.opciones && ctx.opciones.notasOrador === false);
    const secciones = [];
    for (let i = 0; i < rutas.length; i++) {
      if (ctx && ctx.progreso) ctx.progreso(i / rutas.length, `Diapositiva ${i + 1} de ${rutas.length}`);
      if (!zip.tiene(rutas[i])) throw new Error(ERR_DANADO);
      secciones.push(await convertirDiapositiva(zip, rutas[i], i + 1, conNotas));
    }
    return { markdown: secciones.join("\n\n"), avisos: [], meta: { tipo: "PowerPoint (PPTX)", diapositivas: rutas.length, titulo: await titulo(zip) } };
  }

  F2M.conversores.pptx = { tipo: "PowerPoint (PPTX)", extensiones: ["pptx"], convertir };
  if (typeof module === "object" && module.exports) module.exports = F2M.conversores.pptx;
})(typeof globalThis !== "undefined" ? globalThis : this);
