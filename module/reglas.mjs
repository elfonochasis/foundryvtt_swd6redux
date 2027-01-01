import { t as tr, registraDatos } from "./i18n.mjs";
/**
 * Reglas del manual como funciones puras: no tocan Foundry y se prueban solas (tools/prueba.mjs).
 * Los códigos de dados se manejan en puntos: 1D = 3 puntos.
 */

export const ATRIBUTOS = {
  con: "Conocimiento", des: "Destreza", for: "Fortaleza", mec: "Mecánica", per: "Percepción", tec: "Técnica"
};
export const FUERZA = { controlar: "Controlar", sentir: "Sentir", alterar: "Alterar" };

/** "4D+2" → 14. Admite "-1D", "+2", "0D+1" y vacío. */
export function puntos(codigo) {
  const m = /^\s*([+-])?\s*(?:(\d+)\s*[dD])?\s*(?:\+?\s*(\d+))?\s*$/.exec(String(codigo ?? ""));
  if (!m) return 0;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2] ?? 0) * 3 + Number(m[3] ?? 0));
}
export const esCodigo = c => /^\s*[+-]?\s*(\d+\s*[dD](\s*\+\s*\d+)?|\d+)?\s*$/.test(String(c ?? ""));

/** 14 → "4D+2" */
export function codigo(p) {
  const a = Math.abs(p), d = Math.floor(a / 3), r = a % 3;
  return `${p < 0 ? "-" : ""}${d}D${r ? `+${r}` : ""}`;
}
export const conSigno = p => (p < 0 ? codigo(p) : `+${codigo(p)}`);

export const DIFICULTADES = {
  muyfacil: { label: "Muy Fácil", min: 1, max: 5, dados: 1 },
  facil: { label: "Fácil", min: 6, max: 10, dados: 2 },
  moderada: { label: "Moderada", min: 11, max: 15, dados: 4 },
  dificil: { label: "Difícil", min: 16, max: 20, dados: 6 },
  muydificil: { label: "Muy Difícil", min: 21, max: 30, dados: 8 },
  heroica: { label: "Heroica", min: 31, max: 39, dados: 9 }
};
export const NIVELES = Object.keys(DIFICULTADES);
export const nivelPorNombre = n => NIVELES.find(k => DIFICULTADES[k].label === n) ?? "";

/** Sube o baja niveles. Por encima de Heroica, cada nivel suma 10. */
export function subirNivel(nivel, pasos) {
  const i = NIVELES.indexOf(nivel) + pasos;
  if (i < 0) return { nivel: NIVELES[0], extra: 0 };
  if (i >= NIVELES.length) return { nivel: "heroica", extra: (i - NIVELES.length + 1) * 10 };
  return { nivel: NIVELES[i], extra: 0 };
}
export function numeroDe(nivel, criterio = "medio") {
  const d = DIFICULTADES[nivel];
  if (!d) return null;
  if (nivel === "heroica") return d.min;
  return criterio === "alto" ? d.max : criterio === "bajo" ? d.min : Math.round((d.min + d.max) / 2);
}

export const ESCALAS = {
  personaje: { label: "Personaje", mod: 0 }, deslizador: { label: "Deslizador", mod: 6 },
  caminante: { label: "Caminante", mod: 12 }, caza: { label: "Caza espacial", mod: 18 },
  capital: { label: "Nave capital", mod: 36 }, estrella: { label: "Estrella de la Muerte", mod: 72 }
};
/** Modificador ajustado: diferencia entre escalas (pág. 99). */
export function escala(atacante, objetivo) {
  const dif = ESCALAS[atacante].mod - ESCALAS[objetivo].mod;
  return dif <= 0 ? { ataque: -dif, resistir: -dif, esquivar: 0, dano: 0 } : { ataque: 0, resistir: 0, esquivar: dif, dano: dif };
}

/** Nivel de dificultad por alcance (pág. 93). */
export function alcance(rango, distancia) {
  if (!rango?.largo) return null;
  if (distancia > rango.largo) return { id: "fuera", label: tr("swd6redux.UI.FueraDeAlcance"), nivel: "" };
  if (distancia < rango.min) return { id: "quemarropa", label: tr("swd6redux.UI.Quemarropa"), nivel: "muyfacil" };
  if (distancia <= rango.corto) return { id: "corto", label: tr("swd6redux.UI.Corto"), nivel: "facil" };
  if (distancia <= rango.medio) return { id: "medio", label: tr("swd6redux.UI.Medio"), nivel: "moderada" };
  return { id: "largo", label: tr("swd6redux.UI.Largo"), nivel: "dificil" };
}
export const ALCANCES = {
  quemarropa: { label: "Quemarropa", nivel: "muyfacil" }, corto: { label: "Corto", nivel: "facil" },
  medio: { label: "Medio", nivel: "moderada" }, largo: { label: "Largo", nivel: "dificil" }
};

export const COBERTURA = { "": ["Sin cobertura", 0], cuarto: ["1/4 de cobertura", 3], medio: ["1/2 de cobertura", 6], tres: ["3/4 de cobertura", 12] };
export const VISIBILIDAD = {
  "": ["Buena visibilidad", 0], humo1: ["Humo ligero", 3], humo2: ["Humo espeso", 6], humo3: ["Humo muy espeso", 12],
  escasa: ["Luz escasa", 3], luna: ["Luz de luna llena", 6], oscuridad: ["Completa oscuridad", 12]
};
export const SITUACION = {
  "": ["Situación normal", 0], gbaja: ["Gravedad baja", -3], gcero: ["Sin gravedad", -6], galta: ["Gravedad alta", 9],
  ciego: ["Atacante ciego o cegado", 12], espalda: ["Objetivo ciego, cegado o por la espalda", -12],
  agachado: ["Objetivo agachado", 3], agachadomov: ["Objetivo agachado y en movimiento", 6],
  tumbadocerca: ["Objetivo tumbado, quemarropa o corto", -6], tumbadolejos: ["Objetivo tumbado, medio o largo", 6]
};
/** [etiqueta, dificultad en puntos de dado, modificador plano al daño] */
export const LOCALIZACION = {
  "": ["Sin apuntar a una zona", 0, 0], cabeza: ["Cabeza", 3, 12], corazon: ["Corazón", 12, 12], pecho: ["Pecho o abdomen", 0, 0],
  brazo: ["Brazo", 3, -2], pierna: ["Pierna", 3, -1], mano: ["Mano", 12, -2],
  p50: ["Blanco de 10 a 50 cm", 3, 0], p10: ["Blanco de 1 a 10 cm", 12, 0], p1: ["Blanco de menos de 1 cm", 24, 0]
};

/* ---------------- Heridas ---------------- */
export const HERIDAS = ["Sin heridas", "Herido", "Doblemente herido", "Incapacitado", "Mortalmente herido", "Muerto"];

/** Tabla de daño a personajes (pág. 104). */
export function resultadoDano(margen) {
  if (margen <= 0) return "nada";
  if (margen <= 3) return "aturdido";
  if (margen <= 8) return "herido";
  if (margen <= 12) return "incapacitado";
  if (margen <= 15) return "mortal";
  return "muerto";
}
/** Nuevo nivel de herida (índice de HERIDAS) al recibir un resultado. */
export function acumularHerida(nivel, resultado) {
  if (nivel >= 5 || ["nada", "aturdido"].includes(resultado)) return nivel;
  if (resultado === "muerto") return 5;
  if (resultado === "mortal") return nivel >= 4 ? 5 : 4;
  if (resultado === "incapacitado") return nivel >= 4 ? 5 : nivel === 3 ? 4 : 3;
  return nivel >= 4 ? 4 : nivel + 1; // herido
}
export const penalizacionHerida = nivel => (nivel === 1 ? -3 : nivel === 2 ? -6 : 0);

/** Curación natural (pág. 106): devuelve el nivel resultante. */
export function curacionNatural(nivel, total) {
  if (nivel === 1) return total <= 4 ? 2 : total <= 6 ? 1 : 0;
  if (nivel === 2) return total <= 4 ? 3 : total <= 6 ? 2 : 1;
  if (nivel === 3) return total <= 6 ? 4 : total <= 8 ? 3 : 2;
  if (nivel === 4) return total <= 6 ? 5 : total <= 8 ? 4 : 3;
  return nivel;
}
export const DESCANSO = ["", "3 días", "3 días", "2 semanas", "35 días"];
export const DIF_PAQMED = ["muyfacil", "facil", "facil", "moderada", "dificil"];
export const TIEMPO_BACTA = ["", "1d6 horas", "1d6 horas", "4d6 horas", "1d6 días"];
export const TIEMPO_CIRUGIA = ["", "1d6 días", "1d6 días", "3d6 días", "6d6 días"];

/* ---------------- Vehículos y naves ---------------- */
export const DANO_VEHICULO = ["Sin daños", "Ligeramente dañado", "Moderadamente dañado", "Gravemente dañado", "Destruido"];
export function resultadoVehiculo(margen) {
  if (margen < 0) return "nada";
  if (margen <= 3) return "ionizado";
  if (margen <= 8) return "ligero";
  if (margen <= 12) return "moderado";
  if (margen <= 15) return "grave";
  return "destruido";
}
/** Nivel resultante: 1 ligero, 2 moderado, 3 grave, 4 destruido. */
export function acumularDanoVehiculo(nivel, resultado) {
  if (["nada", "ionizado"].includes(resultado)) return nivel;
  if (resultado === "destruido" || nivel >= 3) return 4;
  if (resultado === "grave" || nivel === 2) return 3;
  return Math.max(nivel, resultado === "moderado" ? 2 : 1);
}
export const ionizacion = margen => (margen < 0 ? 0 : margen <= 3 ? 1 : margen <= 8 ? 2 : margen <= 12 ? 3 : margen <= 15 ? 4 : 99);
export const DANO_PASAJEROS = ["", "1D", "3D", "6D", "12D"];
export const PERDIDA_MOVIMIENTO = ["", "sin velocidad al máximo", "solo hasta crucero", "solo cautelosa", "motores inutilizados", "destruido"];

/** Tabla por sistema (1D) según gravedad. Devuelve texto y cambios sobre el vehículo. */
export function sistemaDanado(esNave, nivel, d, sinManiobra, sinEscudos) {
  const mani = n => (sinManiobra ? { texto: tr("swd6redux.UI.NMovimientoYaNoQuedabaManiobrabilidad", { n }), movimiento: n } : { texto: tr("swd6redux.UI.NDDeManiobrabilidad", { n }), maniobra: n * 3 });
  const mov = n => ({ texto: `-${n} Movimiento`, movimiento: n });
  const esc = n => (sinEscudos ? { texto: tr("swd6redux.UI.NControlPIonizadoP2No", { n, p: n > 1 ? tr("swd6redux.UI.Es") : "", p2: n > 1 ? "s" : "" }), ionizados: n } : { texto: tr("swd6redux.UI.NDDeEscudos", { n }), escudos: n * 3 });
  if (nivel === 1) {
    if (!esNave) return d <= 3 ? mani(1) : d === 4 ? { texto: tr("swd6redux.UI.UnArmaAlAzarQuedaDestruida") } : mov(1);
    return [mani(1), { texto: tr("swd6redux.UI.UnArmaAlAzarQuedaDestruida2") }, { texto: tr("swd6redux.UI.UnArmaAlAzarQuedaInoperativa") },
      { texto: tr("swd6redux.UI.HiperimpulsorDanadoElDobleDeTiempo") }, esc(1), mov(1)][d - 1];
  }
  if (nivel === 2) {
    if (!esNave) return d <= 3 ? mani(2) : mov(2);
    return [mani(2), { texto: tr("swd6redux.UI.UnTipoDeArmaDeUn") }, { texto: tr("swd6redux.UI.UnTipoDeArmaDeUn2") },
      { texto: tr("swd6redux.UI.HiperimpulsorDanado10AAstrogracion") }, esc(2), mov(2)][d - 1];
  }
  if (nivel === 3) {
    return (esNave
      ? [tr("swd6redux.UI.InerteEnElEspacio"), tr("swd6redux.UI.SobrecargaDelGeneradorExplotaEn1"), tr("swd6redux.UI.HiperimpulsoresDeshabilitados"),
        tr("swd6redux.UI.ArmasDeshabilitadas1d14Reparables"), tr("swd6redux.UI.DanoEstructural1dTurnosParaEvacuar"), tr("swd6redux.UI.Destruida")]
      : [tr("swd6redux.UI.GeneradorDeEnergiaDestruido"), tr("swd6redux.UI.GeneradorDeEnergiaDestruido"), tr("swd6redux.UI.SobrecargaDelGeneradorExplotaEn1d"), tr("swd6redux.UI.ArmasDeshabilitadas"),
        tr("swd6redux.UI.DanoEstructural1dTurnosParaEyectarse"), tr("swd6redux.UI.Destruido")]).map((texto, i) => ({ texto, destruido: i === 5 }))[d - 1];
  }
  return { texto: tr("swd6redux.UI.Destruido") };
}

/* ---------------- Movimiento ---------------- */
export const VELOCIDADES = {
  cautelosa: { label: "Cautelosa", factor: .5, colision: ["1D", "2D"] }, crucero: { label: "Crucero", factor: 1, colision: ["2D", "4D"] },
  alta: { label: "Alta velocidad", factor: 2, colision: ["3D", "6D"] }, maxima: { label: "Al máximo", factor: 4, colision: ["4D", "10D"] }
};
/** Dificultad ajustada por la velocidad; «libre» si no hace falta tirar (págs. 111 y 114). */
export function terreno(nivel, velocidad) {
  const duro = NIVELES.indexOf(nivel) >= 3;
  if (velocidad === "cautelosa") return duro ? { ...subirNivel(nivel, -1), tirar: true, accion: true } : { nivel, extra: 0, tirar: false, accion: false };
  if (velocidad === "crucero") return { nivel, extra: 0, tirar: duro, accion: true };
  if (velocidad === "alta") return { ...subirNivel(nivel, duro ? 1 : 0), tirar: true, accion: true };
  return { ...subirNivel(nivel, duro ? 2 : 1), tirar: true, accion: true };
}
export function falloMovimiento(margen, vehiculo) {
  const i = margen <= 3 ? 0 : margen <= 6 ? 1 : margen <= 10 ? 2 : margen <= 15 ? 3 : margen <= 20 ? 4 : 5;
  const t = vehiculo
    ? [[tr("swd6redux.UI.PequenoDerrape"), tr("swd6redux.UI.CompletaElMovimientoPeroElPiloto"), null],
      ["Derrape", tr("swd6redux.UI.SoloHaceLaMitadDelMovimiento"), null],
      [tr("swd6redux.UI.TrompoDescontrolado"), tr("swd6redux.UI.Completa14DelMovimientoNo"), null],
      [tr("swd6redux.UI.ColisionMenor"), tr("swd6redux.UI.SeRozaConUnObstaculoNo"), -9],
      [tr("swd6redux.UI.Colision"), tr("swd6redux.UI.ChocaYRecibeElDanoNormal"), 0], [tr("swd6redux.UI.ColisionImportante"), tr("swd6redux.UI.ChoqueDeLlenoContraUnObstaculo"), 12]]
    : [[tr("swd6redux.UI.PequenoResbalon"), tr("swd6redux.UI.CompletaElMovimientoPeroSufre1d"), null],
      [tr("swd6redux.UI.Resbalon"), tr("swd6redux.UI.SoloHaceLaMitadDelMovimiento"), null],
      [tr("swd6redux.UI.Caida"), tr("swd6redux.UI.CaeAMitadDelMovimientoSin"), null],
      [tr("swd6redux.UI.DesplomeMenor"), tr("swd6redux.UI.CaeA14DelMovimiento"), -9],
      ["Desplome", tr("swd6redux.UI.CaeYRecibeElDanoNormal"), 0], [tr("swd6redux.UI.DesplomeGrave"), tr("swd6redux.UI.CaeEnMalaPosturaYSufre"), 6]];
  const [titulo, texto, mod] = t[i];
  return { titulo, texto, mod };
}

/* ---------------- Puntos de Personaje ---------------- */
export const LIMITE_PP = { habilidad: 2, especializacion: 5, reaccion: 5, dano: 2, resistencia: 5, ninguno: 0 };
export const REACCION5 = ["Acrobacias", "Esquivar", "Espadas láser"];

/** Coste de mejorar un punto (págs. 27-29 y 156). «p» es el código actual en puntos. */
export function costeMejora(tipo, p, conMaestro = true) {
  const d = Math.floor(p / 3);
  switch (tipo) {
    case "habilidad": return d;
    case "especializacion": return Math.ceil(d / 2);
    case "avanzada": return d * 2;
    case "fuerza": return conMaestro ? d : d * 2;
    case "atributo": return d * 10;
    case "movimiento": return p;
  }
  return 0;
}
/** Entrenamiento en texto. Las habilidades normales no lo necesitan si se usaron en la última aventura. */
export function entrenamiento(tipo, coste, conMaestro) {
  const n = coste * (conMaestro ? 1 : 2);
  if (tipo === "habilidad" || tipo === "especializacion" || tipo === "fuerza") return tr("swd6redux.UI.NDiaP", { n, p: n === 1 ? "" : "s" });
  return `${n} semana${n === 1 ? "" : "s"}`;
}

/** Acciones combinadas (pág. 87): +1D por cada tres personajes; -1D por cada punto fallado. */
export const accionCombinada = (n, fallo = 0) => Math.max(0, n - Math.max(0, fallo) * 3);

/** Modificador de astrogración y duración (pág. 127). */
export function salto({ base, horas, multiplicador, extra = 0, sinComputadora, apresurada, dano = 0, obstaculos = 0 }) {
  let dif = base + (sinComputadora ? 30 : 0) + (dano === 1 ? 5 : dano >= 2 ? 10 : 0) + obstaculos - extra;
  if (apresurada) dif *= 2;
  return { dificultad: Math.max(1, dif), horas: Math.max(0, horas * multiplicador + extra) };
}

/** Resultado de una tirada con dado salvaje. «dados» son los normales; «salvaje», la cadena de tiradas del salvaje. */
export function total(dados, salvaje, plano, resolucion = "normal") {
  const s = dados.reduce((a, b) => a + b, 0) + salvaje.reduce((a, b) => a + b, 0) + plano;
  if (salvaje[0] === 1 && resolucion === "restar") return s - 1 - (dados.length ? Math.max(...dados) : 0);
  return s;
}

registraDatos({ ATRIBUTOS, FUERZA, DIFICULTADES, ESCALAS, ALCANCES, COBERTURA, VISIBILIDAD, SITUACION, LOCALIZACION, HERIDAS, DESCANSO, TIEMPO_BACTA, TIEMPO_CIRUGIA, DANO_VEHICULO, PERDIDA_MOVIMIENTO, VELOCIDADES, REACCION5 });
