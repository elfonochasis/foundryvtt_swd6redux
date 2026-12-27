/** Ejecuta el código real del sistema: reglas del manual, todos los compendios y el ciclo de combate. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Handlebars from "handlebars";
import { montar } from "./foundry.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const leer = async r => fs.readFileSync(path.join(RAIZ, r), "utf8");
const pack = n => fs.readdirSync(path.join(RAIZ, "src/packs", n)).map(f => JSON.parse(fs.readFileSync(path.join(RAIZ, "src/packs", n, f), "utf8"))).filter(d => !d._key.startsWith("!folders"));
// Azar con semilla: el mismo resultado en cada ejecución
let semilla = 7;
Math.random = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
let respuestas = [];
const { hojas, ajustes, plantilla } = await montar({ leer, Handlebars, generacion: Number(process.env.FOUNDRY ?? 13), dialogo: async o => {
  assert(!/undefined|NaN|\[object/.test(o.content), `Diálogo ${o.window.title} con valores vacíos: ${o.content.match(/.{40}(undefined|NaN|\[object).{40}/s)?.[0]}`);
  // Valores iniciales del formulario, como si se aceptara sin tocar nada
  const r = {};
  for (const [, a] of o.content.matchAll(/<input([^>]*)>/g)) { const k = /name="(\w+)"/.exec(a)?.[1]; if (k) r[k] = /checkbox/.test(a) ? /checked/.test(a) : /number/.test(a) ? Number(/value="([^"]*)"/.exec(a)?.[1]) || 0 : /value="([^"]*)"/.exec(a)?.[1] ?? ""; }
  for (const [, k, c] of o.content.matchAll(/<select name="(\w+)"[^>]*>(.*?)<\/select>/gs)) r[k] = (/<option value="([^"]*)" selected/.exec(c) ?? /<option value="([^"]*)"/.exec(c))?.[1] ?? "";
  const x = respuestas.shift();
  return x === null ? null : { ...r, ...x };
} });
await import(path.join(RAIZ, "module/swd6.mjs"));
await Hooks.call("init");
await new Promise(r => setTimeout(r, 20));
const R = await import(path.join(RAIZ, "module/reglas.mjs"));
const T = await import(path.join(RAIZ, "module/tiradas.mjs"));
const crear = (p, nombre) => { const d = pack(p).find(x => x.name === nombre); assert(d, `${p}: falta ${nombre}`); return Actor.crear(d); };
const ultimo = () => mensajes.at(-1), flags = () => ultimo().flags.swd6redux;
const prueba = async (n, f) => { respuestas = []; dados.length = 0; avisos.length = 0; game.user.targets = new Set(); try { await f(); } catch (e) { console.error(`FALLA: ${n}`); throw e; } hechas++; };
let hechas = 0;
/** Simula el clic en un botón de la última tarjeta. */
async function pulsar(accion, datos = {}, msg = ultimo()) {
  let clic;
  const b = { dataset: { accion, ...datos }, attrs: {}, getAttribute(k) { return this.attrs[k]; }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; }, addEventListener: (e, f) => { clic = f; } };
  T.alMostrar(msg, { classList: { add() {} }, querySelectorAll: q => (q === "[data-accion]" ? [b] : []) });
  await clic({ preventDefault() {} });
}
// Cuando una tirada espera al director, este pulsa en la tarjeta
let decision = "normal";
const enganchar = Hooks.on;
Hooks.on = (k, f) => { if (k === "updateChatMessage") setTimeout(() => pulsar("uno", { valor: decision })); return enganchar(k, f); };
const objetivo = a => ({ actor: a, name: a.name, center: {}, document: { uuid: a.uuid, elevation: 0, texture: { src: a.img } } });

await prueba("códigos y dado salvaje", () => {
  assert.equal(R.codigo(R.puntos("4D+2")), "4D+2"); assert.equal(R.codigo(R.puntos("3D+2") + 1), "4D");
  assert.equal(R.total([4, 5], [6, 6, 2], 1), 24);
  assert.equal(R.total([4, 5], [1], 0, "restar"), 4); assert.equal(R.total([4, 5], [1], 0, "normal"), 10);
});
await prueba("daños según el margen (tabla de daño a personajes)", () => {
  for (const [m, r] of [[-1, "nada"], [0, "nada"], [1, "aturdido"], [3, "aturdido"], [4, "herido"], [8, "herido"], [9, "incapacitado"], [12, "incapacitado"], [13, "mortal"], [15, "mortal"], [16, "muerto"]]) assert.equal(R.resultadoDano(m), r, `margen ${m}`);
});

// Todos los documentos caben en su modelo y todas sus hojas se dibujan
const clase = (doc, tipo) => hojas.find(h => (h.o.types ? h.o.types.includes(tipo) : doc === "Item")).c;
async function dibujar(doc, C) {
  const app = new C({ document: doc }), c = await app._prepareContext({});
  const h = (await plantilla(C.PARTS.hoja.template))(c);
  assert(!/undefined|NaN|\[object/.test(h), `${doc.name}: ${h.match(/.{60}(undefined|NaN|\[object).{30}/s)?.[0]}`);
  // Dos campos con el mismo nombre se guardarían como una lista y corromperían el dato
  const n = [...h.matchAll(/ name="([^"]+)"/g)].map(m => m[1]), rep = n.filter((x, i) => n.indexOf(x) !== i);
  assert.deepEqual(rep, [], `${doc.name}: campos repetidos`);
}
await prueba("compendios y hojas", async () => {
  for (const p of ["plantillas", "personajes-director", "criaturas", "droides", "vehiculos", "naves"]) for (const d of pack(p)) { try { const a = Actor.crear(d); await dibujar(a, clase("Actor", a.type)); } catch (e) { e.message = `${p}/${d.name}: ${e.message}`; throw e; } }
  for (const p of ["habilidades", "armas", "armaduras", "equipo", "especies", "poderes", "rasgos"]) for (const d of pack(p)) { try { const i = new CONFIG.Item.documentClass(d); i.preparar(); await dibujar(i, clase("Item", i.type)); await i.publicar(); } catch (e) { e.message = `${p}/${d.name}: ${e.message}`; throw e; } }
});
await prueba("las plantillas del manual reparten bien los atributos", () => {
  const mal = pack("plantillas").map(d => Actor.crear(d)).filter(a => Object.keys(R.ATRIBUTOS).some(k => a.system.atributo(k) < 3));
  assert.deepEqual(mal.map(a => a.name), []);
});

await prueba("ataque, daño, resistencia y herida", async () => {
  const pj = crear("plantillas", "Contrabandista"), st = crear("personajes-director", pack("personajes-director").find(d => /asalto/i.test(d.name)).name);
  game.user.targets = new Set([objetivo(st)]);
  const arma = pj.items.find(i => i.type === "arma" && !i.system.cuerpo); assert(arma, "el contrabandista lleva un bláster");
  await T.atacar(arma, { rapido: true });
  assert.equal(flags().tipo, "tirada"); assert.equal(flags().objetivos.length, 1); assert.equal(flags().objetivos[0].dif, 13);
  const ataque = ultimo(); ataque.flags.swd6redux.objetivos[0].dif = 1;
  await pulsar("dano"); assert.equal(flags().tipo, "dano"); assert(ataque.flags.swd6redux.cerrada);
  const dano = T.totalDe(flags());
  await pulsar("resistir", { uuid: st.uuid });
  assert.equal(flags().resistencia.total, dano);
  flags().resistencia.total = T.totalDe(flags()) + 5;
  await pulsar("aplicar"); assert.equal(st.system.salud.nivel, 1); assert.equal(st.system.mods[0].puntos, -3);
  assert(ultimo().content.includes("Herido"));
});
await prueba("Puntos de Personaje y de Fuerza", async () => {
  const pj = crear("plantillas", "Contrabandista"), base = pj.system.atributo("des");
  dados.push(...Array(Math.floor(base / 3)).fill(3)); await T.tirarAtributo(pj, "des", { rapido: true });
  const antes = T.totalDe(flags()); dados.push(6, 4); await pulsar("pp");
  assert.equal(T.totalDe(flags()), antes + 10); assert.equal(pj.system.puntos.personaje, 4);
  await pj.gastarFuerza(); assert(avisos.length, "no se mezclan en el mismo turno");
  await pj.limpiarTurno(); await pj.gastarFuerza(); await T.tirarAtributo(pj, "des", { rapido: true });
  assert.equal(flags().codigo, R.codigo(base * 2)); assert.equal(flags().limite, 0);
});
await prueba("un 1 en el dado salvaje lo decide el director", async () => {
  const pj = crear("plantillas", "Contrabandista"); dados.push(...Array(Math.floor(pj.system.atributo("con") / 3) - 1).fill(5), 1);
  await T.tirarAtributo(pj, "con", { rapido: true }); assert(ultimo().content.includes("Un 1 en el dado salvaje"));
  const st = crear("personajes-director", "Soldado de asalto imperial"); st.system.mods.length = 0; dados.length = 0; dados.push(...Array(20).fill(1)); await T.resistir(st, { total: 9, tipo: "fisico", escala: "personaje" }, "x");
  assert(!ultimo().content.includes("data-accion=\"aplicar\""), "no se aplica antes de decidir"); await pulsar("uno", { valor: "normal" }); assert(ultimo().content.includes("data-accion=\"aplicar\""));
  dados.length = 0; dados.push(...Array(Math.floor(pj.system.atributo("con") / 3) - 1).fill(5), 1); await T.tirarAtributo(pj, "con", { rapido: true });
  const t = T.totalDe(flags()); await pulsar("uno", { valor: "restar" }); assert.equal(T.totalDe(flags()), t - 6);
});
await prueba("la reacción cambia la dificultad del ataque", async () => {
  const pj = crear("plantillas", "Contrabandista"), st = crear("plantillas", "Forajida"); game.user.targets = new Set([objetivo(st)]);
  await T.atacar(pj.items.find(i => i.type === "arma" && !i.system.cuerpo), { rapido: true }); const m = ultimo();
  await T.reaccionar(st, "esquivar", { rapido: true }); if (flags().salvaje[0] === 1) await pulsar("uno", { valor: "normal" });
  const v = st.system.turno.distancia.valor; assert(v > 0);
  await pulsar("recalcular", {}, m); assert.equal(m.flags.swd6redux.objetivos[0].dif, v);
  await st.limpiarTurno(); assert.equal(st.system.turno.distancia.valor, 0);
});
await prueba("aturdir deja inconsciente y la armadura se daña", async () => {
  const a = crear("personajes-director", pack("personajes-director").find(d => /asalto/i.test(d.name)).name);
  await a.recibirDano(5, { aturdir: true }); assert(a.system.salud.inconsciente && a.system.incapaz); assert.equal(a.system.salud.nivel, 0);
  await a.update({ "system.salud.inconsciente": false }); await a.recibirDano(10, {}); assert.equal(a.system.salud.nivel, 3);
  assert(a.items.filter(i => i.type === "armadura").every(i => i.system.dano === 2));
});
await prueba("vehículos: disparar, esquivar, escudos, daño y salto", async () => {
  const x = crear("naves", "Ala-X"), tie = crear("naves", "Caza TIE"), pj = crear("plantillas", "Piloto temerario");
  await x.update({ "system.tripulantes": [{ uuid: pj.uuid, nombre: pj.name, img: "" }] });
  game.user.targets = new Set([objetivo(tie)]);
  const C = clase("Actor", "nave"), app = new C({ document: x }), acc = C.DEFAULT_OPTIONS.actions;
  for (const i of x.items.filter(i => i.type === "arma")) { await T.atacar(i, { quien: pj, rapido: true }); assert.equal(flags().ataque?.nombre, i.name); }
  await game.swd6.esquivarVehiculo(x, pj); assert(x.system.turno.distancia.valor > 0);
  assert(acc.pilotar && app);
  await game.swd6.mover(pj, { vehiculo: x });
  respuestas = [{ frontal: 1 }, { numero: 1 }]; await game.swd6.desplegarEscudos(x, pj); assert.equal(x.system.escudos.frontal, 1);
  await game.swd6.astrogracion(x, pj); assert(flags().titulo);
  for (const m of [0, 5, 10, 14]) await tie.recibirDano(m, {}); assert(tie.system.dano.nivel >= 1);
  await x.recibirDano(5, { ionico: true }); assert(x.system.ionizacion > 0); await x.limpiarTurno({ avanzar: true }); await x.limpiarTurno({ avanzar: true }); assert.equal(x.system.ionizacion, 0);
});
await prueba("curación, movimiento, progreso, creación y especie", async () => {
  const pj = crear("plantillas", "Contrabandista"); await pj.update({ "system.salud.nivel": 1, "system.puntos.personaje": 60, "system.atributos.tec.valor": "4D" });
  await pj.createEmbeddedDocuments("Item", [pack("equipo").find(d => d.system.paqmed)]);
  respuestas = [{ metodo: "paqmed" }, { numero: 1 }]; await game.swd6.curar(pj); assert.equal(pj.system.salud.nivel, 0, avisos.join());
  for (const metodo of ["natural", "revivir", "bacta"]) { await pj.update({ "system.salud.nivel": 2 }); respuestas = [{ metodo }]; await game.swd6.curar(pj); }
  await pj.update({ "system.salud.nivel": 0 }); respuestas = [{ velocidad: "todo" in R.VELOCIDADES ? "todo" : Object.keys(R.VELOCIDADES).at(-1) }]; await game.swd6.mover(pj); assert(flags().movimiento);
  const h = pj.items.find(i => i.type === "habilidad"), p = h.system.puntos, pp = pj.system.puntos.personaje; await game.swd6.mejorar(pj, { item: h });
  assert.equal(h.system.puntos, p + 1); assert.equal(pj.system.puntos.personaje, pp - R.costeMejora("habilidad", p, false));
  await game.swd6.mejorar(pj, { atributo: "des" }); await game.swd6.mejorar(pj, { fuerza: "controlar" }); await game.swd6.anadirHabilidad(pj, "tec"); await game.swd6.creditosIniciales(pj);
  const w = pack("especies").find(d => d.name === "Wookiee"), i = new CONFIG.Item.documentClass(w); i.preparar(); await pj.aplicarEspecie(i); assert.equal(pj.system.detalles.especie, "Wookiee"); assert(game.swd6.recuento(pj).avisos.length);
});
await prueba("poderes de la Fuerza y Lado Oscuro", async () => {
  const j = crear("plantillas", "Jedi menor"); await j.update({ "system.fuerza.controlar": "6D", "system.fuerza.sentir": "6D", "system.fuerza.alterar": "6D" });
  for (const d of pack("poderes")) { const [p] = await j.createEmbeddedDocuments("Item", [d]); await j.update({ "system.fuerza.oscuros": 0, "system.fuerza.consumido": false }); const n = mensajes.length; await game.swd6.usarPoder(j, p); assert(mensajes.length > n, `${d.name}: ${avisos.join()}`); }
  await game.swd6.invocarOscuro(j); await j.ganarOscuro(7); assert(j.system.fuerza.consumido);
});
await prueba("iniciativa por bandos y muerte por herida mortal", async () => {
  const a = crear("plantillas", "Contrabandista"), b = crear("criaturas", pack("criaturas")[0].name);
  const c = new CONFIG.Combat.documentClass([{ id: "a", name: "A", actor: a, token: { disposition: 1 } }, { id: "b", name: "B", actor: b, token: { disposition: -1 } }]); game.combats.set("combate", c);
  await c.rollInitiative(); assert(flags().iniciativa); const gana = flags().iniciativa.bando; await pulsar("bandoUltimo");
  const [x, y] = gana === 1 ? c.combatants : [...c.combatants].reverse(); assert(x.initiative < y.initiative);
  await a.update({ "system.salud.nivel": 4, "system.salud.mortalTurnos": 12 }); await Hooks.call("updateCombat", c, { round: 2 }, {}); assert.equal(a.system.salud.nivel, 5);
  await Hooks.call("updateActor", a, { system: { salud: { nivel: 5 } } }); assert(a.statuses.has("dead"));
});
await prueba("ilustraciones: cada recorte tiene ficha y el papel se vuelve transparente", async () => {
  const { LIBROS } = await import(path.join(RAIZ, "module/laminas-datos.mjs")), { quitarPapel, recordar, lamina, FRANJAS } = await import(path.join(RAIZ, "module/laminas.mjs"));
  const fichas = new Set(fs.readdirSync(path.join(RAIZ, "src/packs")).flatMap(p => pack(p).map(d => `${d.type}/${d.name}`)));
  const claves = LIBROS.flatMap(l => l.laminas.flatMap(r => r.slice(3)));
  assert.deepEqual(claves.filter(c => !fichas.has(c) && !FRANJAS[c]), []); assert.deepEqual(Object.keys(FRANJAS).filter(c => !claves.includes(c)), []); assert.equal(new Set(claves).size, claves.length);
  // 9×9 blanco con un anillo negro: se borra lo de fuera, y lo de dentro según la figura
  const anillo = () => { const data = new Uint8ClampedArray(324).fill(255); for (let i = 0; i < 81; i++) { const x = i % 9, y = (i / 9) | 0; if (Math.max(Math.abs(x - 4), Math.abs(y - 4)) === 3) data.set([0, 0, 0, 255], i * 4); } return { width: 9, height: 9, data }; };
  const hueca = anillo(), cerrada = anillo(), centro = 40 * 4 + 3;
  assert.deepEqual(quitarPapel(hueca), { x: 1, y: 1, w: 7, h: 7 }); assert.equal(hueca.data[3], 0); assert.equal(hueca.data[centro], 0);
  quitarPapel(cerrada, { huecos: 0 }); assert.equal(cerrada.data[3], 0); assert.equal(cerrada.data[centro], 255); assert.equal(cerrada.data[20 * 4 + 3], 255, "la ropa blanca no se come desde el trazo");
  const antes = crear("criaturas", "Rancor"); assert(antes.img.includes("/icons/"));
  ajustes.set("swd6redux.laminas", ["criatura-rancor", "escena-nave"]); foundry.utils.getRoute ??= r => `/${r}`; recordar(); assert.equal(document.variables.get("--escena-nave"), 'url("http://foundry/swd6redux-laminas/escena-nave.webp")'); assert.equal(document.variables.size, 1); const r = crear("criaturas", "Rancor");
  assert.equal(r.img, "swd6redux-laminas/criatura-rancor-cara.webp"); assert(r._source.img.includes("/icons/"), "el documento no cambia"); assert(lamina(r).lamina); await dibujar(r, clase("Actor", "criatura"));
  await r.update({ img: "mia.webp" }); assert.equal(r.img, "mia.webp"); ajustes.set("swd6redux.laminas", []); recordar();
});
await prueba("al volver a comparar se conservan los ajustes del ataque", async () => {
  const a = crear("plantillas", "Contrabandista"), b = crear("plantillas", "Forajida");
  await a.createEmbeddedDocuments("Item", [{ name: "Puño", type: "arma", system: { clase: "cuerpo", habilidad: "Pelear", dano: "FOR", dificultad: "Muy Fácil" } }]);
  game.user.targets = new Set([objetivo(b)]);
  await T.atacar(a.items.at(-1), { rapido: true }); const m = ultimo();
  await b.update({ "system.turno.cuerpo": { valor: 12, total: false, tipo: "Bloquear" } }); await pulsar("recalcular", {}, m);
  assert.equal(m.flags.swd6redux.objetivos[0].dif, 17, "bloquear con un arma a quien va desarmado: +5");
});
await prueba("se ofrecen Puntos de Personaje antes de dar por fallado un proceso", async () => {
  const a = crear("plantillas", "Contrabandista"), pp = a.system.puntos.personaje, n = Math.floor(a.system.atributo("per") / 3);
  dados.push(...Array(n).fill(2), 5); respuestas = [{}];
  const r = await T.tirarAtributo(a, "per", { rapido: true, proceso: true, numero: 2 * n + a.system.atributo("per") % 3 + 4 });
  assert(r.total >= r.datos.dif); assert.equal(a.system.puntos.personaje, pp - 1); assert(flags().cerrada);
});
await prueba("una cura espera a que el director decida qué pasa con un 1", async () => {
  const a = crear("plantillas", "Contrabandista"); await a.update({ "system.puntos.personaje": 0 });
  const n = Math.floor(a.system.atributo("per") / 3), plano = a.system.atributo("per") % 3;
  dados.push(...Array(n - 1).fill(5), 1); decision = "restar";
  const r = await T.tirarAtributo(a, "per", { rapido: true, proceso: true, numero: 5 * (n - 1) + plano }); decision = "normal";
  assert.equal(r.total, 5 * (n - 2) + plano); assert(r.total < r.datos.dif);
});
await prueba("la defensa de una nave sigue a la tarjeta y los escudos perdidos no protegen", async () => {
  const x = crear("naves", "Ala-X"), pj = crear("plantillas", "Piloto temerario");
  await game.swd6.esquivarVehiculo(x, pj); const antes = x.system.turno.distancia.valor || 0; if (flags().salvaje[0] === 1) await pulsar("uno", { valor: "normal" });
  dados.length = 0; dados.push(4); await pulsar("pp"); assert.equal(x.system.turno.distancia.valor, T.totalDe(flags())); assert(x.system.turno.distancia.valor > antes);
  await x.update({ "system.escudos": { frontal: 1, perdidos: 3 } }); await T.resistir(x, { total: 10, tipo: "energia", escala: "caza" }); assert(!flags().mods.some(t => /Escudo/.test(t)));
});
await prueba("herramientas del director y ajustes", async () => {
  ajustes.set("swd6redux.dificultadAleatoria", true); const a = crear("plantillas", "Contrabandista");
  await T.tirarAtributo(a, "per", { rapido: true, nivel: "dificil" }); assert(flags().dif > 0); ajustes.set("swd6redux.dificultadAleatoria", false);
  await game.swd6.pedirTirada(); assert(flags().peticion); game.user.character = a; await pulsar("pedida"); game.user.character = null;
  await game.swd6.tiradaRapida(); game.actors.push(a); await game.swd6.repartirPuntos();
  for (const m of mensajes) assert(!/undefined|NaN|\[object/.test(m.content), m.content);
});
console.log(`Foundry v${game.release.generation}: ${hechas} pruebas superadas, ${mensajes.length} tarjetas dibujadas.`);
