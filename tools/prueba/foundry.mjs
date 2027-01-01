/**
 * Imitación mínima de Foundry v13/v14 para ejecutar el código real del sistema fuera del programa.
 * Sirve en Node (pruebas) y en el navegador (revisar el aspecto). No sustituye a probar en Foundry.
 */
export async function montar({ leer, Handlebars, generacion = 13, dialogo }) {
  const G = globalThis, SYS = "swd6redux";
  const clonar = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
  const get = (o, k) => k.split(".").reduce((a, p) => a?.[p], o);
  const set = (o, k, v) => { const p = k.split("."); let a = o; for (const x of p.slice(0, -1)) a = a[x] ??= {}; a[p.at(-1)] = v; };
  const mezclar = (a, b) => { for (const [k, v] of Object.entries(b)) if (v && typeof v === "object" && !Array.isArray(v) && a[k] && typeof a[k] === "object") mezclar(a[k], v); else a[k] = clonar(v); return a; };
  const expandir = o => { const r = {}; for (const [k, v] of Object.entries(o)) set(r, k, v); return r; };

  class Campo { constructor(o = {}) { this.o = o; } ini() { return clonar(this.o.initial); } limpiar(v) { return v === undefined ? this.ini() : v; } }
  class SchemaField extends Campo { constructor(c, o) { super(o); this.c = c; } limpiar(v = {}, r = "") { for (const k of Object.keys(v ?? {})) if (!(k in this.c)) throw new Error(`Campo desconocido ${r}${k}`); return Object.fromEntries(Object.entries(this.c).map(([k, c]) => [k, c.limpiar(v?.[k], `${r}${k}.`)])); } }
  class NumberField extends Campo { limpiar(v, r) { if (v === undefined) return this.ini() ?? 0; let n = Number(v); if (!Number.isFinite(n)) throw new Error(`${r} no es un número: ${v}`); if (this.o.integer) n = Math.round(n); if (this.o.min !== undefined && n < this.o.min || this.o.max !== undefined && n > this.o.max) throw new Error(`${r} fuera de límites: ${n}`); return n; } }
  class StringField extends Campo { limpiar(v, r) { if (v === undefined) return this.ini() ?? ""; if (typeof v !== "string") throw new Error(`${r} no es texto: ${JSON.stringify(v)}`); if (this.o.choices && !this.o.choices.includes(v)) throw new Error(`${r}: «${v}» no es una opción`); if (this.o.validate && !this.o.validate(v)) throw new Error(`${r}: «${v}» no es válido`); return v; } }
  class BooleanField extends Campo { limpiar(v) { return v === undefined ? this.ini() ?? false : !!v; } }
  class ArrayField extends Campo { constructor(e, o) { super(o); this.e = e; } limpiar(v, r) { return (v ?? []).map((x, i) => this.e.limpiar(x, `${r}${i}.`)); } }
  class TypeDataModel { constructor(d, { parent }) { Object.defineProperty(this, "parent", { value: parent }); Object.assign(this, new SchemaField(this.constructor.defineSchema()).limpiar(d)); } prepareDerivedData() {} }

  const registro = G.registro = new Map();
  let n = 0;
  class Coleccion extends Array { get(id) { return this.find(x => x.id === id); } get contents() { return [...this]; } static get [Symbol.species]() { return Array; } }
  class Doc {
    constructor(d, parent = null) {
      this.id = d._id ?? `prueba${String(++n).padStart(10, "0")}`; this.parent = parent; this.isOwner = true; this.sort = d.sort ?? 0; this.flags = clonar(d.flags ?? {});
      this._f = clonar({ name: d.name, type: d.type, img: d.img, system: d.system ?? {}, prototypeToken: d.prototypeToken });
      this.uuid = `${parent ? `${parent.uuid}.` : ""}${this.constructor.documentName}.${this.id}`;
      registro.set(this.uuid, this);
    }
    preparar() { const { system, ...r } = this._f; this._source = r; Object.assign(this, r); const M = CONFIG[this.constructor.documentName].dataModels[this.type]; if (!M) throw new Error(`Tipo sin modelo: ${this.type}`); this.system = new M(system, { parent: this }); this.prepareBaseData(); }
    prepareBaseData() {}
    toObject() { return { _id: this.id, ...clonar(this._f) }; }
    toDragData() { return { type: this.constructor.documentName, uuid: this.uuid }; }
    updateSource(d) { mezclar(this._f, d); }
    async update(d) { mezclar(this._f, expandir(d)); this.preparar(); this.system.prepareDerivedData(); this.parent?.preparar(); this.alCambiar?.(d); return this; }
    static getDefaultArtwork() { return {}; }
  }
  G.Item = class Item extends Doc {
    static documentName = "Item"; static implementation = { fromDropData: async d => registro.get(d.uuid) };
    get actor() { return this.parent; }
    async delete() { this.parent.items.splice(this.parent.items.indexOf(this), 1); this.parent.preparar(); }
  };
  G.Actor = class Actor extends Doc {
    static documentName = "Actor"; static implementation = {};
    statuses = new Set(); items = new Coleccion();
    static crear(d) { const a = new CONFIG.Actor.documentClass(d); for (const i of d.items ?? []) a.items.push(new CONFIG.Item.documentClass(i, a)); a.preparar(); return a; }
    preparar() { super.preparar(); for (const i of this.items) { i.preparar(); i.system.prepareDerivedData(); } this.system.prepareDerivedData(); }
    async createEmbeddedDocuments(t, ds) { const r = ds.map(d => { const { _id, ...x } = d; return new CONFIG.Item.documentClass({ img: CONFIG.Item.documentClass.getDefaultArtwork(d).img, ...x }, this); }); this.items.push(...r); this.preparar(); return r; }
    async updateEmbeddedDocuments(t, ds) { for (const { _id, ...d } of ds) await this.items.get(_id).update(d); }
    async deleteEmbeddedDocuments(t, ids) { for (const id of ids) await this.items.get(id).delete(); }
    async toggleStatusEffect(id, { active }) { this.statuses[active ? "add" : "delete"](id); }
    getActiveTokens() { return []; }
  };
  G.Combat = class { constructor(c) { this.combatants = c; this.round = 1; this.started = true; this.id = "combate"; } async updateEmbeddedDocuments(t, ds) { for (const d of ds) Object.assign(this.combatants.find(c => c.id === d._id), d); } async update() {} };

  // Dados: G.dados fuerza los próximos resultados
  G.dados = [];
  const d6 = () => G.dados.shift() ?? 1 + Math.floor(Math.random() * 6);
  G.Roll = class {
    constructor(f) { this.formula = f; }
    async evaluate() {
      const f = this.formula.replace(/\[[^\]]*\]/g, "").replace(/\s/g, "");
      if (!/^(\d+d6(x6)?|\d+)([+*](\d+d6(x6)?|\d+))*$/.test(f)) throw new Error(`Fórmula no admitida: ${this.formula}`);
      this.dice = [];
      const valor = t => { const m = /^(\d+)d6(x6)?$/.exec(t); if (!m) return Number(t); const r = []; for (let i = 0; i < Number(m[1]); i++) { let v; do { v = d6(); r.push({ result: v }); } while (m[2] && v === 6); } this.dice.push({ results: r }); return r.reduce((a, x) => a + x.result, 0); };
      this.total = f.split("+").reduce((a, s) => a + s.split("*").reduce((x, t) => x * valor(t), 1), 0);
      return this;
    }
  };

  const mensajes = G.mensajes = [];
  G.ChatMessage = {
    getSpeaker: ({ actor }) => ({ alias: actor?.name ?? "Director" }),
    create: async d => { const m = { ...d, id: `m${mensajes.length}`, visible: true, isAuthor: true, async update(c) { for (const [k, v] of Object.entries(c)) set(this, k, v); this.alCambiar?.(); await G.Hooks.call("updateChatMessage", this); } }; mensajes.push(m); return m; }
  };
  G.CONFIG = { Actor: { dataModels: {}, documentClass: G.Actor }, Item: { dataModels: {}, documentClass: G.Item }, Combat: {}, sounds: { dice: "" }, Dice: {} };
  const ajustes = new Map();
  if (generacion >= 14) { CONFIG.ChatMessage = { modes: { public: {}, gm: {}, blind: {}, self: {} } }; ajustes.set("core.messageMode", "public"); ChatMessage.applyMode = (d, m) => ({ ...d, modo: m }); }
  else { ajustes.set("core.rollMode", "publicroll"); ChatMessage.applyRollMode = (d, m) => { d.modo = m; }; }
  G.avisos = [];
  G.ui = { notifications: Object.fromEntries(["info", "warn", "error"].map(k => [k, m => { G.avisos.push(m); }])) };
  const ganchos = new Map();
  G.Hooks = { on: (k, f) => { ganchos.set(k, [...(ganchos.get(k) ?? []), f]); return f; }, off: (k, f) => ganchos.set(k, ganchos.get(k).filter(x => x !== f)), once: (k, f) => ganchos.set(k, [...(ganchos.get(k) ?? []), f]), call: async (k, ...a) => { for (const f of ganchos.get(k) ?? []) await f(...a); } };
  const idioma = JSON.parse(await leer("lang/es.json"));
  G.game = {
    release: { generation: generacion }, settings: { registerMenu() {}, register: (s, k, o) => ajustes.set(`${s}.${k}`, o.default), get: (s, k) => { if (!ajustes.has(`${s}.${k}`)) throw new Error(`Ajuste sin registrar: ${s}.${k}`); return ajustes.get(`${s}.${k}`); }, set: (s, k, v) => ajustes.set(`${s}.${k}`, v) },
    i18n: { lang: "es", translations: idioma, has: k => typeof get(idioma, k) === "string", localize: k => get(idioma, k) ?? k, format: (k, d = {}) => (get(idioma, k) ?? k).replace(/\{(\w+)\}/g, (m, n) => (n in d ? d[n] : m)) }, user: { isGM: true, targets: new Set(), character: null, id: "yo" }, users: { activeGM: { isSelf: true } }, actors: new Coleccion(), packs: new Map(), messages: { contents: mensajes }, macros: new Coleccion(), combats: new Map()
  };
  G.canvas = { ready: false, tokens: { controlled: [] } };
  G.fromUuid = async u => registro.get(u) ?? null;
  G.fromUuidSync = u => registro.get(u) ?? null;

  const H = { eq: (a, b) => a === b, ne: (a, b) => a !== b, gt: (a, b) => a > b, not: a => !a, and: (...a) => a.slice(0, -1).every(Boolean), or: (...a) => a.slice(0, -1).some(Boolean), checked: v => (v ? "checked" : ""), numberFormat: (v, o) => `${o.hash.sign && v >= 0 ? "+" : ""}${v}` };
  for (const [k, f] of Object.entries(H)) Handlebars.registerHelper(k, f);
  Handlebars.registerHelper("localize", (k, o) => (o?.hash && Object.keys(o.hash).length ? G.game.i18n.format(k, o.hash) : G.game.i18n.localize(k)));
  const cache = new Map();
  const plantilla = async r => { if (!cache.has(r)) cache.set(r, Handlebars.compile(await leer(r.replace(`systems/${SYS}/`, "")))); return cache.get(r); };
  const instancias = [];
  const variables = new Map();
  G.location ??= { origin: "http://foundry" };
  G.document ??= { variables, documentElement: { classList: { toggle() {} }, style: { setProperty: (k, v) => variables.set(k, v), removeProperty: k => variables.delete(k) } } };
  class ApplicationV2 { constructor(o = {}) { this.options = o; this.document = o.document; } get isEditable() { return true; } async _prepareContext() { return {}; } _onRender() {} render() { return this; } _processFormData(e, f, d) { return expandir(d.object); } }
  G.foundry = {
    utils: { getProperty: get, setProperty: set, hasProperty: (o, k) => get(o, k) !== undefined || k in o || Object.keys(o).some(x => x.startsWith(`${k}.`)), deepClone: clonar, escapeHTML: s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`) },
    data: { fields: { SchemaField, NumberField, StringField, BooleanField, HTMLField: StringField, ArrayField } }, abstract: { TypeDataModel },
    applications: {
      api: { ApplicationV2, HandlebarsApplicationMixin: B => class extends B {}, DialogV2: { wait: o => dialogo(o), confirm: async () => true } },
      sheets: { ActorSheetV2: class extends ApplicationV2 { get actor() { return this.document; } async _onDropItem(e, i) { return this.actor.createEmbeddedDocuments("Item", [i.toObject()]); } }, ItemSheetV2: class extends ApplicationV2 { get item() { return this.document; } } },
      apps: { DocumentSheetConfig: { registerSheet: (d, s, c, o) => instancias.push({ c, o }) } },
      handlebars: { renderTemplate: async (r, c) => (await plantilla(r))(c), loadTemplates: async rs => { for (const r of rs) Handlebars.registerPartial(r, await leer(r.replace(`systems/${SYS}/`, ""))); } },
      ux: { TextEditor: { implementation: { enrichHTML: async t => t } } }
    }
  };
  return { hojas: instancias, ajustes, plantilla, Coleccion };
}
