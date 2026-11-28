// ============================================================
//  portada.js — File2MD · pantalla de bienvenida a pantalla completa
//
//  API: F2M.portada = { iniciar({ alEmpezar, alVerEjemplo }), mostrar(), ocultar(), estaVisible() }
//  El DOM se crea aquí (solo con cadenas constantes de la app, nunca con
//  datos externos) y los estilos viven en css/portada.css (CSP sin «style»).
//  Se muestra sola la primera vez (F2M.datos.leerPortadaVista() !== "1").
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});

  // Ilustración: hoja PDF desordenada → transformación → hoja Markdown limpia.
  // Los colores salen de clases de portada.css (válidas en claro y oscuro).
  const ILUSTRACION = [
    '<svg class="portada-ilustracion" viewBox="0 0 580 400" role="img" ',
    'aria-label="Una hoja de PDF con columnas mezcladas, cabecera y pie se convierte en un documento Markdown limpio con título, lista y tabla.">',
    // Hoja PDF
    '<g transform="rotate(-3 110 200)">',
    '<rect class="p-hoja" x="10" y="30" width="200" height="320" rx="6"/>',
    '<rect class="p-gris-claro" x="24" y="44" width="110" height="8" rx="4"/>',
    '<rect class="p-gris-claro" x="150" y="44" width="46" height="8" rx="4"/>',
    '<line class="p-regla" x1="24" y1="62" x2="196" y2="62"/>',
    '<g class="p-gris">',
    '<rect x="24" y="76" width="76" height="7" rx="3.5"/><rect x="24" y="92" width="68" height="7" rx="3.5"/>',
    '<rect x="24" y="108" width="78" height="7" rx="3.5"/><rect x="24" y="124" width="52" height="7" rx="3.5"/>',
    '<rect x="24" y="140" width="74" height="7" rx="3.5"/><rect x="24" y="156" width="70" height="7" rx="3.5"/>',
    '<rect x="24" y="172" width="76" height="7" rx="3.5"/><rect x="24" y="188" width="46" height="7" rx="3.5"/>',
    '<rect x="116" y="76" width="74" height="7" rx="3.5"/><rect x="116" y="92" width="78" height="7" rx="3.5"/>',
    '<rect x="116" y="108" width="60" height="7" rx="3.5"/><rect x="116" y="124" width="76" height="7" rx="3.5"/>',
    '<rect x="116" y="156" width="72" height="7" rx="3.5"/><rect x="116" y="172" width="64" height="7" rx="3.5"/>',
    '<rect x="116" y="188" width="78" height="7" rx="3.5"/>',
    '<rect x="70" y="212" width="84" height="7" rx="3.5" transform="rotate(5 112 215)"/>',
    '<rect x="24" y="232" width="150" height="7" rx="3.5" transform="rotate(-3 100 235)"/>',
    '<rect x="24" y="252" width="168" height="7" rx="3.5"/><rect x="24" y="268" width="112" height="7" rx="3.5"/>',
    '</g>',
    '<text class="p-marca" x="110" y="190" text-anchor="middle" transform="rotate(-24 110 190)">BORRADOR</text>',
    '<line class="p-regla" x1="24" y1="318" x2="196" y2="318"/>',
    '<text class="p-pie" x="110" y="336" text-anchor="middle">Página 3 de 12</text>',
    '</g>',
    '<text class="p-rotulo" x="110" y="386" text-anchor="middle">PDF</text>',
    // Transformación
    '<g class="p-flecha">',
    '<circle class="p-disco" cx="290" cy="190" r="34"/>',
    '<text class="p-md" x="290" y="199" text-anchor="middle">M↓</text>',
    '<path class="p-trazo" d="M236 190h12M332 190h12M338 182l8 8-8 8" fill="none"/>',
    '<path class="p-trazo p-chispa" d="M290 138v-10M262 148l-7-7M318 148l7-7" fill="none"/>',
    '</g>',
    // Hoja Markdown
    '<rect class="p-hoja p-hoja-md" x="370" y="30" width="200" height="320" rx="6"/>',
    '<text class="p-mono p-h1" x="386" y="68">',
    '<tspan class="p-sig"># </tspan>Guía de sepsis</text>',
    '<text class="p-mono p-h2" x="386" y="104"><tspan class="p-sig">## </tspan>Tratamiento</text>',
    '<text class="p-mono p-li" x="386" y="136"><tspan class="p-sig">- </tspan>Lactato &lt; 2 mmol/L</text>',
    '<text class="p-mono p-li" x="386" y="160"><tspan class="p-sig">- </tspan>Antibiótico en 1 h</text>',
    '<text class="p-mono p-li" x="386" y="184"><tspan class="p-sig">- </tspan>Cultivos antes</text>',
    '<text class="p-mono p-tb" x="386" y="222">| Fármaco | Dosis |</text>',
    '<text class="p-mono p-tb p-sig" x="386" y="240">|---------|-------|</text>',
    '<text class="p-mono p-tb" x="386" y="258">| Cefotaxima | 2 g |</text>',
    '<text class="p-mono p-tb" x="386" y="276">| Meropenem | 1 g |</text>',
    '<rect class="p-verde" x="386" y="302" width="168" height="26" rx="13"/>',
    '<text class="p-mono p-ok" x="470" y="319" text-anchor="middle">limpio · 80 % menos</text>',
    '<text class="p-rotulo" x="470" y="386" text-anchor="middle">Markdown</text>',
    '</svg>'
  ].join("");

  const ICONO_AHORRO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18V9m6 9V5m6 13v-7M3 21h18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M15 6l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ICONO_LECTURA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ICONO_PRIVADO = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';

  const PLANTILLA =
    '<div class="portada-contenido">' +
      '<div class="portada-texto">' +
        '<img class="portada-icono" src="img/iconos/icono.svg" alt="" width="64" height="64">' +
        '<h1 class="portada-titulo" id="portada-titulo">File2MD</h1>' +
        '<p class="portada-lema">Tus documentos, en el idioma que Claude lee mejor</p>' +
        '<p class="portada-parrafo" id="portada-desc">Convierte PDF, Word, Google Docs, PowerPoint, Excel y fotos a Markdown limpio para los Proyectos de Claude.</p>' +
        '<ul class="portada-ventajas">' +
          '<li><span class="portada-num">' + ICONO_AHORRO + '</span><span><strong>Hasta un 80 % menos de tokens</strong> que el mismo contenido en PDF.</span></li>' +
          '<li><span class="portada-num">' + ICONO_LECTURA + '</span><span><strong>Sin errores de lectura:</strong> ni columnas mezcladas, ni encabezados ni pies colados.</span></li>' +
          '<li><span class="portada-num">' + ICONO_PRIVADO + '</span><span><strong>Privado:</strong> todo ocurre en tu dispositivo y no se sube nada.</span></li>' +
        '</ul>' +
        '<div class="portada-botones">' +
          '<button type="button" class="boton portada-boton" data-portada="empezar">Empezar</button>' +
          '<button type="button" class="boton boton-secundario portada-boton" data-portada="ejemplo">Ver un ejemplo</button>' +
        '</div>' +
        '<p class="portada-firma">Creada por Carlos J. Galán Doval</p>' +
      '</div>' +
      '<div class="portada-arte">' + ILUSTRACION + '</div>' +
    '</div>';

  let capa = null;
  let anterior = null;
  let acciones = { alEmpezar: null, alVerEjemplo: null };

  const estaVisible = () => !!capa && !capa.hidden;

  function enfocables() {
    return Array.from(capa.querySelectorAll("button, a[href]")).filter(el => !el.disabled);
  }

  // La versión se toma de version.js para que la portada nunca se quede atrasada
  function ponerVersion() {
    const firma = capa && capa.querySelector(".portada-firma");
    const v = F2M.version && F2M.version.VERSION;
    if (firma && v) firma.textContent = `Creada por Carlos J. Galán Doval · v${v}`;
  }

  function mostrar() {
    if (!capa || estaVisible()) return;
    ponerVersion();
    anterior = document.activeElement;
    capa.hidden = false;
    capa.scrollTop = 0;
    const empezar = capa.querySelector('[data-portada="empezar"]');
    if (empezar) empezar.focus({ preventScroll: true });
  }

  function ocultar() {
    if (!estaVisible()) return;
    capa.hidden = true;
    if (anterior && typeof anterior.focus === "function" && document.contains(anterior)) {
      anterior.focus({ preventScroll: true });
    }
    anterior = null;
  }

  // Cierra la portada, recuerda que ya se vio y avisa a la app
  function cerrar(accion) {
    ocultar();
    if (F2M.datos && F2M.datos.guardarPortadaVista) F2M.datos.guardarPortadaVista();
    if (typeof accion === "function") accion();
  }

  function alPulsarTecla(ev) {
    if (!estaVisible()) return;
    if (ev.key === "Escape") {
      ev.preventDefault();
      cerrar(acciones.alEmpezar);
      return;
    }
    if (ev.key !== "Tab") return;
    const lista = enfocables();
    if (!lista.length) return;
    const primero = lista[0];
    const ultimo = lista[lista.length - 1];
    if (!capa.contains(document.activeElement)) {
      ev.preventDefault();
      primero.focus();
    } else if (ev.shiftKey && document.activeElement === primero) {
      ev.preventDefault();
      ultimo.focus();
    } else if (!ev.shiftKey && document.activeElement === ultimo) {
      ev.preventDefault();
      primero.focus();
    }
  }

  function iniciar(opciones) {
    if (capa) return;
    acciones = Object.assign({ alEmpezar: null, alVerEjemplo: null }, opciones);
    capa = document.createElement("div");
    capa.className = "portada";
    capa.id = "portada";
    capa.setAttribute("role", "dialog");
    capa.setAttribute("aria-modal", "true");
    capa.setAttribute("aria-labelledby", "portada-titulo");
    capa.setAttribute("aria-describedby", "portada-desc");
    capa.hidden = true;
    capa.innerHTML = PLANTILLA; // cadena constante de la app, sin datos externos
    document.body.appendChild(capa);

    capa.addEventListener("click", ev => {
      const boton = ev.target.closest("[data-portada]");
      if (!boton) return;
      cerrar(boton.dataset.portada === "ejemplo" ? acciones.alVerEjemplo : acciones.alEmpezar);
    });
    document.addEventListener("keydown", alPulsarTecla);

    const vista = F2M.datos && F2M.datos.leerPortadaVista ? F2M.datos.leerPortadaVista() : null;
    if (vista !== "1") mostrar();
  }

  F2M.portada = { iniciar, mostrar, ocultar, estaVisible };
})(typeof globalThis !== "undefined" ? globalThis : this);
