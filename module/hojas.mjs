import * as R from "./reglas.mjs";
import { RUTA, SYS, enriquecer, confirmar, formulario, opciones } from "./util.mjs";
import * as T from "./tiradas.mjs";
import * as A from "./acciones.mjs";
import { lamina } from "./laminas.mjs";
import { t as tr } from "./i18n.mjs";

import { delFormulario, listaViva } from "./guardado.mjs";
const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2, ItemSheetV2 } = foundry.applications.sheets;
const porNombre = (a, b) => a.name.localeCompare(b.name, "es");
const item = (hoja, n) => hoja.actor.items.get(n.closest("[data-item]")?.dataset.item);

/** Base de las hojas de actor: pestañas, objetos, contadores y arrastre. */
class HojaBase extends HandlebarsApplicationMixin(ActorSheetV2) {
  /** Lo que el esquema rechazaría se ajusta o se queda como estaba: un solo valor malo no puede dejar la hoja sin guardar. */
  _processFormData(ev, form, fd) { return delFormulario(this, super._processFormData(ev, form, fd)); }
  static DEFAULT_OPTIONS = {
    classes: ["swd6", "swd6-hoja"], form: { submitOnChange: true }, window: { resizable: true },
    actions: {
      pestana(ev, b) { this.tab = b.dataset.tab; this.#pintarPestanas(); },
      contador(ev, b) {
        const k = b.dataset.campo, v = foundry.utils.getProperty(this.actor, k) + Number(b.dataset.paso);
        return this.actor.update({ [k]: Math.max(Number(b.dataset.min ?? 0), v) });
      },
      editar(ev, b) { item(this, b)?.sheet.render({ force: true }); },
      async borrar(ev, b) { const i = item(this, b); if (i && (ev.shiftKey || await confirmar(tr("swd6redux.UI.EliminarName", { name: i.name }), tr("swd6redux.UI.SeQuitaraNameDeName2", { name: foundry.utils.escapeHTML(i.name), name2: foundry.utils.escapeHTML(this.actor.name) })))) await i.delete(); },
      crear(ev, b) { return this.actor.createEmbeddedDocuments("Item", [{ name: tr("swd6redux.UI.NuevoObjetoTipo", { tipo: b.dataset.nombre ?? b.dataset.tipo }), type: b.dataset.tipo, system: b.dataset.clase ? { clase: b.dataset.clase } : {} }], { renderSheet: true }); },
      mostrar(ev, b) { return item(this, b)?.publicar(); },
      equipar(ev, b) { const i = item(this, b); return i.update({ "system.equipada": !i.system.equipada }); },
      recargar(ev, b) { return item(this, b)?.recargar(); },
      cantidad(ev, b) { const i = item(this, b); return i.update({ "system.cantidad": Math.max(0, i.system.cantidad + Number(b.dataset.paso)) }); },
      desplegar(ev, b) { const n = b.closest("[data-item]"); n.classList.toggle("abierto"); this.abiertos[n.classList.contains("abierto") ? "add" : "delete"](n.dataset.item); b.setAttribute("aria-expanded", n.classList.contains("abierto")); },
      limpiarTurno() { return this.actor.limpiarTurno(); },
      retrato() { new foundry.applications.apps.FilePicker.implementation({ type: "image", current: this.actor.img, callback: img => this.actor.update({ img }) }).render({ force: true }); }
    }
  };

  tab = null;
  filtro = "";
  abiertos = new Set();

  #pintarPestanas() {
    this.element.querySelector(".hoja").dataset.vista = this.tab;
    for (const n of this.element.querySelectorAll("[data-tab]")) {
      const on = n.dataset.tab === this.tab;
      n.classList.toggle("activa", on);
      if (n.matches("button")) n.setAttribute("aria-selected", on);
    }
  }

  async _prepareContext(o) {
    const ctx = await super._prepareContext(o), a = this.actor;
    const objetos = {};
    for (const i of [...a.items].sort((x, y) => x.sort - y.sort || porNombre(x, y))) (objetos[i.type] ??= []).push(i);
    if (!this.pestanas.some(p => p.id === this.tab)) this.tab = this.pestanas[0].id;
    return Object.assign(ctx, {
      actor: a, system: a.system, lamina: lamina(a)?.lamina, editable: this.isEditable, dj: game.user.isGM, objetos, vista: this.tab, tipo: a.type,
      pestanas: this.pestanas.map(p => ({ ...p, activa: p.id === this.tab })), tab: Object.fromEntries(this.pestanas.map(p => [p.id, p.id === this.tab ? "activa" : ""]))
    });
  }

  async _notas(i) { return enriquecer(i.system.notas ?? i.system.capacidades ?? "", i); }

  _onRender(ctx, o) {
    super._onRender?.(ctx, o);
    const el = this.element;
    // Los objetos se arrastran a la barra de macros o a otra hoja
    el.querySelectorAll("li[data-item]").forEach(n => {
      n.draggable = true;
      n.addEventListener("dragstart", ev => { ev.stopPropagation(); ev.dataTransfer.setData("text/plain", JSON.stringify(this.actor.items.get(n.dataset.item).toDragData())); });
    });
    // Lo que estaba desplegado sigue desplegado al volver a dibujar
    for (const id of this.abiertos) { const n = el.querySelector(`li.objeto[data-item="${id}"]`); n?.classList.add("abierto"); n?.querySelector("[aria-expanded]")?.setAttribute("aria-expanded", true); }
    el.querySelectorAll("input.led").forEach(n => n.addEventListener("focus", () => n.select()));
    el.querySelectorAll("[data-arrastre]").forEach(n => {
      n.draggable = true;
      n.addEventListener("dragstart", ev => { ev.stopPropagation(); ev.dataTransfer.setData("text/plain", JSON.stringify({ type: SYS, ...n.dataset, actor: this.actor.uuid })); });
    });
    el.querySelectorAll("[data-item-campo]").forEach(n => n.addEventListener("change", ev => {
      ev.stopPropagation();
      const v = n.type === "number" ? Number(n.value) : n.value;
      if (n.dataset.codigo !== undefined && !R.esCodigo(v)) { ui.notifications.error(tr("swd6redux.UI.EscribeUnCodigoDeDadosPor")); n.value = foundry.utils.getProperty(item(this, n), n.dataset.itemCampo); return; }
      item(this, n)?.update({ [n.dataset.itemCampo]: v });
    }));
    const b = el.querySelector("[data-filtro]");
    if (b) {
      const filtrar = () => {
        this.filtro = b.value.toLowerCase();
        el.querySelectorAll("[data-nombre]").forEach(n => { n.hidden = !!this.filtro && !n.dataset.nombre.toLowerCase().includes(this.filtro); });
        let hay = false;
        el.querySelectorAll(".atributos > .atributo").forEach(n => { const si = !this.filtro || !!n.querySelector("li:not([hidden])"); n.hidden = !si; hay ||= si; });
        el.querySelector("[data-sin-resultados]").hidden = hay;
      };
      b.value = this.filtro; filtrar();
      b.addEventListener("input", filtrar); b.addEventListener("change", ev => ev.stopPropagation());
    }
  }

  async _onDropItem(ev, it) {
    const doc = it instanceof Item ? it : await Item.implementation.fromDropData(it);
    if (doc?.type === "especie" && this.actor.type === "personaje" && this.actor.isOwner) return this.actor.aplicarEspecie(doc);
    if (doc?.type === "habilidad" && !doc.system.padre && doc.parent !== this.actor && this.actor.items.some(i => i.type === "habilidad" && i.name === doc.name)) return ui.notifications.info(`${this.actor.name} ya tiene ${doc.name}.`);
    return super._onDropItem(ev, it);
  }
}

/* ================ Personajes, PNJ y criaturas ================ */

export class HojaPersona extends HojaBase {
  static DEFAULT_OPTIONS = {
    classes: ["swd6-persona"], position: { width: 1080, height: 940 },
    actions: {
      atributo(ev, b) { return T.tirarAtributo(this.actor, b.dataset.k, { rapido: ev.shiftKey }); },
      habilidad(ev, b) { return T.tirarHabilidad(this.actor, item(this, b), { rapido: ev.shiftKey }); },
      fuerzaTirar(ev, b) { return T.tirarFuerza(this.actor, b.dataset.k, { rapido: ev.shiftKey }); },
      atacar(ev, b) { return T.atacar(item(this, b), { rapido: ev.shiftKey }); },
      pelear() {
        const a = this.actor;
        const doc = a.items.find(i => i.type === "arma" && i.name === "Pelear") ?? null;
        return doc ? T.atacar(doc) : a.createEmbeddedDocuments("Item", [{ name: tr("swd6redux.UI.Pelear"), type: "arma", img: `${RUTA}/icons/ui/fulguro-punch.svg`, system: { clase: "cuerpo", habilidad: "Pelear", dano: "FOR", dificultad: tr("swd6redux.UI.MuyFacil"), tipoDano: "fisico", notas: `<p>${tr("swd6redux.UI.AtaqueSinArmasDificultadMuyFacil")}</p>` } }]).then(([i]) => T.atacar(i));
      },
      reaccion(ev, b) { return T.reaccionar(this.actor, b.dataset.k, { rapido: ev.shiftKey }); },
      mover() { return A.mover(this.actor); },
      curar() { return A.curar(this.actor); },
      herida(ev, b) { const n = Number(b.dataset.n), s = this.actor.system.salud; return this.actor.update({ "system.salud.nivel": s.nivel === n ? Math.max(0, n - 1) : n, "system.salud.mortalTurnos": 0, "system.salud.estable": false }); },
      aturdido() { const s = this.actor.system.salud, on = s.aturdidoTurnos > 0 || s.aturdidos > 0; return this.actor.update({ "system.salud.aturdidoTurnos": on ? 0 : 2, "system.salud.aturdidos": on ? 0 : 1 }); },
      inconsciente() { return this.actor.update({ "system.salud.inconsciente": !this.actor.system.salud.inconsciente }); },
      puntoFuerza() { return this.actor.gastarFuerza(); },
      oscuro() { return this.actor.ganarOscuro(1); },
      invocar() { return A.invocarOscuro(this.actor); },
      poder(ev, b) { return A.usarPoder(this.actor, item(this, b)); },
      activo(ev, b) { const i = item(this, b); return i.update({ "system.activo": !i.system.activo }); },
      usarEquipo(ev, b) { const i = item(this, b); return i.system.paqmed ? A.curar(this.actor) : i.publicar(); },
      anadirHabilidad(ev, b) { return A.anadirHabilidad(this.actor, b.dataset.k); },
      mejorar(ev, b) { const d = b.dataset; return A.mejorar(this.actor, { item: item(this, b), atributo: d.atributo, fuerza: d.fuerza, movimiento: d.movimiento }); },
      modo() { this.modoMejora = !this.modoMejora; return this.render(); },
      creditos() { return A.creditosIniciales(this.actor); },
      especie() { const i = this.actor.items.find(x => x.type === "especie"); return i ? i.sheet.render({ force: true }) : game.packs.get(`${SYS}.especies`)?.render({ force: true }); },
      compendio(ev, b) { return game.packs.get(`${SYS}.${b.dataset.pack}`)?.render({ force: true }); }
    }
  };
  static PARTS = { hoja: { template: `${RUTA}/templates/actor/persona.hbs`, scrollable: [""] } };

  modoMejora = false;

  get pestanas() {
    const t = this.actor.type, l = [{ id: "mando", icono: "crosshair", label: t === "personaje" ? tr("swd6redux.UI.PuestoDeMando") : tr("swd6redux.UI.Mando") }, { id: "equipo", icono: "knapsack", label: t === "criatura" ? tr("swd6redux.UI.ArmasYArmadura") : tr("swd6redux.UI.Equipo") }];
    if (t === "personaje" || this.actor.system.fuerza.percibe || this.actor.items.some(i => i.type === "poder")) l.push({ id: "fuerza", icono: "star-swirl", label: tr("swd6redux.UI.Fuerza") });
    l.push({ id: "ficha", icono: "open-book", label: t === "personaje" ? tr("swd6redux.UI.Historial") : tr("swd6redux.UI.Notas") });
    if (t === "personaje") l.push({ id: "creacion", icono: "checklist", label: tr("swd6redux.UI.Creacion") });
    return l;
  }

  async _prepareContext(o) {
    const c = await super._prepareContext(o), a = this.actor, s = a.system, pj = a.type === "personaje";
    const hs = c.objetos.habilidad ?? [], pen = s.mods.reduce((x, m) => x + m.puntos, 0) - 3 * (s.turno.acciones - 1);
    const ks = Object.keys(R.ATRIBUTOS).filter(k => a.type !== "criatura" || s.atributo(k) > 0);
    const fila = i => ({ i, codigo: i.system.codigo, mejorada: R.puntos(i.system.mejora) > 0, corto: i.system.padre ? i.name.slice(i.system.padre.length + 2) : i.name });
    c.atributos = ks.map(k => {
      const suyas = hs.filter(i => i.system.atributo === k).sort(porNombre), base = suyas.filter(i => !i.system.padre);
      const filas = base.map(i => ({ ...fila(i), esp: suyas.filter(e => e.system.padre === i.name).map(fila) }));
      const sueltas = suyas.filter(e => e.system.padre && !base.some(i => i.name === e.system.padre)).map(e => ({ ...fila(e), corto: e.name }));
      return { k, label: R.ATRIBUTOS[k], valor: s.atributos[k].valor, filas: [...filas, ...sueltas] };
    });
    // Dos paneles, uno a cada lado del visor
    const mitad = Math.ceil(c.atributos.length / 2);
    c.columnas = [c.atributos.slice(0, mitad), c.atributos.slice(mitad)];
    c.mejora = this.modoMejora && pj && this.isEditable;
    c.pj = pj; c.criatura = a.type === "criatura";
    c.heridas = R.HERIDAS.slice(1).map((label, i) => ({ n: i + 1, label, on: s.salud.nivel === i + 1 }));
    c.aturdido = s.salud.aturdidoTurnos > 0 || s.salud.aturdidos > 0;
    c.penal = pen ? R.codigo(pen) : ""; c.penalTexto = [...s.mods.map(m => `${m.etiqueta} ${R.codigo(m.puntos)}`), ...(s.turno.acciones > 1 ? [`${s.turno.acciones} acciones ${R.codigo(-3 * (s.turno.acciones - 1))}`] : [])].join(", ");
    c.reacciones = Object.entries(T.REACCIONES).filter(([k]) => k !== "espadas" || hs.some(i => i.name === "Espadas láser")).map(([k, x]) => ({ k, label: x.label, codigo: R.codigo(T.buscarHabilidad(a, x.label).puntos) }));
    c.defensas = [["A distancia", s.turno.distancia], [tr("swd6redux.UI.CuerpoACuerpo"), s.turno.cuerpo]].filter(d => d[1].valor).map(([label, d]) => ({ label, ...d }));
    c.proteccion = { fisico: R.codigo(s.atributo("for") + s.armadura.fisico), energia: R.codigo(s.atributo("for") + s.armadura.energia) };
    c.armas = await Promise.all((c.objetos.arma ?? []).map(async i => {
      const h = T.buscarHabilidad(a, i.system.habilidad || "Pelear", i.system.especializacion);
      return { i, s: i.system, ataque: h ? R.codigo(h.puntos + R.puntos(i.system.control)) : "", dano: i.system.tieneDano ? R.codigo(T.puntosDano(i.system.dano, a, { max: i.system.danoMax })) : "", notas: await this._notas(i), cargas: i.system.municion.max > 0 };
    }));
    c.armaduras = await Promise.all((c.objetos.armadura ?? []).map(async i => ({ i, s: i.system, notas: await this._notas(i), estado: ["", tr("swd6redux.UI.LigeramenteDanada"), tr("swd6redux.UI.ModeradamenteDanada"), tr("swd6redux.UI.Inutilizable"), tr("swd6redux.UI.Destruida")][i.system.dano] })));
    c.equipo = await Promise.all((c.objetos.equipo ?? []).map(async i => ({ i, s: i.system, notas: await this._notas(i) })));
    c.poderes = await Promise.all((c.objetos.poder ?? []).map(async i => ({ i, s: i.system, usa: i.system.habilidades.map(h => R.FUERZA[h]).join(", "), notas: await this._notas(i) })));
    c.rasgos = await Promise.all((c.objetos.rasgo ?? []).map(async i => ({ i, s: i.system, clase: { ventaja: tr("swd6redux.UI.Ventaja"), desventaja: tr("swd6redux.UI.Desventaja"), tecnica: tr("swd6redux.UI.Tecnica") }[i.system.tipo], notas: await this._notas(i) })));
    c.fuerza = Object.entries(R.FUERZA).map(([k, label]) => ({ k, label, valor: s.fuerza[k], tiene: R.puntos(s.fuerza[k]) >= 3 }));
    c.carga = { max: s.atributo("for"), lleva: ["arma", "armadura", "equipo"].reduce((n, t) => n + (c.objetos[t] ?? []).reduce((x, i) => x + (i.name === "Pelear" ? 0 : i.system.cantidad ?? 1), 0), 0) };
    c.carga.exceso = c.carga.lleva > c.carga.max;
    if (pj) {
      c.recuento = A.recuento(a);
      c.especie = c.objetos.especie?.[0] ?? null;
      c.limites = ks.map(k => ({ k, label: R.ATRIBUTOS[k], valor: s.atributos[k].valor, min: c.especie?.system.atributos[k].min || "2D", max: c.especie?.system.atributos[k].max || "4D" }));
      c.textos = [["historial", "Historial"], ["personalidad", "Personalidad"], ["objetivos", "Objetivos"], ["conexion", tr("swd6redux.UI.ConexionConOtrosPersonajes")], ["descripcion", tr("swd6redux.UI.DescripcionFisica")], ["capacidades", tr("swd6redux.UI.CapacidadesEspeciales")], ["notas", "Notas"]].map(([k, label]) => ({ k: `system.${k}`, label, valor: s[k] }));
    } else c.textos = [{ k: "system.notas", label: tr("swd6redux.UI.Notas"), valor: s.notas }];
    for (const t of c.textos) t.html = await enriquecer(t.valor, a);
    c.escalas = opciones(R.ESCALAS, s.escala);
    return c;
  }

  _onRender(ctx, o) {
    super._onRender(ctx, o);
    this.element.classList.toggle("bando-pj", this.actor.type === "personaje");
    this.element.classList.toggle("bando-pnj", this.actor.type !== "personaje");
  }
}

/* ================ Vehículos y naves ================ */

export class HojaVehiculo extends HojaBase {
  static DEFAULT_OPTIONS = {
    classes: ["swd6-vehiculo"], position: { width: 1000, height: 900 },
    actions: {
      async pilotar() { const q = await this.quien(this.actor.system.habilidad, "Pilotar"); return q && A.mover(q.actor, { vehiculo: this.actor, puntos: q.puntos }); },
      async esquivar() { const q = await this.quien(this.actor.system.habilidad, "Esquivar"); return q && A.esquivarVehiculo(this.actor, q.actor, q.puntos); },
      async escudos() { const q = await this.quien(this.actor.system.escala === "capital" ? tr("swd6redux.UI.EscudosDeNavesCapitales") : tr("swd6redux.UI.EscudosNavales"), tr("swd6redux.UI.DesplegarEscudos")); return q && A.desplegarEscudos(this.actor, q.actor, q.puntos); },
      async astrogracion() { const q = await this.quien(tr("swd6redux.UI.Astrogracion"), tr("swd6redux.UI.Astrogracion")); return q && A.astrogracion(this.actor, q.actor, q.puntos); },
      async sensor(ev, b) {
        const q = await this.quien("Sensores", "Sensores");
        if (!q) return;
        const [alcance, dados] = this.actor.system.sensores[b.dataset.k].split("/"), h = q.actor ? T.buscarHabilidad(q.actor, "Sensores") : { puntos: q.puntos, limite: "ninguno" }, fijo = q.puntos != null;
        return T.tirar(q.actor ?? this.actor, { titulo: tr("swd6redux.UI.SensoresP", { p: b.dataset.label.toLowerCase() }), puntos: h.puntos, limite: h.limite, equipo: [{ etiqueta: tr("swd6redux.UI.Sensores"), puntos: R.puntos(dados) }], nivel: "moderada", nota: tr("swd6redux.UI.AlcanceAlcanceUnidadesEspaciales", { alcance }), sinEstado: fijo, siempre: fijo, sinFuerza: fijo });
      },
      async disparar(ev, b) { const i = item(this, b), q = await this.quien(i.system.habilidad, i.name, i.system.especializacion); return q && T.atacar(i, { quien: q.actor, puntosFijos: q.puntos, atm: this.atmosfera }); },
      atmosfera() { this.atmosfera = !this.atmosfera; return this.render(); },
      nivelDano(ev, b) { const n = Number(b.dataset.n), v = this.actor.system.dano.nivel; return this.actor.update({ "system.dano.nivel": v === n ? n - 1 : n }); },
      async reparar() { if (await confirmar(tr("swd6redux.UI.RepararTodo"), tr("swd6redux.UI.SeEliminanLosDanosAveriasEscudos"))) await this.actor.update({ "system.dano": { nivel: 0, maniobra: 0, movimiento: 0, ionizados: 0, ionTurnos: 0, congelado: 0, averias: "" }, "system.escudos.perdidos": 0 }); },
      quitarTripulante(ev, b) { return this.actor.update({ "system.tripulantes": this.actor.system.tripulantes.filter((_, i) => i !== Number(b.dataset.n)) }); },
      async abrirTripulante(ev, b) { (await fromUuid(b.dataset.uuid))?.sheet.render({ force: true }); },
      quitarHabilidad(ev, b) { return this.actor.update({ "system.habilidadesTripulacion": listaViva(this, "system.habilidadesTripulacion").filter((_, i) => i !== Number(b.dataset.n)) }); },
      nuevaHabilidad() { return this.actor.update({ "system.habilidadesTripulacion": [...listaViva(this, "system.habilidadesTripulacion"), { habilidad: this.actor.system.habilidad || "Sensores", especializacion: "", codigo: "3D" }] }); }
    }
  };
  static PARTS = { hoja: { template: `${RUTA}/templates/actor/vehiculo.hbs`, scrollable: [""] } };

  atmosfera = false;
  get pestanas() { return [{ id: "mando", icono: "steering-wheel", label: this.actor.type === "nave" ? tr("swd6redux.UI.Puente") : tr("swd6redux.UI.Mandos") }, { id: "armas", icono: "target-laser", label: tr("swd6redux.UI.Armas") }, { id: "tripulacion", icono: "person", label: tr("swd6redux.UI.Tripulacion") }, { id: "ficha", icono: "open-book", label: tr("swd6redux.UI.Datos") }]; }

  /** Quién realiza la acción: un tripulante o la tripulación genérica del manual. */
  async quien(habilidad, titulo, esp = "") {
    const s = this.actor.system, gen = s.habilidadesTripulacion.find(h => h.habilidad === habilidad) ?? s.habilidadesTripulacion.find(h => h.habilidad === "*");
    const ops = {};
    for (const t of s.tripulantes) { const a = await fromUuid(t.uuid); if (a?.isOwner) { const h = T.buscarHabilidad(a, habilidad, esp); if (h) ops[t.uuid] = `${a.name}: ${R.codigo(h.puntos)}`; } }
    if (gen) ops.generica = tr("swd6redux.UI.TripulacionGenericaCodigo", { codigo: gen.codigo });
    const ks = Object.keys(ops);
    if (!ks.length) { ui.notifications.warn(tr("swd6redux.UI.NadieABordoPuedeUsarP", { p: habilidad || "esta habilidad" })); return null; }
    let k = ks[0];
    if (ks.length > 1) {
      const r = await formulario({ titulo, boton: tr("swd6redux.UI.Continuar"), ancho: 360, contenido: `<label class="campo"><span>${tr("swd6redux.UI.QuienActua")}</span><select name="q">${opciones(ops, k)}</select></label>` });
      if (!r) return null;
      k = r.q;
    }
    return k === "generica" ? { actor: null, puntos: R.puntos(gen.codigo) } : { actor: await fromUuid(k) };
  }

  async _prepareContext(o) {
    const c = await super._prepareContext(o), s = this.actor.system;
    c.nave = this.actor.type === "nave"; c.atmosfera = this.atmosfera;
    c.maniobra = R.codigo(s.maniobraActual); c.escudosAct = R.codigo(s.escudosActuales);
    c.danos = R.DANO_VEHICULO.slice(1).map((label, i) => ({ n: i + 1, label, on: s.dano.nivel === i + 1 }));
    c.perdida = R.PERDIDA_MOVIMIENTO[s.dano.movimiento];
    c.maniobraPerdida = s.dano.maniobra ? R.codigo(s.dano.maniobra) : "";
    c.velocidades = Object.entries(R.VELOCIDADES).map(([k, v], i) => ({ label: v.label, valor: Math.ceil((c.nave && s.espacio ? s.espacio : s.movimiento) * v.factor), fuera: i > 3 - s.dano.movimiento }));
    c.arcos = [["frontal", "Frontal"], ["izquierdo", "Izquierdo"], ["derecho", "Derecho"], ["trasero", "Trasero"]].map(([k, label]) => ({ k, label, v: s.escudos[k] }));
    c.sensores = [["pasivo", "Pasivo"], ["exploracion", tr("swd6redux.UI.Exploracion")], ["busqueda", tr("swd6redux.UI.Busqueda")], ["enfocados", "Enfocados"]].map(([k, label]) => ({ k, label, v: s.sensores[k] }));
    c.armas = await Promise.all((c.objetos.arma ?? []).map(async i => ({ i, s: i.system, alcance: this.atmosfera ? i.system.alcanceAtmTexto : i.system.alcanceTexto, notas: await this._notas(i), cargas: i.system.municion.max > 0 })));
    c.escalas = opciones(R.ESCALAS, s.escala);
    c.habilidades = opciones(Object.fromEntries([["", "—"], ...CONFIG.SWD6.habilidades.filter(h => h.atributo === "mec").map(h => [h.nombre, h.nombre])]), s.habilidad);
    c.datos = [["clase", "Tipo"], ["tamano", tr("swd6redux.UI.Tamano")], ["tripulacion", tr("swd6redux.UI.Tripulacion")], ["pasajeros", "Pasajeros"], ["carga", tr("swd6redux.UI.CapacidadDeCarga")], ...(c.nave ? [["autonomia", tr("swd6redux.UI.Autonomia")], ["computadora", tr("swd6redux.UI.ComputadoraDeNavegacion")]] : [["cobertura", "Cobertura"], ["techo", tr("swd6redux.UI.TechoDeVuelo")]]), ["precio", "Precio"]].map(([k, label]) => ({ k, label, v: s[k] }));
    c.resumen = [["Escala", R.ESCALAS[s.escala].label], ...c.datos.filter(d => ["tamano", "tripulacion", "pasajeros", "cobertura"].includes(d.k)).map(d => [d.label, d.v])].filter(d => d[1]).map(([label, v]) => ({ label, v }));
    c.notas = await enriquecer(s.notas, this.actor);
    return c;
  }

  async _onDropActor(ev, x) {
    const a = x instanceof Actor ? x : await Actor.implementation.fromDropData(x);
    if (!a || a.esVehiculo || !this.isEditable || this.actor.system.tripulantes.some(t => t.uuid === a.uuid)) return null;
    this.tab = "tripulacion";
    return this.actor.update({ "system.tripulantes": [...this.actor.system.tripulantes, { uuid: a.uuid, nombre: a.name, img: a.img }] });
  }

  _processFormData(ev, form, fd) {
    const d = super._processFormData(ev, form, fd);
    const h = d.system?.habilidadesTripulacion;
    if (h && !Array.isArray(h)) d.system.habilidadesTripulacion = Object.values(h);
    return d;
  }
}

/* ================ Objetos ================ */

export class HojaObjeto extends HandlebarsApplicationMixin(ItemSheetV2) {
  /** Lo que el esquema rechazaría se ajusta o se queda como estaba: un solo valor malo no puede dejar la hoja sin guardar. */
  _processFormData(ev, form, fd) { return delFormulario(this, super._processFormData(ev, form, fd)); }
  static DEFAULT_OPTIONS = {
    classes: ["swd6", "swd6-hoja", "swd6-objeto"], form: { submitOnChange: true }, window: { resizable: true }, position: { width: 580, height: 640 },
    actions: {
      mostrar() { return this.item.publicar(); },
      async eliminar() { if (await confirmar(tr("swd6redux.UI.EliminarName", { name: this.item.name }), tr("swd6redux.UI.SeQuitaraNameDeName2", { name: foundry.utils.escapeHTML(this.item.name), name2: foundry.utils.escapeHTML(this.item.actor.name) }))) await this.item.delete(); },
      retrato() { new foundry.applications.apps.FilePicker.implementation({ type: "image", current: this.item.img, callback: img => this.item.update({ img }) }).render({ force: true }); }
    }
  };
  static PARTS = { hoja: { template: `${RUTA}/templates/item/objeto.hbs`, scrollable: [""] } };

  async _prepareContext(o) {
    const c = await super._prepareContext(o), i = this.item, s = i.system;
    const habs = Object.fromEntries([["", "—"], ...CONFIG.SWD6.habilidades.map(h => [h.nombre, h.nombre]).sort((a, b) => a[1].localeCompare(b[1]))]);
    const sel = (ops, v) => opciones(ops, v);
    return Object.assign(c, {
      item: i, system: s, lamina: lamina(i)?.lamina, tipo: i.type, es: { [i.type]: true }, editable: this.isEditable, propio: this.isEditable && !!i.actor, nombreTipo: game.i18n.localize(`TYPES.Item.${i.type}`), deVehiculo: s.clase === "vehiculo",
      texto: i.type === "especie" ? { k: "system.capacidades", v: s.capacidades, label: tr("swd6redux.UI.Capacidades") } : { k: "system.notas", v: s.notas, label: i.type === "poder" ? tr("swd6redux.UI.Efecto") : tr("swd6redux.UI.NotasDeJuego") },
      html: await enriquecer(s.notas ?? s.capacidades, i),
      sel: {
        atributo: sel(R.ATRIBUTOS, s.atributo), habilidad: sel(habs, s.habilidad), padre: sel(habs, s.padre), escala: sel(R.ESCALAS, s.escala),
        clase: sel({ distancia: "A distancia", cuerpo: tr("swd6redux.UI.CuerpoACuerpo"), explosivo: tr("swd6redux.UI.Explosivo"), vehiculo: tr("swd6redux.UI.DeVehiculoONave") }, s.clase), tipoDano: sel({ energia: tr("swd6redux.UI.Energetico2"), fisico: tr("swd6redux.UI.Fisico") }, s.tipoDano),
        dificultad: sel({ "": tr("swd6redux.UI.SegunAlcance"), ...Object.fromEntries(Object.values(R.DIFICULTADES).map(d => [d.label, d.label])) }, s.dificultad),
        rasgo: sel({ ventaja: tr("swd6redux.UI.Ventaja"), desventaja: tr("swd6redux.UI.Desventaja"), tecnica: tr("swd6redux.UI.TecnicaDeArtesMarciales") }, s.tipo), estado: sel({ 0: tr("swd6redux.UI.Intacta"), 1: tr("swd6redux.UI.LigeramenteDanada"), 2: tr("swd6redux.UI.ModeradamenteDanada"), 3: tr("swd6redux.UI.GravementeDanada"), 4: tr("swd6redux.UI.Destruida") }, s.dano)
      },
      fuerza: i.type === "poder" ? Object.entries(R.FUERZA).map(([k, label]) => ({ k, label, ...s[k], niveles: sel({ "": tr("swd6redux.UI.SegunElTexto"), ...R.DIFICULTADES }, s[k].nivel) })) : [],
      atributos: i.type === "especie" ? Object.entries(R.ATRIBUTOS).map(([k, label]) => ({ k, label, ...s.atributos[k] })) : []
    });
  }
}
