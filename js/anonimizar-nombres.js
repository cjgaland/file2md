// ============================================================
//  anonimizar-nombres.js — File2MD · listas para reconocer nombres
//
//  Todo en minúsculas y sin tildes (se compara con el texto normalizado).
//  - NOMBRES: nombres de pila frecuentes en España.
//  - APELLIDOS: apellidos frecuentes (sirven para dar por buena una
//    etiqueta poco específica, como «Nombre:» o «Sr.»).
//  - AMBIGUOS: nombres que también son palabras o lugares («Cruz Roja»,
//    «La Paz»): no se usan para encontrar nombres sin etiqueta.
//  - LUGARES: palabras que, delante de un nombre, indican un lugar o una
//    institución («Hospital Reina Sofía», «San Juan de Dios»).
//  - PARADA: palabras que nunca forman parte de un nombre y lo cortan.
// ============================================================
(function (raiz) {
  "use strict";

  const F2M = (raiz.F2M = raiz.F2M || {});
  const conjunto = texto => new Set(texto.trim().split(/\s+/));

  const NOMBRES = conjunto(`
    antonio jose manuel francisco juan david javier jesus daniel carlos miguel alejandro rafael pedro angel
    pablo sergio fernando jorge luis alberto alvaro adrian diego raul ivan enrique ramon ruben vicente oscar
    andres joaquin santiago victor eduardo mario roberto jaime marcos ignacio hugo alfonso jordi ricardo
    salvador guillermo gabriel emilio marc julio tomas gonzalo agustin felix cristian joan nicolas martin
    samuel ismael julian domingo sebastian cesar alfredo felipe hector lucas mariano gregorio rodrigo xavier
    arturo aitor lorenzo iker esteban joel alex albert mateo benito bernardo bartolome cristobal damian eloy
    elias ernesto eugenio federico fermin gerardo german gustavo hilario inigo isidro jacinto jeronimo
    leandro leonardo luciano manolo marcelino mauricio maximo moises nestor norberto octavio pascual paco
    patricio pepe placido ramiro raimundo rogelio roman saul severino teodoro valentin venancio aurelio
    bruno dario fabian gaspar ildefonso jonathan josue lazaro leon marcelo nacho pau pere quique rafa
    toni victoriano anselmo casimiro clemente constantino evaristo florencio fulgencio genaro horacio
    maria carmen ana isabel laura cristina marta lucia elena sara paula pilar dolores rosa sofia andrea
    raquel beatriz patricia nuria silvia teresa julia alba irene josefa francisca antonia mercedes
    concepcion rosario encarnacion rocio inmaculada ines nieves esther noelia miriam araceli remedios
    angeles consuelo soledad montserrat lourdes belen manuela juana eva monica sandra angela susana yolanda
    marina natalia claudia alicia veronica carla lorena rebeca clara victoria emilia aurora gloria olga
    vanesa amparo margarita luisa lidia sonia alejandra jessica daniela martina valeria carolina adriana
    ainhoa celia diana estefania fatima macarena maite marisol mireia nerea noemi purificacion ramona regina
    sheila tamara trinidad virginia catalina asuncion milagros begona blanca candela carlota guadalupe
    jimena leire lola marisa mar paloma reyes covadonga elisa estrella felisa gema herminia jacinta josefina
    juliana leonor lucrecia luz magdalena maribel otilia petra rafaela valentina vicenta yasmina zoe
    eugenia fernanda gabriela agustina aitana alma amaia ariadna aroa carina dulce esperanza eulalia
    filomena gracia hortensia ingrid iratxe itziar laia matilde maximina mila nora olivia pepa
    priscila rita salome sagrario socorro tania vega ximena yaiza
  `);

  const APELLIDOS = conjunto(`
    garcia rodriguez gonzalez fernandez lopez martinez sanchez perez gomez martin jimenez ruiz hernandez
    diaz moreno munoz alvarez romero alonso gutierrez navarro torres dominguez vazquez ramos gil ramirez
    serrano blanco molina morales suarez ortega delgado castro ortiz rubio marin sanz nunez iglesias medina
    garrido cortes castillo santos lozano guerrero cano prieto mendez cruz calvo gallego vidal leon marquez
    herrera pena flores cabrera campos vega fuentes carrasco diez caballero reyes nieto aguilar pascual
    santana herrero lorenzo montero hidalgo gimenez ibanez ferrer duran santiago benitez mora vicente
    vargas arias carmona crespo roman pastor soto saez velasco moya soler parra esteban bravo gallardo rojas
    pardo merino franco espinosa izquierdo lara rivas silva rivera casado arroyo redondo camacho rey vera
    otero luque galan montes rios sierra segura carrillo marcos marti soriano mendoza robles bernal vila
    valero toledo exposito heredia aranda varela benito luna jurado priego roldan cobos castilla moyano
    rueda pozo palma quesada moral polo salas peinado alcala aguilera rico villa valle ceballos chacon
    perea doval cabello osuna bueno lucena montilla baena cuenca mesa godoy rosales leal pacheco
    mateo miranda manzano caro avila beltran contreras zamora rincon cordoba barrios bermudez paredes
  `);

  const AMBIGUOS = conjunto(`
    rosa dolores cruz paz luz victoria esperanza consuelo remedios socorro amparo gracia soledad mercedes
    angeles milagros asuncion concepcion encarnacion inmaculada purificacion trinidad reyes sagrario salud
    estrella aurora gloria blanca mar nieves fatima guadalupe lourdes belen montserrat macarena covadonga
    regina salvador vega alma dulce leon pau
  `);

  const LUGARES = conjunto(`
    san santa santo sta sto virgen hospital hosp reina rey infanta infante principe princesa nuestra senora
    ntra calle c avenida avda av plaza pza paseo colegio ceip ies instituto centro residencia fundacion
    clinica parque barrio urbanizacion urb glorieta ronda camino carretera ctra puerta puente torre ermita
    iglesia parroquia catedral basilica convento monasterio universidad facultad escuela premio ley catedra
    sala pabellon edificio unidad servicio distrito zona area ags ugc consultorio cs policlinica sanatorio
    beato beata sor fray real salud
  `);

  const PARADA = conjunto(`
    fecha dni nie nif edad telefono tel tlf movil nhc historia sexo nombre apellidos apellido paciente
    nacimiento nacido nacida natural domicilio direccion calle avenida localidad provincia diagnostico
    motivo consulta medico medica doctor doctora fdo firmado sip nuhsa cp email correo informe servicio
    hospital centro unidad cama habitacion ingreso alta numero num no dr dra sr sra srta sres don dona dna
    d varon mujer hombre nino nina menor adulto femenino masculino anciano lactante el la los las un una
    este esta se con sin en por que director directora jefe jefa presidente gerente alcalde ilmo excmo
    atencion primaria urgencias universitario sanitario sanitaria salud distrito area junta andalucia
    consejeria general regional comarcal clinico materno infantil enfermero enfermera residente mir
    protocolo guia procedimiento anexo tabla figura capitulo version pagina tratamiento dosis pauta
    hoja registro alergias antecedentes exploracion juicio plan evolucion observaciones
  `);

  const PARTICULAS = new Set(["de", "del", "la", "las", "los", "da", "di", "van", "von"]);

  F2M.anonNombres = { NOMBRES, APELLIDOS, AMBIGUOS, LUGARES, PARADA, PARTICULAS };
  if (typeof module === "object" && module.exports) module.exports = F2M.anonNombres;
})(typeof globalThis !== "undefined" ? globalThis : this);
