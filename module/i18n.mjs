/**
 * Traducción: todo el texto visible pasa por lang/<idioma>.json.
 * t("<id>.UI.Clave", { n }) traduce y rellena {n}. tn("<id>.UI.Balas", n) elige la forma del plural (.one / .other).
 * Los datos de reglas que se crean al importar se registran con registraDatos({ TABLA }) y se traducen en i18nInit
 * con las claves «<id>.Datos.TABLA.ruta.al.texto».
 */
const ID = "swd6redux";
const registrados = {};
const porTexto = new Map();

/** Texto de datos que no cuelga de una ruta fija (argumento de una función al importar): se reconoce por su texto en español. */
export function D(clave, texto) { porTexto.set(texto, clave); return texto; }

export function t(clave, datos) {
  const i = globalThis.game?.i18n;
  let s = i?.has ? (i.has(clave) ? i.localize(clave) : clave) : (i?.localize?.(clave) ?? clave);
  if (datos) s = s.replace(/\{(\w+)\}/g, (m, n) => (n in datos ? String(datos[n] ?? "") : m));
  return s;
}

export function tn(clave, n, datos = {}) {
  const forma = new Intl.PluralRules(globalThis.game?.i18n?.lang ?? "es").select(n);
  const i = globalThis.game?.i18n;
  return t(i?.has?.(`${clave}.${forma}`) ? `${clave}.${forma}` : `${clave}.other`, { n, ...datos });
}

function traduce(o, ruta) {
  const i = globalThis.game?.i18n;
  for (const [k, v] of Object.entries(o)) {
    const r = `${ruta}.${k === "" ? "_" : k}`;
    if (typeof v === "string") { const c = i?.has?.(r) ? r : porTexto.get(v); if (c && i?.has?.(c)) o[k] = i.localize(c); }
    else if (v && typeof v === "object") traduce(v, r);
  }
}

export function registraDatos(tablas) {
  for (const [n, o] of Object.entries(tablas)) if (!o || typeof o !== "object") delete tablas[n];
  Object.assign(registrados, tablas);
  if (globalThis.game?.i18n?.translations && Object.keys(game.i18n.translations).length) for (const [n, o] of Object.entries(tablas)) traduce(o, `${ID}.Datos.${n}`);
}

globalThis.Hooks?.once?.("i18nInit", () => { for (const [n, o] of Object.entries(registrados)) traduce(o, `${ID}.Datos.${n}`); });
