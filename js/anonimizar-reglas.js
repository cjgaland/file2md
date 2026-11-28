// ============================================================
//  anonimizar-reglas.js — File2MD · patrones de datos personales
//
//  Adaptado del Anonimizador RGPD (motor de Word, mismo autor, MIT).
//  Cada patrón tiene tres grupos: (1) el borde anterior, (2) la etiqueta
//  que precede al dato, si la hay, y (3) el dato que se sustituye.
//  Así no hace falta «lookbehind», que Safari no admite hasta la 16.4.
//  Van de más específico a más genérico: un tramo ya reclamado no se
//  vuelve a marcar (un teléfono no sale también como nº de historia).
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  const R = (fuente, banderas) => new RegExp(fuente, banderas);
  const S = String.raw;

  // ---------- Normalización 1 carácter → 1 carácter (conserva posiciones) ----------
  function normalizar(texto) {
    const s = String(texto || "");
    let salida = "";
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c < 128) {
        if (c === 9 || c === 10 || c === 11 || c === 12 || c === 13) salida += " ";
        else salida += c >= 65 && c <= 90 ? String.fromCharCode(c + 32) : s[i];
        continue;
      }
      if (/\s/.test(s[i])) { salida += " "; continue; }
      salida += s[i].normalize("NFD")[0].toLowerCase()[0] || s[i];
    }
    return salida;
  }

  // Palabras normalizadas de un texto (sin signos)
  const palabras = texto => normalizar(texto).split(/[^\p{L}\d]+/u).filter(Boolean);

  // Clave de una etiqueta: «**Nº de historia:**» → «n de historia»
  const claveEtiqueta = texto => normalizar(texto).replace(/[ºª°]/g, "").replace(/[^\p{L}\d]+/gu, " ").trim();

  const luhn = valor => {
    const d = valor.replace(/\D/g, "");
    let suma = 0;
    for (let i = 0; i < d.length; i++) {
      let x = +d[d.length - 1 - i];
      if (i % 2) { x *= 2; if (x > 9) x -= 9; }
      suma += x;
    }
    return d.length >= 13 && suma % 10 === 0;
  };

  // ---------- Fechas ----------
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const MES = "(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)";
  const DIA = "(?:0?[1-9]|[12]\\d|3[01])";
  const MESN = "(?:0?[1-9]|1[0-2])";
  const FECHA_NUM = DIA + S`[\/\-.]` + MESN + S`[\/\-.](?:19|20)\d{2}`;
  const FECHA_CORTA = DIA + S`[\/\-.]` + MESN + S`[\/\-.](?:(?:19|20)\d{2}|\d{2})`;
  const FECHA_ISO = S`(?:19|20)\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])`;
  const FECHA_TXT = DIA + S`[ \t]+de[ \t]+` + MES + S`[ \t]+(?:de|del)[ \t]+(?:19|20)\d{2}`;

  // «3 de mayo de 1958», «03/05/58» o «1958-05-03» → «1958-05-03» (para unir la misma fecha)
  function fechaCanonica(valor) {
    const t = normalizar(valor).trim();
    let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/.exec(t);
    let d, mes, a;
    if (m) { [d, mes, a] = [m[1], m[2], m[3]]; }
    else {
      m = /^(\d{1,2})\s+de\s+(\p{L}+)\s+del?\s+(\d{4})$/u.exec(t);
      if (!m) return "";
      const n = MESES.indexOf(m[2] === "setiembre" ? "septiembre" : m[2]);
      if (n < 0) return "";
      [d, mes, a] = [m[1], String(n + 1), m[3]];
    }
    if (a.length === 2) a = (+a > 30 ? "19" : "20") + a;
    return `${a}-${mes.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }

  // ---------- Patrones ----------
  const B = S`(^|[^\p{L}\d])`;
  const SEP = S`[ \t:.\-#|*_]{0,12}`;
  const NUM = S`N(?:\.?[ºo°]|[uú]m(?:ero)?)\.?`;                  // Nº, N.º, Núm., Número
  const CODIGO = S`((?=[A-Za-z0-9\-\/]*\d)[A-Za-z0-9][A-Za-z0-9\-\/]{3,20})(?![\p{L}\d])`;

  // Letra de control del DNI y del NIE (sin etiqueta, solo se aceptan si cuadra: evita cifras clínicas)
  const LETRAS_DNI = "TRWAGMYFPDXBNJZSQVHLCKE";
  function letraValida(valor) {
    const v = valor.toUpperCase().replace(/[\s.\-]/g, "");
    let m = /^(\d{8})([A-Z])$/.exec(v);
    if (m) return LETRAS_DNI[+m[1] % 23] === m[2];
    m = /^([XYZ])(\d{7})([A-Z])$/.exec(v);
    return !!m && LETRAS_DNI[+("XYZ".indexOf(m[1]) + m[2]) % 23] === m[3];
  }
  const noEsFecha = v => !/^\d{1,4}[\/\-.]\d{1,2}([\/\-.]\d{1,4})?$/.test(v) && !/^(19|20)\d{2}$/.test(v);
  const enlaceDeVerificacion = url => /verific|csv=|cve=|codigo=|[?&][\w-]*=\d{8,}/i.test(url);
  const DNI = S`((?:\d{8}|\d{2}\.\d{3}\.\d{3})[ \-]?[A-HJ-NP-TV-Z])(?![\p{L}\d])`;
  const NIE = S`([XYZ][ \-]?\d{7}[ \-]?[A-Z])(?![\p{L}\d])`;

  const FUERTES = [
    { tipo: "email", re: R(S`(^|[^\p{L}\d._%+\-])()([\p{L}\d._%+\-]+@[\p{L}\d\-]+(?:\.[\p{L}\d\-]+)*\.\p{L}{2,})`, "giu") },
    { tipo: "enlace", re: R(S`(^|[\s(<\[|])()(https?:\/\/[^\s<>()\[\]|"]+)`, "giu"), filtro: enlaceDeVerificacion },
    { tipo: "csv", re: R(B + S`((?:CSV|C[oó]digo[ \t]+Seguro[ \t]+de[ \t]+Verificaci[oó]n|C[oó]d(?:igo)?\.?[ \t]+(?:de[ \t]+)?(?:verificaci[oó]n|validaci[oó]n))` + SEP + S`)((?=[A-Za-z0-9]*\d)[A-Za-z0-9]{10,40})(?![\p{L}\d])`, "giu") },
    { tipo: "iban", re: R(B + S`()(ES\d{2}(?:[ \-]?\d{4}){5})(?!\d)`, "giu") },
    { tipo: "tarjeta", re: R(S`(^|[^\d])()((?:\d{4}[ \-]?){3}\d{4})(?!\d)`, "gu"), filtro: luhn },
    { tipo: "nuhsa", re: R(B + S`()(AN[ \-]?\d{10})(?!\d)`, "giu") },
    { tipo: "nuhsa", re: R(B + S`((?:NUHSA|SIP)` + SEP + S`(?:` + NUM + S`[ \t:.\-#|*_]{0,6})?)((?:[A-Z]{2}[ \-]?)?\d{6,12})(?!\d)`, "giu") },
    { tipo: "tsi", re: R(B + S`((?:CIPA?(?:[- ]?SNS)?|C[oó]d(?:igo)?\.?[ \t]+SNS|TIS|TSI|CIC|(?:` + NUM + S`[ \t]*(?:de[ \t]+)?)?tarjeta[ \t]+sanitaria)` + SEP + S`)((?=[A-Za-z0-9]*\d)[A-Za-z0-9]{8,20})(?![\p{L}\d])`, "giu") },
    { tipo: "nhc", re: R(B + S`((?:NHC|N\.H\.C\.?|H\.C\.|HC(?=[ \t]*:)|H\.?ª(?:[ \t]+cl[ií]nica)?|Historia[ \t]+cl[ií]nica|` + NUM + S`[ \t]*(?:de[ \t]+)?historia(?:[ \t]+cl[ií]nica)?)(?:[ \t]*` + NUM + S`)?` + SEP + S`)` + CODIGO.replace("{3,20}", "{3,14}"), "giu") },
    { tipo: "referencia", re: R(B + S`((?:(?:` + NUM + S`|ID)[ \t]*(?:de[ \t]+(?:la[ \t]+|el[ \t]+)?)?(?:episodio|ingreso|petici[oó]n|muestra|solicitud|cita|informe|registro|expediente|caso|notificaci[oó]n|referencia)|episodio|petici[oó]n|muestra|expediente)` + SEP + S`)` + CODIGO, "giu"), filtro: noEsFecha },
    { tipo: "nss", re: R(B + S`((?:` + NUM + S`[ \t]*(?:de[ \t]+)?(?:la[ \t]+)?Seguridad[ \t]+Social|Seguridad[ \t]+Social|NUSS|NSS|N\.S\.S\.?|afiliaci[oó]n)` + SEP + S`)(\d(?:[ \/\-]?\d){9,11})(?!\d)`, "giu") },
    { tipo: "nss", re: R(S`(^|[^\d\/\-])()(\d{2}[ \/\-]\d{8,10}[ \/\-]\d{2})(?![\d\/\-])`, "gu") },
    { tipo: "colegiado", re: R(B + S`((?:colegiad[oa]|` + NUM + S`[ \t]*(?:de[ \t]+)?col(?:egiad[oa])?\.?|CNP)(?:[ \t]+` + NUM + S`)?` + SEP + S`)(\d{5,10})(?!\d)`, "giu") },
    { tipo: "dni", re: R(B + S`((?:DNI|NIF|D\.N\.I\.?|N\.I\.F\.?)` + SEP + S`)` + DNI, "giu") },
    { tipo: "nie", re: R(B + S`((?:NIE|N\.I\.E\.?)` + SEP + S`)` + NIE, "giu") },
    { tipo: "dni", re: R(S`(^|[^\p{L}\d.])()` + DNI, "giu"), filtro: letraValida },
    { tipo: "nie", re: R(B + S`()` + NIE, "giu"), filtro: letraValida },
    { tipo: "matricula", re: R(B + S`((?:[Mm]atr[ií]cula|MATR[IÍ]CULA)` + SEP + S`)([A-Z]{0,2}[ \-]?\d{4}[ \-]?[A-Z]{1,3})(?![\p{L}\d])`, "gu") },
    { tipo: "cama", re: R(B + S`((?:cama|hab(?:itaci[oó]n)?\.?|box)[ \t:.\-#|*_nº°]{1,12})((?=[A-Za-z0-9\-]*\d)[A-Za-z0-9][A-Za-z0-9\-]{0,7})(?![\p{L}\d])`, "giu") },
    { tipo: "fechaNac", re: R(B + S`((?:(?:fecha|fec\.?|f\.?)[ \t]*(?:de[ \t]+)?nac(?:imiento|\.)?|nacimiento|F\.?[ \t]?N\.?|nacid[oa][ \t]{1,3}(?:el[ \t]{1,3})?(?:d[ií]a[ \t]{1,3})?)` + SEP + S`)(` + FECHA_CORTA + "|" + FECHA_ISO + "|" + FECHA_TXT + S`)(?!\d)`, "giu") }
  ];

  const TELEFONO = { tipo: "tel", re: R(S`(^|[^\d.,+])()((?:(?:\+|00)34[ .\-]?)?[6789]\d{2}(?:[ .\-]?\d{3}[ .\-]?\d{3}|[ .\-]?\d{2}[ .\-]?\d{2}[ .\-]?\d{2}))(?!\d|[.,]\d)`, "gu") };

  const CALLE = { tipo: "direccion", re: R(B + S`()((?:[Cc]\/|Calle|Avda\.?|Avenida|Plaza|Pza\.?|Paseo|Camino|Ctra\.?|Carretera|Urb\.?|Urbanizaci[oó]n|Barriada|Bda\.)[ \t]+[^\n|;,()]{2,50}?,?[ \t]*(?:n[ºo°]\.?[ \t]*)?\d{1,4})(?![\p{L}\d])`, "gu") };

  // Código postal: con etiqueta, o tras una coma y antes de una localidad (prefijos 01-52; nunca antes de unidades)
  const UNIDADES = "Unidades|UI|U|Copias|C[eé]lulas|Plaquetas|Leucocitos|Hemat[ií]es|Part[ií]culas|Gotas|Comprimidos|Dosis|Mg|Ml";
  const POSTALES = [
    { tipo: "cp", re: R(B + S`((?:C\.P\.?|CP|[Cc][oó]digo[ \t]+postal)` + SEP + S`)(\d{5})(?!\d)`, "gu") },
    { tipo: "cp", re: R(S`(,)([ \t]*)((?:0[1-9]|[1-4]\d|5[0-2])\d{3})(?=[ \t]+(?!(?:` + UNIDADES + S`)(?!\p{L}))\p{Lu}\p{Ll}{2,})`, "gu") }
  ];

  const FECHAS = [
    { tipo: "fecha", re: R(S`(^|[^\d])()(` + FECHA_TXT + ")", "giu") },
    { tipo: "fecha", re: R(S`(^|[^\d\/\-.])()(` + FECHA_NUM + S`)(?![\d\/\-])`, "gu") },
    { tipo: "fecha", re: R(S`(^|[^\d])()(` + FECHA_ISO + S`)(?!\d)`, "gu") }
  ];

  // Datos indirectos (se proponen desmarcados): edad de 90 años o más
  const EDAD = { tipo: "edad", re: R(S`(^|[^\d])()((?:9\d|1[01]\d)[ \t]*a[ñn]os)(?!\p{L})`, "giu") };

  // Etiquetas buscadas en el texto normalizado; el valor se toma después (hasta el corte o como nombre)
  const ETQ = S`[ *_]{0,6}\.?[ *_]{0,6}:[ *_]{0,6}`;
  const RE_DOMICILIO = R(B + S`(domicilio|direccion(?: postal)?|residencia)` + ETQ, "gu");
  const RE_PROFESION = R(B + S`(profesion|ocupacion|actividad laboral)` + ETQ, "gu");
  const RE_LUGAR = R(B + S`(localidad|municipio|poblacion|natural de|vive en|reside en|residente en|procedente de)[ *_]{0,6}:?[ *_]{0,6}`, "gu");
  const RE_CENTRO = R(B + S`(consultorio(?: local)?(?: de)?|centro de salud(?: de)?|c\.s\.|ugc(?: de)?)[ ]{1,3}`, "gu");

  // ---------- Etiquetas (celdas, líneas «Etiqueta:» y «Etiqueta: valor») ----------
  const ETIQUETAS = new Map();
  const etiquetas = (lista, info) => { for (const e of lista.split("|")) ETIQUETAS.set(e, info); };
  etiquetas("paciente|nombre y apellidos|apellidos y nombre|nombre completo|nombre del paciente|nombre de la paciente|apellidos|apellido|primer apellido|segundo apellido", { tipo: "persona", rol: "PACIENTE" });
  etiquetas("nombre|usuario|usuaria", { tipo: "persona", rol: "PACIENTE", generica: true });
  etiquetas("medico|medica|medico responsable|medica responsable|facultativo|facultativa|firmante|firmado|firmado por|fdo|atendido por|atendida por|enfermero|enfermera|residente|mir|profesional responsable", { tipo: "persona", rol: "PROFESIONAL" });
  etiquetas("responsable|profesional", { tipo: "persona", rol: "PROFESIONAL", generica: true });
  etiquetas("madre|padre|hijo|hija|conyuge|esposo|esposa|hermano|hermana|familiar|tutor|tutora|tutor legal|representante|representante legal|acompanante|persona de contacto", { tipo: "persona", rol: "FAMILIAR" });
  etiquetas("contacto", { tipo: "persona", rol: "FAMILIAR", generica: true });
  etiquetas("titular|solicitante|interesado|interesada|remitente|destinatario|destinataria|testigo", { tipo: "persona", rol: "PERSONA" });
  etiquetas("dni|nif|nie|dni nie|documento de identidad|n documento|pasaporte", { tipo: "dni" });
  etiquetas("nuhsa|sip", { tipo: "nuhsa" });
  etiquetas("tarjeta sanitaria|n tarjeta sanitaria|numero de tarjeta sanitaria|cip|cipa|cip sns|tis|tsi|cic", { tipo: "tsi" });
  etiquetas("episodio|n episodio|n de episodio|peticion|n peticion|n de peticion|muestra|expediente|n de expediente|n de cita|n de informe", { tipo: "referencia" });
  etiquetas("cama|habitacion|hab|box", { tipo: "cama" });
  etiquetas("csv|codigo seguro de verificacion", { tipo: "csv" });
  etiquetas("nhc|historia|n historia|n de historia|historia clinica|numero de historia|n historia clinica|hc|h", { tipo: "nhc" });
  etiquetas("nss|nuss|seguridad social|n seguridad social|n de la seguridad social|n afiliacion", { tipo: "nss" });
  etiquetas("telefono|telefonos|tel|tlf|tfno|telf|movil|telefono movil|telefono de contacto", { tipo: "tel" });
  etiquetas("email|e mail|correo|correo electronico", { tipo: "email" });
  etiquetas("domicilio|direccion|direccion postal|residencia", { tipo: "direccion" });
  etiquetas("fecha de nacimiento|fecha nacimiento|fecha nac|fec nac|f nacimiento|f nac|f de nac|fnac|nacimiento|fn|f n", { tipo: "fechaNac" });
  etiquetas("profesion|ocupacion", { tipo: "profesion" });
  etiquetas("localidad|municipio|poblacion", { tipo: "lugar" });
  // Cabeceras habituales que no son datos personales: ayudan a reconocer una tabla de listado
  etiquetas("edad|sexo|genero|servicio|unidad|diagnostico|diagnosticos|motivo|motivo de consulta|observaciones|fecha|fecha de ingreso|fecha de alta|ingreso|alta|dosis|via|pauta|presentacion|indicacion|farmaco|medicamento|principio activo|frecuencia|duracion|codigo|cie|procedimiento|estado|resultado|valor|unidades|numero|orden|total|provincia|centro|hospital|especialidad|categoria|turno|horario|prioridad|nivel|tipo|descripcion|comentarios|notas", { tipo: null });

  const etiquetaDe = texto => (String(texto).length <= 40 ? ETIQUETAS.get(claveEtiqueta(texto)) : undefined);

  // «Paciente: María…» en el texto normalizado (solo etiquetas de persona)
  const ALTERNATIVAS = [...ETIQUETAS].filter(([, i]) => i.tipo === "persona").map(([k]) => k)
    .sort((a, b) => b.length - a.length).map(k => k.split(" ").join("[ ]+")).join("|");
  const RE_ETIQUETA = R(B + "(" + ALTERNATIVAS + S`)[ *_]{0,6}\.?[ *_]{0,6}:[ *_]{0,6}`, "gu");

  // Tratamientos delante de un nombre («Dra. Torres», «Dña. Lucía»). plausible = exige un nombre conocido
  const RE_TITULO = R(B + S`(Dr\.?|Dra\.?|Doctora?|Fdo\.?|Firmado|Don|Doña|Dña\.?|D\.ª|Dª|D\.|Sr\.?|Sra\.?|Srta\.?|Paciente)[ \t]+`, "giu");
  function infoTitulo(titulo) {
    const t = claveEtiqueta(titulo);
    if (/^(dr|dra|doctor|doctora|fdo|firmado)$/.test(t)) return { rol: "PROFESIONAL" };
    if (/^(don|dona|dna|d)$/.test(t) && !/^d\.?$/i.test(titulo)) return { rol: "PERSONA" };
    if (t === "paciente") return { rol: "PACIENTE", plausible: true };
    return { rol: "PERSONA", plausible: true };
  }

  F2M.anonReglas = {
    normalizar, palabras, claveEtiqueta, fechaCanonica, etiquetaDe,
    FUERTES, TELEFONO, CALLE, POSTALES, FECHAS, EDAD, RE_DOMICILIO, RE_PROFESION, RE_LUGAR, RE_CENTRO,
    RE_ETIQUETA, RE_TITULO, infoTitulo, ETIQUETAS, letraValida
  };
  if (typeof module === "object" && module.exports) module.exports = F2M.anonReglas;
})(typeof globalThis !== "undefined" ? globalThis : this);
