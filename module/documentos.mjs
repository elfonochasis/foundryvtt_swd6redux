import * as R from "./reglas.mjs";
import { RUTA, soyArbitro, ajuste } from "./util.mjs";
import { vestir, cambiosDe, lamina } from "./laminas.mjs";
import { anunciar, lanzar, publicar } from "./tiradas.mjs";
import { t as tr, registraDatos } from "./i18n.mjs";

const IMG = {
  personaje: "person", pnj: "helmet", criatura: "beast-eye", vehiculo: "aero-bike", nave: "spaceship",
  habilidad: "brain", arma: "blaster", armadura: "abdominal-armor", equipo: "cog", poder: "meditation", especie: "alien-stare", rasgo: "laurel-crown"
};
const CARPETA = { personaje: "actor", pnj: "actor", criatura: "criatura", vehiculo: "vehiculo", nave: "vehiculo" };
const imagen = t => `${RUTA}/icons/${CARPETA[t] ?? t}/${IMG[t]}.svg`;

export class ActorSW extends Actor {
  static getDefaultArtwork(data) { const img = imagen(data.type); return IMG[data.type] ? { img, texture: { src: img } } : super.getDefaultArtwork(data); }

  get esVehiculo() { return ["vehiculo", "nave"].includes(this.type); }

  async _preCreate(data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false;
    const pj = this.type === "personaje", arte = cambiosDe(this);
    if (arte) this.updateSource(arte);
    if (!data.prototypeToken) this.updateSource({ prototypeToken: { actorLink: pj, disposition: pj ? 1 : this.esVehiculo ? 0 : -1, displayBars: 20, displayName: 20, bar1: { attribute: "estado" }, sight: { enabled: pj } } });
  }

  prepareBaseData() { super.prepareBaseData(); vestir(this); }

  /* ---------------- Daño ---------------- */

  /** Aplica el margen de daño y devuelve las líneas que explican lo ocurrido. */
  async recibirDano(margen, dano = {}) {
    return this.esVehiculo ? this.#danoVehiculo(margen, dano) : this.#danoPersona(margen, dano);
  }

  async #danoPersona(margen, { aturdir }) {
    const s = this.system.salud, res = R.resultadoDano(margen), up = {}, l = [];
    if (res === "nada") return [tr("swd6redux.UI.ResisteSinConsecuencias")];
    const aturdido = () => {
      const n = s.aturdidos + 1, dados = Math.floor(this.system.atributo("for") / 3);
      Object.assign(up, { "system.salud.aturdidos": n, "system.salud.aturdidoTurnos": 2 });
      l.push(tr("swd6redux.UI.Aturdido1dElRestoDelTurno"));
      return n >= Math.max(1, dados);
    };
    let inconsciente = false;
    if (res === "aturdido") inconsciente = aturdido();
    else if (aturdir) { inconsciente = true; }
    else {
      const n = R.acumularHerida(s.nivel, res);
      up["system.salud.nivel"] = n;
      l.push(`${R.HERIDAS[n]}.`);
      if (n === 1) l.push(tr("swd6redux.UI.CaeAlSueloYNoPuede"));
      if (n === 2) l.push(tr("swd6redux.UI.CaeAlSueloYNoPuede2"));
      if (n === 3) l.push(tr("swd6redux.UI.InconscienteTotalMinutos", { total: (await new Roll("10d6").evaluate()).total }));
      if (n === 4) { Object.assign(up, { "system.salud.mortalTurnos": 0, "system.salud.estable": false }); l.push(tr("swd6redux.UI.InconscienteAlFinalDeCadaTurno")); }
      await this.#danarArmadura(n, l);
    }
    if (inconsciente) { up["system.salud.inconsciente"] = true; l.push(tr("swd6redux.UI.InconscienteTotalMinutos", { total: (await new Roll("2d6").evaluate()).total })); }
    const activos = this.items.filter(i => i.type === "poder" && i.system.activo);
    if (activos.length) { await this.updateEmbeddedDocuments("Item", activos.map(i => ({ _id: i.id, "system.activo": false }))); l.push(tr("swd6redux.UI.CesanLosPoderesActivos")); }
    await this.update(up);
    return l;
  }

  /** La armadura se daña según la herida del portador (pág. 98). */
  async #danarArmadura(nivel, l) {
    const d = [0, 1, 1, 2, 3, 4][nivel];
    const ps = this.items.filter(i => i.type === "armadura" && i.system.equipada && i.system.dano < d);
    if (!ps.length) return;
    await this.updateEmbeddedDocuments("Item", ps.map(i => ({ _id: i.id, "system.dano": d })));
    l.push(tr("swd6redux.UI.ArmaduraD", { d: ["", tr("swd6redux.UI.LigeramenteDanada1"), tr("swd6redux.UI.ModeradamenteDanada1d"), tr("swd6redux.UI.GravementeDanadaInutilizable"), "destruida"][d] }));
  }

  async #danoVehiculo(margen, { ionico }) {
    const s = this.system, d = s.dano, up = {}, l = [];
    if (margen < 0) return [tr("swd6redux.UI.SinDanos")];
    let ion = 0, nivel = d.nivel, res = R.resultadoVehiculo(margen);
    let movimiento = d.movimiento, maniobra = d.maniobra, perdidos = s.escudos.perdidos;
    if (ionico) {
      ion = R.ionizacion(margen);
      if (ion === 99) { up["system.dano.congelado"] = 2; l.push(tr("swd6redux.UI.ControlesMuertos")); }
    } else if (res === "ionizado") {
      if (R.puntos(s.escudos.total) - perdidos >= 3) { perdidos += 3; l.push(tr("swd6redux.UI.EscudosDisipados1d")); } else ion = 1;
    } else {
      nivel = R.acumularDanoVehiculo(d.nivel, res);
      l.push(`${R.DANO_VEHICULO[nivel]}.`);
      if (nivel < 4) {
        const t = (await new Roll("1d6").evaluate()).total;
        const sis = R.sistemaDanado(this.type === "nave", nivel, t, R.puntos(s.maniobrabilidad) - maniobra <= 0, R.puntos(s.escudos.total) - perdidos <= 0);
        l.push(tr("swd6redux.UI.SistemaTTexto", { t, texto: sis.texto }));
        maniobra += sis.maniobra ?? 0; perdidos += sis.escudos ?? 0; ion += sis.ionizados ?? 0; movimiento += sis.movimiento ?? 0;
        if (sis.destruido) nivel = 4;
        if (!sis.maniobra && !sis.movimiento && !sis.escudos) up["system.dano.averias"] = [d.averias, sis.texto].filter(Boolean).join("; ");
      }
      l.push(tr("swd6redux.UI.LosPasajerosAfectadosSufrenNivelA", { nivel: R.DANO_PASAJEROS[nivel] }));
    }
    if (movimiento >= 5) nivel = 4;
    if (movimiento !== d.movimiento) l.push(tr("swd6redux.UI.MovimientoP", { p: R.PERDIDA_MOVIMIENTO[Math.min(5, movimiento)] }));
    if (ion && ion < 99) {
      const n = d.ionizados + ion;
      Object.assign(up, { "system.dano.ionizados": n, "system.dano.ionTurnos": 2 });
      l.push(tr("swd6redux.UI.IonControlPIonizadoP2Ion2", { ion, p: ion > 1 ? tr("swd6redux.UI.Es") : "", p2: ion > 1 ? "s" : "", ion2: ion }));
      const m = Math.floor(R.puntos(s.maniobrabilidad) / 3);
      if (n >= Math.max(1, m)) { up["system.dano.congelado"] = 2; l.push(tr("swd6redux.UI.ControlesCongeladosDuranteDosTurnos")); }
    }
    Object.assign(up, { "system.dano.nivel": nivel, "system.dano.movimiento": Math.min(5, movimiento), "system.dano.maniobra": maniobra, "system.escudos.perdidos": perdidos });
    await this.update(up);
    return l;
  }

  /* ---------------- Turno y puntos ---------------- */

  static TURNO = { distancia: { valor: 0, total: false, tipo: "" }, cuerpo: { valor: 0, total: false, tipo: "" } };

  async limpiarTurno({ avanzar = false } = {}) {
    const t = foundry.utils.deepClone(ActorSW.TURNO), s = this.system;
    if (this.esVehiculo) {
      const d = s.dano, q = Math.max(0, d.ionTurnos - 1);
      return this.update({ "system.turno": t, ...(avanzar ? { "system.dano.ionTurnos": q, "system.dano.congelado": Math.max(0, d.congelado - 1), ...(q ? {} : { "system.dano.ionizados": 0 }) } : {}) });
    }
    return this.update({ "system.turno": { ...t, acciones: 1, fuerza: false, pp: false }, ...(avanzar ? { "system.salud.aturdidoTurnos": Math.max(0, s.salud.aturdidoTurnos - 1) } : {}) });
  }

  async gastarFuerza() {
    const s = this.system;
    if (s.turno.fuerza) return ui.notifications.info(tr("swd6redux.UI.ElPuntoDeFuerzaDeEste"));
    if (s.turno.pp) return ui.notifications.warn(tr("swd6redux.UI.NoSePuedeGastarUnPunto"));
    if (!s.fuerza.puntos) return ui.notifications.warn(tr("swd6redux.UI.NameNoTienePuntosDeFuerza", { name: this.name }));
    await this.update({ "system.fuerza.puntos": s.fuerza.puntos - 1, "system.turno.fuerza": true });
    await anunciar(this, tr("swd6redux.UI.PuntoDeFuerza"), tr("swd6redux.UI.SusCodigosDeDadosSeDoblan"), { tono: "luz" });
  }

  /** Suma Puntos del Lado Oscuro y tira 1D: si sale menos que el total, cae (pág. 90). */
  async ganarOscuro(n = 1, motivo = "") {
    const total = this.system.fuerza.oscuros + n, l = [tr("swd6redux.UI.PTieneTotalPuntoP2Del", { p: motivo ? `${motivo}. ` : "", total, p2: total === 1 ? "" : "s" })];
    const up = { "system.fuerza.oscuros": total };
    let roll;
    if (!this.system.fuerza.consumido) {
      roll = await new Roll("1d6").evaluate();
      const cae = roll.total < total;
      l.push(tr("swd6redux.UI.TiradaDeTentacionTotalP", { total: roll.total, p: cae ? tr("swd6redux.UI.SeHaPasadoAlLadoOscuro") : "Resiste." }));
      if (cae) up["system.fuerza.consumido"] = true;
    }
    await this.update(up);
    return anunciar(this, tr("swd6redux.UI.LadoOscuro"), l, { tono: "oscuro", rolls: [roll] });
  }

  /** Aplica una especie: atributos mínimos no se tocan; se anotan nombre, movimiento y capacidades. */
  async aplicarEspecie(item) {
    const e = item.system, previas = this.items.filter(i => i.type === "especie").map(i => i.id);
    if (previas.length) await this.deleteEmbeddedDocuments("Item", previas);
    const [nuevo] = await this.createEmbeddedDocuments("Item", [item.toObject()]);
    const up = { "system.detalles.especie": item.name, "system.capacidades": e.capacidades };
    if (e.movimiento.base) up["system.movimiento"] = e.movimiento.base;
    await this.update(up);
    return nuevo;
  }

  getRollData() { return { ...super.getRollData(), actor: this.system }; }
}

export class ItemSW extends Item {
  static getDefaultArtwork(data) { return IMG[data.type] ? { img: imagen(data.type) } : super.getDefaultArtwork(data); }

  prepareBaseData() { super.prepareBaseData(); vestir(this); }

  async publicar() {
    const s = this.system;
    const datos = {
      arma: [[tr("swd6redux.UI.Dano"), s.danoTexto || s.dano], ["Alcance", s.alcanceTexto], ["Dificultad", s.dificultad], ["Radio", s.radio]],
      armadura: [[tr("swd6redux.UI.Fisico"), s.fisico], [tr("swd6redux.UI.Energia"), s.energia], ["Destreza", s.destreza && s.destreza !== "0D" ? `-${s.destreza}` : ""]],
      poder: [["Habilidades", s.habilidades?.map(h => R.FUERZA[h]).join(", ")], ["Tiempo", s.tiempo], ["Requiere", s.requeridos]],
      habilidad: [["Atributo", R.ATRIBUTOS[s.atributo]], ["Tiempo", s.tiempo]], rasgo: [[tr("swd6redux.UI.DadosIniciales"), s.dados !== "0D" ? s.dados : ""]]
    }[this.type] ?? [["Precio", s.precio], ["Disponibilidad", s.disponibilidad]];
    return publicar(this.actor, { tipo: "texto", titulo: this.name, img: this.img, lamina: lamina(this)?.lamina ?? "", datos: datos.filter(d => d[1]).map(([k, v]) => ({ k, v })), html: s.notas ?? s.capacidades ?? "" });
  }

  async recargar() { return this.update({ "system.municion.valor": this.system.municion.max }); }
}

/* ================ Combate ================ */

const BANDOS = { "-2": "Secretos", "-1": "Hostiles", 0: "Neutrales", 1: "Aliados" };
const bandoDe = c => c.token?.disposition ?? (c.actor?.hasPlayerOwner ? 1 : -1);
const percepcion = a => {
  if (!a) return 0;
  if (a.esVehiculo) { const u = a.system.tripulantes[0]?.uuid; return u ? percepcion(fromUuidSync(u)) : 6; }
  return Math.max(3, a.system.atributo("per") + a.system.mods.reduce((x, m) => x + m.puntos, 0) - a.system.armadura.percepcion);
};

export class CombateSW extends Combat {
  /** Iniciativa por bandos: tira la mayor Percepción de cada uno (pág. 81). */
  async rollInitiative() {
    if (!game.user.isGM) { ui.notifications.info(tr("swd6redux.UI.LaIniciativaSeTiraPorBandos")); return this; }
    const bandos = new Map();
    for (const c of this.combatants) { const b = bandoDe(c); bandos.set(b, [...(bandos.get(b) ?? []), c]); }
    let filas = [], usados = new Set();
    const rolls = [];
    for (const [b, cs] of bandos) {
      const lider = cs.reduce((a, c) => (percepcion(c.actor) > percepcion(a.actor) ? c : a));
      let t, total;
      do { t = await lanzar(percepcion(lider.actor)); total = R.total(t.dados, t.salvaje, t.plano); } while (usados.has(total)); // los empates se repiten
      usados.add(total); rolls.push(t.roll);
      filas.push({ b, cs, lider: lider.name, total });
    }
    await this.updateEmbeddedDocuments("Combatant", filas.flatMap(x => x.cs.map(c => ({ _id: c.id, initiative: x.total + percepcion(c.actor) / 100 }))));
    filas.sort((a, b) => b.total - a.total);
    if (filas.length) await publicar(null, {
      tipo: "texto", titulo: tr("swd6redux.UI.IniciativaTurnoRound", { round: Math.max(1, this.round) }), lineas: filas.map(x => ({ texto: `${BANDOS[x.b]}: tira ${x.lider}`, valor: x.total })),
      iniciativa: filas.length > 1 ? { combate: this.id, bando: filas[0].b, nombre: BANDOS[filas[0].b] } : null
    }, { rolls });
    if (this.started) await this.update({ turn: 0 });
    return this;
  }
  rollAll() { return this.rollInitiative(); }
  rollNPC() { return this.rollInitiative(); }

  /** El bando que gana puede preferir actuar el último. */
  async actuarUltimo(bando) {
    const min = Math.min(...this.combatants.map(c => c.initiative ?? 0));
    await this.updateEmbeddedDocuments("Combatant", this.combatants.filter(c => bandoDe(c) === bando).map(c => ({ _id: c.id, initiative: Math.floor(min) - 1 + percepcion(c.actor) / 100 })));
    if (this.started) await this.update({ turn: 0 });
  }
}

/** Fin de turno: caducan defensas, acciones y aturdimientos; tiran los mortalmente heridos. */
export async function nuevoTurno(combate, cambios, opciones) {
  if (!soyArbitro() || !("round" in cambios) || opciones?.direction === -1 || cambios.round < 1) return;
  // Al empezar solo falta la iniciativa, si nadie la ha tirado todavía
  if (cambios.round === 1) return combate.combatants.some(c => c.initiative == null) ? combate.rollInitiative() : undefined;
  const vistos = new Set();
  for (const c of combate.combatants) {
    const a = c.actor;
    if (!a || vistos.has(a.uuid)) continue;
    vistos.add(a.uuid);
    await a.limpiarTurno({ avanzar: true });
    const s = a.system.salud;
    if (s?.nivel === 4 && !s.estable) {
      const n = s.mortalTurnos + 1, roll = await new Roll("2d6").evaluate(), muere = roll.total < n;
      await a.update({ "system.salud.mortalTurnos": n, ...(muere ? { "system.salud.nivel": 5 } : {}) });
      await anunciar(a, tr("swd6redux.UI.MortalmenteHerido"), tr("swd6redux.UI.TurnoNSacaTotalP", { n, total: roll.total, p: muere ? "Muere." : tr("swd6redux.UI.SigueConVida") }), { tono: "oscuro", rolls: [roll] });
    }
  }
  if (ajuste("iniciativaCadaTurno")) await combate.rollInitiative();
}

/** Refleja las heridas en los iconos del token. */
export const ESTADOS = [
  { id: "aturdido", name: "Aturdido", img: `${RUTA}/icons/ui/star-swirl.svg` }, { id: "herido", name: "Herido", img: `${RUTA}/icons/ui/broken-shield.svg` },
  { id: "doble", name: "Doblemente herido", img: `${RUTA}/icons/ui/heart-beats.svg` }, { id: "incapacitado", name: "Incapacitado", img: `${RUTA}/icons/ui/sleepy.svg` },
  { id: "mortal", name: "Mortalmente herido", img: `${RUTA}/icons/ui/death-skull.svg` }, { id: "dead", name: "Muerto", img: `${RUTA}/icons/ui/skull-crossed-bones.svg` },
  { id: "inconsciente", name: "Inconsciente", img: `${RUTA}/icons/ui/hourglass.svg` }, { id: "ionizado", name: "Controles ionizados", img: `${RUTA}/icons/ui/power-lightning.svg` }
];
const ocupados = new Set();
export async function sincronizarEstados(actor, cambios) {
  if (!actor || !soyArbitro() || ocupados.has(actor.uuid) || !(foundry.utils.hasProperty(cambios, "system.salud") || foundry.utils.hasProperty(cambios, "system.dano"))) return;
  const s = actor.system.salud, d = actor.system.dano;
  const q = s
    ? { aturdido: s.aturdidoTurnos > 0, herido: s.nivel === 1, doble: s.nivel === 2, incapacitado: s.nivel === 3, mortal: s.nivel === 4, dead: s.nivel === 5, inconsciente: s.inconsciente }
    : { ionizado: d.ionTurnos > 0, dead: d.nivel === 4 };
  ocupados.add(actor.uuid);
  try {
    for (const [id, activo] of Object.entries(q)) if (actor.statuses.has(id) !== activo) await actor.toggleStatusEffect(id, { active: activo, overlay: id === "dead" });
    // El gestor de combate salta a los caídos si están marcados como derrotados
    for (const c of game.combat?.combatants ?? []) if (c.actor === actor && !!c.defeated !== q.dead) await c.update({ defeated: q.dead });
  } finally { ocupados.delete(actor.uuid); }
}

registraDatos({ BANDOS, ESTADOS });
