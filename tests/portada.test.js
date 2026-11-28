// Pruebas de la preferencia «portada vista» de js/datos.js
const test = require("node:test");
const assert = require("node:assert/strict");

function cargarDatos(almacen) {
  globalThis.localStorage = almacen;
  delete require.cache[require.resolve("../js/datos.js")];
  return require("../js/datos.js");
}

function almacenFalso() {
  const m = new Map();
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    _m: m
  };
}

test("leerPortadaVista devuelve null si nunca se ha visto", () => {
  const datos = cargarDatos(almacenFalso());
  assert.equal(datos.leerPortadaVista(), null);
});

test("guardarPortadaVista guarda \"1\" en la clave file2md-portada-vista", () => {
  const al = almacenFalso();
  const datos = cargarDatos(al);
  assert.equal(datos.guardarPortadaVista(), true);
  assert.equal(al._m.get("file2md-portada-vista"), "1");
  assert.equal(datos.leerPortadaVista(), "1");
});

test("si localStorage falla, no lanza error", () => {
  const roto = {
    getItem() { throw new Error("bloqueado"); },
    setItem() { throw new Error("bloqueado"); }
  };
  const datos = cargarDatos(roto);
  assert.equal(datos.leerPortadaVista(), null);
  assert.equal(datos.guardarPortadaVista(), false);
});
