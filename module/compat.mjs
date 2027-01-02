/**
 * Compatibilidad Foundry v13 / v14.
 * Cada diferencia entre generaciones vive aquí, marcada con «v13:», para poder retirarla de golpe.
 */

/** Generación de Foundry en ejecución (13, 14…). */
export function generacion() {
  const g = Number(game.release?.generation);
  if (Number.isFinite(g) && g > 0) return g;
  return Number(String(game.version ?? "13").split(".")[0]) || 13;
}
export const esV14 = () => generacion() >= 14;

/* ---------------- Visibilidad de los mensajes ----------------
 * v14 sustituye los «roll modes» por los modos de mensaje: CONFIG.ChatMessage.modes,
 * el ajuste core.messageMode y ChatMessage.applyMode (public, gm, blind, self, ic).
 * v13: CONFIG.Dice.rollModes, core.rollMode y ChatMessage.applyRollMode. */

const DE_V13 = { publicroll: "public", gmroll: "gm", blindroll: "blind", selfroll: "self", roll: "public" };
const A_V13 = Object.fromEntries(Object.entries(DE_V13).filter(([k]) => k !== "roll").map(([a, b]) => [b, a]));

const usaModos = () => !!CONFIG.ChatMessage?.modes && typeof ChatMessage.applyMode === "function";

/** Modo actual del chat, con el identificador de la versión en ejecución. */
export function modoActual() {
  if (usaModos()) return game.settings.get("core", "messageMode") ?? "public";
  return game.settings.get("core", "rollMode") ?? "publicroll"; // v13:
}

/** Aplica un modo (de cualquiera de las dos versiones) a los datos de un mensaje, en el sitio. */
export function aplicarModo(datos, modo) {
  if (usaModos()) {
    const m = modo ? (DE_V13[modo] ?? modo) : modoActual();
    const r = ChatMessage.applyMode(datos, m in CONFIG.ChatMessage.modes ? m : "public");
    if (r && r !== datos) Object.assign(datos, r);
    return datos;
  }
  // v13:
  const m = modo ? (A_V13[modo] ?? modo) : modoActual();
  ChatMessage.applyRollMode(datos, m); // v13:
  return datos;
}

/* ---------------- Estados de token ----------------
 * v14: CONFIG.statusEffects es un objeto indexado por id (v13: un array). */
export function configurarEstados(lista) {
  const copia = lista.map(e => ({ ...e }));
  CONFIG.statusEffects = esV14() ? Object.fromEntries(copia.map(e => [e.id, e])) : copia;
}
