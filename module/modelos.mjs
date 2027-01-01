import { ATRIBUTOS, ESCALAS, HERIDAS, codigo, penalizacionHerida, puntos, esCodigo } from "./reglas.mjs";
import { t } from "./i18n.mjs";

const f = foundry.data.fields;
const num = (initial = 0, o = {}) => new f.NumberField({ required: true, nullable: false, integer: true, initial, ...o });
const txt = (initial = "") => new f.StringField({ required: true, blank: true, initial });
const html = () => new f.HTMLField({ required: true, blank: true, initial: "" });
const si = (initial = false) => new f.BooleanField({ initial });
/** Código de dados escrito como en el manual: "4D+2". */
const cod = (initial = "0D") => new f.StringField({ required: true, blank: true, initial, validate: v => esCodigo(v), validationError: t("swd6redux.UI.EscribeUnCodigoDeDadosPor2") });
const obj = campos => new f.SchemaField(campos);
const escalaCampo = initial => new f.StringField({ required: true, initial, choices: Object.keys(ESCALAS) });
const defensa = () => obj({ valor: num(0), total: si(), tipo: txt() });

/* ---------------- Actores ---------------- */

class ModeloPersonaBase extends foundry.abstract.TypeDataModel {
  static PF = 0;
  static PP = 0;
  static defineSchema() {
    return {
      atributos: obj(Object.fromEntries(Object.keys(ATRIBUTOS).map(k => [k, obj({ valor: cod("2D") })]))),
      movimiento: num(10, { min: 0 }),
      movimientoTexto: txt(),
      tamano: txt(),
      escala: escalaCampo("personaje"),
      fuerza: obj({
        percibe: si(), puntos: num(this.PF, { min: 0 }), oscuros: num(0, { min: 0 }), consumido: si(), invocaciones: num(0, { min: 0 }),
        controlar: cod(), sentir: cod(), alterar: cod()
      }),
      puntos: obj({ personaje: num(this.PP, { min: 0 }) }),
      salud: obj({
        nivel: num(0, { min: 0, max: 5 }), aturdidos: num(0, { min: 0 }), aturdidoTurnos: num(0, { min: 0 }), inconsciente: si(),
        mortalTurnos: num(0, { min: 0 }), estable: si(), fatiga: num(0, { min: 0, max: 3 }), paqmeds: num(0, { min: 0 })
      }),
      turno: obj({ acciones: num(1, { min: 1 }), fuerza: si(), pp: si(), distancia: defensa(), cuerpo: defensa() }),
      notas: html()
    };
  }

  /** Penalizaciones propias del estado del personaje, en puntos. */
  prepareDerivedData() {
    const s = this.salud;
    const activo = n => this.parent?.items?.some(i => i.type === "poder" && i.system.activo && i.name === n);
    const sinDolor = activo(t("swd6redux.UI.ControlarElDolor"));
    s.etiqueta = HERIDAS[s.nivel];
    this.mods = [];
    const mas = (etiqueta, p) => { if (p) this.mods.push({ etiqueta, puntos: p }); };
    if (!sinDolor) {
      mas(s.etiqueta, penalizacionHerida(s.nivel));
      if (s.aturdidoTurnos > 0) mas("Aturdido", -3);
    }
    mas("Fatiga", -3 * s.fatiga);
    this.incapaz = !sinDolor && (s.nivel >= 3 || s.inconsciente);
    this.estado = { value: 5 - s.nivel, max: 5 };
    this.sostenidos = 0;
    this.armadura = { fisico: 0, energia: 0, destreza: 0, percepcion: 0 };
    for (const i of this.parent?.items ?? []) {
      if (i.type === "poder" && i.system.activo) this.sostenidos += i.system.habilidades.length;
      if (i.type === "armadura" && i.system.equipada) {
        const a = i.system.efectiva;
        // Las piezas protegen zonas distintas: cuenta la mejor de cada tipo, no la suma.
        this.armadura.fisico = Math.max(this.armadura.fisico, a.fisico);
        this.armadura.energia = Math.max(this.armadura.energia, a.energia);
        this.armadura.destreza += a.destreza;
        if (i.system.percepcion) this.armadura.percepcion += a.destreza;
      }
    }
    if (this.sostenidos) mas(t("swd6redux.UI.PoderesActivos"), -3 * this.sostenidos);
  }

  atributo(k) { return puntos(this.atributos[k]?.valor); }
}

export class ModeloPersonaje extends ModeloPersonaBase {
  static PF = 1;
  static PP = 5;
  static defineSchema() {
    return {
      ...super.defineSchema(),
      creditos: num(0),
      detalles: obj(Object.fromEntries(["tipo", "especie", "genero", "edad", "altura", "peso", "cita"].map(k => [k, txt()]))),
      descripcion: html(), historial: html(), personalidad: html(), objetivos: html(), conexion: html(), capacidades: html()
    };
  }
}

export class ModeloPnj extends ModeloPersonaBase {
  static defineSchema() {
    return { ...super.defineSchema(), categoria: txt(), droide: si() };
  }
}

export class ModeloCriatura extends ModeloPnj {
  static defineSchema() { return { ...super.defineSchema(), terquedad: cod("") }; }
}

export class ModeloVehiculo extends foundry.abstract.TypeDataModel {
  static ESCALA = "deslizador";
  static defineSchema() {
    return {
      modelo: txt(), clase: txt(), escala: escalaCampo(this.ESCALA), tamano: txt(), habilidad: txt(), especializacion: txt(),
      tripulacion: txt(), tripulacionTexto: txt(), pasajeros: txt(), carga: txt(), precio: txt(), cobertura: txt(), techo: txt(), autonomia: txt(), computadora: txt(),
      habilidadesTripulacion: new f.ArrayField(obj({ habilidad: txt(), especializacion: txt(), codigo: cod() })),
      tripulantes: new f.ArrayField(obj({ uuid: txt(), nombre: txt(), img: txt() })),
      maniobrabilidad: cod(), movimiento: num(0, { min: 0 }), velocidad: txt(), espacio: num(0, { min: 0 }), resistencia: cod(),
      escudos: obj({ total: cod(), perdidos: num(0, { min: 0 }), frontal: num(0, { min: 0 }), trasero: num(0, { min: 0 }), izquierdo: num(0, { min: 0 }), derecho: num(0, { min: 0 }) }),
      hiperimpulsor: obj({ principal: num(0, { integer: false, min: 0 }), emergencia: num(0, { integer: false, min: 0 }) }),
      sensores: obj(Object.fromEntries(["pasivo", "exploracion", "busqueda", "enfocados"].map(k => [k, txt()]))),
      dano: obj({ nivel: num(0, { min: 0, max: 4 }), maniobra: num(0, { min: 0 }), movimiento: num(0, { min: 0, max: 5 }), ionizados: num(0, { min: 0 }), ionTurnos: num(0, { min: 0 }), congelado: num(0, { min: 0 }), averias: txt() }),
      turno: obj({ distancia: defensa(), cuerpo: defensa() }),
      notas: html()
    };
  }
  prepareDerivedData() {
    const d = this.dano, ion = d.ionTurnos > 0 ? d.ionizados * 3 : 0;
    this.ionizacion = ion;
    this.maniobraActual = Math.max(0, puntos(this.maniobrabilidad) - d.maniobra - ion);
    this.escudosActuales = Math.max(0, puntos(this.escudos.total) - this.escudos.perdidos - ion);
    this.estado = { value: 4 - d.nivel, max: 4 };
  }
}
export class ModeloNave extends ModeloVehiculo { static ESCALA = "caza"; }

/* ---------------- Objetos ---------------- */

const comercio = () => ({ modelo: txt(), precio: txt(), disponibilidad: txt() });
const rango = () => obj({ min: num(0, { integer: false }), corto: num(0, { integer: false }), medio: num(0, { integer: false }), largo: num(0, { integer: false }) });

export class ModeloHabilidad extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      atributo: new f.StringField({ required: true, initial: "des", choices: Object.keys(ATRIBUTOS) }),
      mejora: cod(), avanzada: si(), padre: txt(), tiempo: txt(), requisito: txt(), notas: html()
    };
  }
  get especializacion() { return !!this.padre; }
  /** Código completo en puntos: las avanzadas no parten del atributo (pág. 24). */
  prepareDerivedData() {
    const base = this.parent?.actor?.system?.atributo?.(this.atributo) ?? 0;
    this.puntos = (this.avanzada ? 0 : base) + puntos(this.mejora);
    this.codigo = codigo(this.puntos);
  }
}

export class ModeloArma extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      clase: new f.StringField({ required: true, initial: "distancia", choices: ["distancia", "cuerpo", "explosivo", "vehiculo"] }),
      habilidad: txt(t("swd6redux.UI.Blasteres")), especializacion: txt(), escala: escalaCampo("personaje"),
      dano: txt("4D"), danoTexto: txt(), danoMax: cod(""), tramos: txt(), dificultad: txt(),
      alcance: rango(), alcanceTexto: txt(), alcanceAtm: rango(), alcanceAtmTexto: txt(), radio: txt(),
      municion: obj({ valor: num(0, { min: 0 }), max: num(0, { min: 0 }) }), cadencia: txt(), control: cod(), angulo: txt(), artilleros: txt(), agrupado: si(),
      tipoDano: new f.StringField({ required: true, initial: "energia", choices: ["fisico", "energia"] }), ionico: si(), aturdidor: si(),
      equipada: si(true), cantidad: num(1, { min: 0 }), ...comercio(), notas: html()
    };
  }
  get cuerpo() { return this.clase === "cuerpo"; }
  get tieneDano() { return /\d/.test(this.dano) || /^FOR/i.test(this.dano); }
}

export class ModeloArmadura extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return { fisico: cod(), energia: cod(), destreza: cod(), percepcion: si(), equipada: si(true), dano: num(0, { min: 0, max: 4 }), ...comercio(), notas: html() };
  }
  /** Protección tras aplicar los daños de la propia armadura (pág. 98). */
  get efectiva() {
    const menos = [0, 1, 3, Infinity, Infinity][this.dano];
    const v = c => Math.max(0, puntos(c) - menos);
    return { fisico: v(this.fisico), energia: v(this.energia), destreza: puntos(this.destreza) };
  }
}

export class ModeloEquipo extends foundry.abstract.TypeDataModel {
  static defineSchema() { return { cantidad: num(1, { min: 0 }), paqmed: si(), ...comercio(), notas: html() }; }
}

export class ModeloPoder extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    const h = () => obj({ usa: si(), nivel: txt(), texto: txt() });
    return { controlar: h(), sentir: h(), alterar: h(), requeridos: txt(), tiempo: txt(), mantener: si(), activo: si(), oscuro: num(0, { min: 0 }), relacion: si(), proximidad: si(), notas: html() };
  }
  get habilidades() { return ["controlar", "sentir", "alterar"].filter(k => this[k].usa); }
}

export class ModeloEspecie extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      dados: cod("12D"), extra: cod("6D"),
      atributos: obj(Object.fromEntries(Object.keys(ATRIBUTOS).map(k => [k, obj({ min: cod("2D"), max: cod("4D") })]))),
      movimiento: obj({ base: num(10), max: num(12) }), movimientoTexto: txt(), tamano: txt(), capacidades: html(), fuente: txt()
    };
  }
}

export class ModeloRasgo extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return { tipo: new f.StringField({ required: true, initial: "ventaja", choices: ["ventaja", "desventaja", "tecnica"] }), dados: cod(), notas: html() };
  }
}
