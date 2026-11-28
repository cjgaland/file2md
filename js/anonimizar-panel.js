// ============================================================
//  anonimizar-panel.js — File2MD · anonimización en el panel «Para Claude»
//
//  - Aviso con lo que se ha encontrado y botón «Revisar y anonimizar».
//  - Tras aplicar: cuántos datos se han sustituido, «Deshacer» y aviso si
//    quedan datos nuevos (por ejemplo, tras editar el texto).
//  - Antes de copiar, descargar o compartir un documento con identificadores,
//    datos de contacto o nombres (salvo de profesionales) sin revisar, pregunta;
//    no vuelve a preguntar por ese mismo texto, sí si se edita.
//  Lo que se aplica es una seudonimización: el texto sigue siendo dato personal.
//  Privacidad: todo vive en memoria (WeakMap por documento y diccionario de
//  marcas de la sesión). Nada se guarda en el navegador ni sale del equipo.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  const M = () => F2M.anonMarcas;
  const $ = id => document.getElementById(id);

  let diccionario = null;              // marcas de la sesión (se vacía con «Vaciar lista»)
  const porDocumento = new WeakMap();  // item → { pila, descartados, terminos, avisoMd, tras, sustituidos }
  const cache = new WeakMap();         // item → { md, terminos, grupos }
  let api = null;                      // { activo(), actualizar(item, cambios), seleccionar(id), avisar(texto) }

  const listo = item => !!item && item.estado === "hecho";

  function estadoDe(item) {
    if (!porDocumento.has(item)) porDocumento.set(item, { pila: [], descartados: new Set(), terminos: [], avisoMd: null, tras: "", sustituidos: 0 });
    return porDocumento.get(item);
  }

  function gruposDe(item) {
    const st = estadoDe(item);
    const previo = cache.get(item);
    if (previo && previo.md === item.markdown && previo.terminos === st.terminos) return previo.grupos;
    const grupos = M().detectar(item.markdown, { terminos: st.terminos });
    cache.set(item, { md: item.markdown, terminos: st.terminos, grupos });
    return grupos;
  }

  const pendientes = item => M().restos(gruposDe(item), estadoDe(item).descartados);
  const sinCabecera = md => String(md || "").replace(/^---\n[\s\S]*?\n---\n+/, "");

  // ---------- Revisar y aplicar ----------
  function abrir(item) {
    if (!listo(item)) return;
    const st = estadoDe(item);
    const grupos = gruposDe(item);
    F2M.anonRevision.abrir({
      nombreDoc: item.nombre,
      grupos,
      marcas: M().asignarMarcas(diccionario, grupos).marcas,
      marcados: grupos.map(g => [g.clave, g.marcado && !st.descartados.has(g.clave)]),
      alAnadir: (texto, rol) => {
        st.terminos = st.terminos.concat([{ texto, rol }]);
        const nuevos = gruposDe(item);
        return { grupos: nuevos, marcas: M().asignarMarcas(diccionario, nuevos).marcas };
      },
      alAplicar: seleccion => aplicar(item, seleccion)
    });
  }

  function aplicar(item, seleccion) {
    const st = estadoDe(item);
    const grupos = gruposDe(item);
    const { dic, marcas } = M().asignarMarcas(diccionario, grupos);
    const r = M().aplicar(item.markdown, grupos, seleccion, marcas);
    diccionario = dic;
    const datosDoc = {};
    for (const [k, v] of Object.entries(item.datosDoc || {})) datosDoc[k] = M().sustituirEnTexto(v, grupos, seleccion, marcas, false);
    st.pila = st.pila.concat([{ markdown: item.markdown, nombre: item.nombre, datosDoc: item.datosDoc, editado: item.editado, sustituidos: st.sustituidos }]);
    st.descartados = new Set(grupos.filter(g => !seleccion.has(g.clave)).map(g => g.clave));
    st.sustituidos += r.sustituciones;
    st.avisoMd = null;
    st.tras = r.markdown;
    api.actualizar(item, {
      markdown: r.markdown, nombre: M().sustituirEnTexto(item.nombre, grupos, seleccion, marcas, true),
      datosDoc, editado: true, guardado: false
    });
    api.avisar(`${r.sustituciones} ${r.sustituciones === 1 ? "aparición sustituida" : "apariciones sustituidas"} por marcas. Lee el texto entero antes de subirlo.`);
  }

  function deshacer(item) {
    const st = estadoDe(item);
    const previo = st.pila[st.pila.length - 1];
    if (!previo) return;
    // Los «Datos del documento» cambian la cabecera: solo cuentan los cambios del texto
    if (sinCabecera(item.markdown) !== sinCabecera(st.tras) && !window.confirm("Has cambiado el texto después de anonimizarlo. Si deshaces, se perderán esos cambios. ¿Deshacer igualmente?")) return;
    st.pila = st.pila.slice(0, -1);
    st.tras = previo.markdown;
    st.sustituidos = previo.sustituidos;
    st.descartados = new Set();
    api.actualizar(item, { markdown: previo.markdown, nombre: previo.nombre, datosDoc: previo.datosDoc, editado: previo.editado, guardado: false });
    api.avisar("Anonimización deshecha.");
  }

  // ---------- Panel ----------
  function aviso(clase, texto, boton, accion) {
    const caja = document.createElement("div");
    caja.className = "aviso anon-aviso" + (clase ? " " + clase : "");
    const p = document.createElement("p");
    p.textContent = texto;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "boton boton-pequeno boton-secundario";
    b.textContent = boton;
    b.addEventListener("click", accion);
    caja.append(p, b);
    return caja;
  }

  function pintarEstado(item) {
    const caja = $("anon-estado");
    if (!listo(item)) { caja.hidden = true; caja.replaceChildren(); return; }
    const st = estadoDe(item);
    // Si se ha vuelto a convertir, la anonimización anterior ya no está en el texto
    if (st.pila.length && !item.editado) Object.assign(st, { pila: [], tras: "", sustituidos: 0, descartados: new Set() });
    const quedan = pendientes(item);
    const hijos = [];
    if (st.pila.length) {
      const n = st.sustituidos;
      hijos.push(aviso("ok", `Datos sustituidos por marcas (seudonimización): ${n} ${n === 1 ? "aparición" : "apariciones"}. Lee el texto entero antes de subirlo.`, "Deshacer", () => deshacer(item)));
    }
    if (quedan.length) {
      const texto = (st.pila.length ? "Quedan posibles datos personales: " : "Posibles datos personales: ") + M().resumen(quedan) + ". Si son de pacientes, sustitúyelos por marcas antes de subirlos a Claude.";
      hijos.push(aviso("", texto, "Revisar y anonimizar", () => abrir(item)));
    }
    caja.replaceChildren(...hijos);
    caja.hidden = !hijos.length;
  }

  // ---------- Aviso antes de enviar ----------
  let preguntaEnCurso = null;          // un doble clic no abre el aviso dos veces

  function preguntar(conDatos) {
    if (preguntaEnCurso) return preguntaEnCurso;
    preguntaEnCurso = new Promise(resolver => {
      const dlg = $("dlg-aviso-datos"), seguir = $("aviso-datos-seguir"), revisar = $("aviso-datos-revisar");
      const quedan = conDatos.map(pendientes).reduce((a, b) => a.concat(b), []);
      $("aviso-datos-texto").textContent = (conDatos.length === 1 ? `«${conDatos[0].nombre}» contiene ` : `${conDatos.length} documentos contienen `)
        + `datos personales (${M().resumen(quedan)}). Si son de pacientes, sustitúyelos por marcas antes de subirlos a Claude.`;
      const alSeguir = () => fin("seguir"), alRevisar = () => fin("revisar"), alCerrar = () => fin("cancelar");
      function fin(valor) {
        seguir.removeEventListener("click", alSeguir);
        revisar.removeEventListener("click", alRevisar);
        dlg.removeEventListener("close", alCerrar);
        if (dlg.open) dlg.close();
        preguntaEnCurso = null;
        resolver(valor);
      }
      seguir.addEventListener("click", alSeguir);
      revisar.addEventListener("click", alRevisar);
      dlg.addEventListener("close", alCerrar);
      dlg.showModal();
      revisar.focus();
    });
    return preguntaEnCurso;
  }

  // true si se puede seguir con la copia o la descarga
  async function antesDeEnviar(items) {
    const conDatos = items.filter(it => listo(it) && estadoDe(it).avisoMd !== it.markdown && M().hayFuertes(pendientes(it)));
    if (!conDatos.length) return true;
    const respuesta = await preguntar(conDatos);
    if (respuesta === "seguir") {
      for (const it of conDatos) estadoDe(it).avisoMd = it.markdown;
      return true;
    }
    if (respuesta === "revisar") { api.seleccionar(conDatos[0].id); abrir(conDatos[0]); }
    return false;
  }

  function olvidar() { diccionario = M().diccionarioVacio(); }

  function iniciar(opciones) {
    api = opciones;
    olvidar();
    F2M.anonRevision.iniciar();
    $("btn-anonimizar").addEventListener("click", () => abrir(api.activo()));
  }

  F2M.anonPanel = { iniciar, pintarEstado, antesDeEnviar, abrir, deshacer, olvidar };
})(typeof globalThis !== "undefined" ? globalThis : this);
