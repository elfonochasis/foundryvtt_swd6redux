import { HABILIDADES } from "./datos.mjs";
import { SYS, RUTA } from "./util.mjs";
import { configurarEstados } from "./compat.mjs";
import * as M from "./modelos.mjs";
import * as T from "./tiradas.mjs";
import * as A from "./acciones.mjs";
import { ActorSW, ItemSW, CombateSW, ESTADOS, nuevoTurno, sincronizarEstados } from "./documentos.mjs";
import * as L from "./laminas.mjs";
import { HojaPersona, HojaVehiculo, HojaObjeto } from "./hojas.mjs";
import { registrarSoporte } from "./soporte.mjs";

registrarSoporte({ id: "swd6redux", tipo: "system", titulo: "SWD6 Redux", repo: "https://github.com/elfonochasis/foundryvtt_swd6redux" });

Hooks.once("init", () => {
  CONFIG.SWD6 = { habilidades: HABILIDADES };
  CONFIG.Actor.documentClass = ActorSW;
  CONFIG.Item.documentClass = ItemSW;
  CONFIG.Combat.documentClass = CombateSW;
  CONFIG.Combat.initiative = { formula: "0", decimals: 2 };
  Object.assign(CONFIG.Actor.dataModels, { personaje: M.ModeloPersonaje, pnj: M.ModeloPnj, criatura: M.ModeloCriatura, vehiculo: M.ModeloVehiculo, nave: M.ModeloNave });
  Object.assign(CONFIG.Item.dataModels, { habilidad: M.ModeloHabilidad, arma: M.ModeloArma, armadura: M.ModeloArmadura, equipo: M.ModeloEquipo, poder: M.ModeloPoder, especie: M.ModeloEspecie, rasgo: M.ModeloRasgo });
  CONFIG.Actor.trackableAttributes = Object.fromEntries(["personaje", "pnj", "criatura", "vehiculo", "nave"].map(t => [t, { bar: ["estado"], value: t === "vehiculo" || t === "nave" ? [] : ["puntos.personaje", "fuerza.puntos"] }]));
  configurarEstados(ESTADOS);

  const { DocumentSheetConfig } = foundry.applications.apps;
  DocumentSheetConfig.registerSheet(Actor, SYS, HojaPersona, { types: ["personaje", "pnj", "criatura"], makeDefault: true, label: "Hoja de personaje" });
  DocumentSheetConfig.registerSheet(Actor, SYS, HojaVehiculo, { types: ["vehiculo", "nave"], makeDefault: true, label: "Hoja de vehículo o nave" });
  DocumentSheetConfig.registerSheet(Item, SYS, HojaObjeto, { makeDefault: true, label: "Hoja de objeto" });

  const reg = (k, name, hint, x) => game.settings.register(SYS, k, { name, hint, scope: "world", config: true, ...x });
  reg("dificultad", "Número por nivel de dificultad", "El director elige un número dentro de cada nivel. Este ajuste decide cuál se propone.", { type: String, default: "medio", choices: { bajo: "El más bajo", medio: "El central", alto: "El más alto" } });
  reg("dificultadAleatoria", "Dificultades aleatorias (opcional, pág. 79)", "En vez de un número fijo, se tiran dados según el nivel.", { type: Boolean, default: false });
  reg("mostrarDificultad", "Mostrar la dificultad a los jugadores", "Si se desactiva, las tarjetas solo la enseñan al director.", { type: Boolean, default: true });
  reg("iniciativaCadaTurno", "Tirar iniciativa cada turno", "El manual abre cada turno con una tirada por bando (pág. 81).", { type: Boolean, default: true });

  const alCambiar = () => { L.recordar(); if (!game.ready) return; for (const d of [...game.actors, ...game.items]) d.reset(); L.vestirIndices(); ui.compendium?.render(); ui.actors?.render(); };
  game.settings.register(SYS, "laminas", { scope: "world", config: false, type: Array, default: [], onChange: alCambiar });
  game.settings.register(SYS, "escenasOfrecidas", { scope: "world", config: false, type: Boolean, default: false });
  game.settings.register(SYS, "laminasOfrecidas", { scope: "world", config: false, type: Boolean, default: false });
  game.settings.registerMenu(SYS, "importarLaminas", {
    name: "Ilustraciones de los manuales", label: "Importar desde tus PDF", hint: "Pone las ilustraciones de tus manuales en especies, criaturas, vehículos, naves y personajes.", icon: "fa-solid fa-image", restricted: true,
    type: class extends foundry.applications.api.ApplicationV2 { async render() { L.importarLaminas(); return this; } }
  });

  foundry.applications.handlebars.loadTemplates(["fila", "detalle", "contador", "pestanas"].map(n => `${RUTA}/templates/actor/${n}.hbs`));
  game.swd6 = { ...A, tirar: T.tirar, reaccion: id => { const a = canvas?.tokens?.controlled[0]?.actor ?? game.user.character; return a ? T.reaccionar(a, id) : ui.notifications.warn("Selecciona el token de tu personaje."); }, importarLaminas: L.importarLaminas, usar: usarMacro };
});

Hooks.once("setup", L.recordar);
Hooks.once("ready", () => { L.vestirIndices(); L.prepararLaminas(); });
Hooks.on("renderChatMessageHTML", T.alMostrar);
Hooks.on("updateCombat", nuevoTurno);
Hooks.on("updateActor", sincronizarEstados);
Hooks.on("updateActorDelta", (delta, cambios) => sincronizarEstados(delta.syntheticActor, cambios));

/* ---------------- Macros por arrastre ---------------- */

async function usarMacro(d) {
  const a = await fromUuid(d.actor);
  if (!a?.isOwner) return ui.notifications.warn("No controlas a ese personaje.");
  if (d.k) return T.tirarAtributo(a, d.k);
  const i = await fromUuid(d.uuid);
  if (!i) return ui.notifications.warn("Ese objeto ya no existe.");
  if (i.type === "arma" && !a.esVehiculo) return T.atacar(i);
  if (i.type === "habilidad") return T.tirarHabilidad(a, i);
  if (i.type === "poder") return A.usarPoder(a, i);
  return i.publicar();
}
async function crearMacro(d, ranura) {
  const i = d.uuid ? await fromUuid(d.uuid) : null, a = i?.actor ?? await fromUuid(d.actor);
  if (!a) return ui.notifications.warn("Arrastra el objeto desde la hoja de un personaje.");
  const datos = i ? { uuid: i.uuid, actor: a.uuid } : { k: d.k, actor: a.uuid };
  const command = `game.swd6.usar(${JSON.stringify(datos)});`, name = i?.name ?? d.label;
  const m = game.macros.find(x => x.command === command) ?? await Macro.implementation.create({ name, type: "script", img: i?.img ?? `${RUTA}/icons/rasgo/rolling-dices.svg`, command });
  await game.user.assignHotbarMacro(m, ranura);
}
Hooks.on("hotbarDrop", (barra, d, ranura) => {
  if (d.type !== SYS && !(d.type === "Item" && d.uuid?.includes("Actor."))) return;
  crearMacro(d, ranura);
  return false;
});
