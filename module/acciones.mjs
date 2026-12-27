/** Procedimientos del manual que van más allá de una tirada: Fuerza, curación, movimiento, progreso, astrogración y dirección. */
import * as R from "./reglas.mjs";
import { RUTAS } from "./datos.mjs";
import { plantilla, formulario, opciones, ajuste, esc } from "./util.mjs";
import { tirar, tirarFuerza, tirarHabilidad, tirarAtributo, buscarHabilidad, anunciar, publicar, suma, lanzar, modArmadura } from "./tiradas.mjs";

const niveles = sel => opciones(R.DIFICULTADES, sel);
const campo = (label, control) => `<label class="campo"><span>${label}</span>${control}</label>`;
const numero = (n, v, o = "") => `<input type="number" name="${n}" value="${v}" ${o}>`;
const casilla = (n, label, v = false) => `<label class="casilla"><input type="checkbox" name="${n}" ${v ? "checked" : ""}><span>${label}</span></label>`;

/* ================ La Fuerza ================ */

const RELACION = { 0: "Familia cercana", 2: "Amigos íntimos", 5: "Amigos", 7: "Conocidos", 10: "Algo conocidos", 12: "Se vieron una vez", 15: "Conocido solo de reputación", 20: "Completos extraños", 30: "Extraños de distinta especie" };
const PROXIMIDAD = { 0: "Tocándose", 2: "A la vista", 5: "No a la vista, 1 a 100 m", 7: "101 m a 10 km", 10: "11 a 1.000 km", 15: "Mismo planeta, más de 1.000 km", 20: "Mismo sistema, distinto planeta", 30: "Distinto sistema" };

export async function usarPoder(actor, poder) {
  const s = poder.system, f = actor.system.fuerza, hs = s.habilidades;
  const falta = hs.filter(h => R.puntos(f[h]) < 3);
  if (falta.length) return ui.notifications.warn(`${actor.name} no tiene ${falta.map(h => R.FUERZA[h].toLowerCase()).join(" ni ")}.`);
  const r = await formulario({
    titulo: poder.name, boton: "Usar el poder", ancho: 520,
    contenido: await plantilla("dialogos/poder", {
      notas: s.notas, oscuro: s.oscuro, oscuros: f.oscuros && !f.consumido ? f.oscuros : 0, varias: hs.length > 1, penal: hs.length - 1,
      habilidades: hs.map(h => ({ k: h, label: R.FUERZA[h], codigo: f[h], texto: s[h].texto, niveles: niveles(s[h].nivel || "moderada"), numero: R.numeroDe(s[h].nivel || "moderada", ajuste("dificultad")) })),
      relacion: s.relacion ? opciones(RELACION, 0) : "", proximidad: s.proximidad ? opciones(PROXIMIDAD, 0) : ""
    }),
    alMontar: form => form.addEventListener("change", ev => {
      const m = /^nivel_(\w+)$/.exec(ev.target.name);
      if (m) form.elements[`numero_${m[1]}`].value = R.numeroDe(ev.target.value, ajuste("dificultad"));
    })
  });
  if (!r) return;
  const mod = Number(r.relacion || 0) + Number(r.proximidad || 0);
  const rechaza = f.oscuros && !f.consumido && !r.bono;
  let ok = true;
  for (const h of hs) {
    // Los modificadores de relación y proximidad se suman donde los pide el texto de cada dificultad
    const t = s[h].texto.toLowerCase();
    let num = r[`numero_${h}`] + (/relaci/.test(t) ? Number(r.relacion || 0) : 0) + (/proximidad/.test(t) ? Number(r.proximidad || 0) : 0);
    if (!/relaci|proximidad/.test(hs.map(x => s[x].texto).join(" ").toLowerCase())) num += mod;
    if (rechaza) { const q = R.subirNivel(r[`nivel_${h}`], 1); num += R.numeroDe(q.nivel, ajuste("dificultad")) + q.extra - R.numeroDe(r[`nivel_${h}`], ajuste("dificultad")); } // un nivel más por rechazar la bonificación del Lado Oscuro (pág. 157)
    const res = await tirarFuerza(actor, h, {
      titulo: `${poder.name}: ${R.FUERZA[h].toLowerCase()}`, numero: num, rapido: true, proceso: true, oscuro: !rechaza,
      mods: r.junto && hs.length > 1 ? [{ etiqueta: "Mismo turno", puntos: -3 * (hs.length - 1) }] : [],
      poder: s.mantener && h === hs.at(-1) ? poder.uuid : null
    });
    if (!res) return;
    if (res.total < num) { ok = false; }
  }
  if (s.oscuro) await actor.ganarOscuro(s.oscuro, poder.name);
  return ok;
}

export async function invocarOscuro(actor) {
  const f = actor.system.fuerza, base = R.numeroDe(f.percibe ? "facil" : "moderada", ajuste("dificultad")) + 3 * f.invocaciones;
  const r = await formulario({
    titulo: "Invocar al Lado Oscuro", boton: "Invocar", ancho: 420,
    contenido: `<p>Recibes un Punto del Lado Oscuro, tenga éxito o no. Con éxito, ganas un Punto de Fuerza que se gasta ahora mismo.</p>${casilla("dano", "La acción busca causar daño o dolor", true)}<p class="nota">Dificultad ${base}. Si no busca causar daño, sube dos niveles.</p>`
  });
  if (!r) return;
  const nivel = f.percibe ? 1 : 2;
  const num = r.dano ? base : R.numeroDe(R.NIVELES[nivel + 2], ajuste("dificultad")) + 3 * f.invocaciones;
  const o = { titulo: "Invocar al Lado Oscuro", numero: num, rapido: true, proceso: true };
  const res = R.puntos(f.controlar) >= 3 ? await tirarFuerza(actor, "controlar", o) : await tirarAtributo(actor, "per", o);
  if (!res) return;
  await actor.update({ "system.fuerza.invocaciones": f.invocaciones + 1 });
  if (res.total >= num) await actor.update({ "system.turno.fuerza": true });
  else await anunciar(actor, "El Lado Oscuro exige su precio", `Pierde ${await suma(3)} Puntos de Personaje, o 1D de un atributo o habilidad de la Fuerza a su elección.`, { tono: "oscuro" });
  await actor.ganarOscuro(1, "Invocar al Lado Oscuro");
}

/* ================ Curación ================ */

export async function curar(paciente) {
  const s = paciente.system.salud;
  if (!s.nivel && !s.aturdidoTurnos && !s.aturdidos && !s.inconsciente) return ui.notifications.info(`${paciente.name} no necesita curación.`);
  if (s.nivel === 5) return ui.notifications.warn(`${paciente.name} está muerto.`);
  const medicos = [paciente, ...game.actors.filter(a => a.isOwner && a !== paciente && ["personaje", "pnj"].includes(a.type) && (a.type === "personaje" || a.system.droide))];
  const actual = game.user.character ?? canvas?.tokens?.controlled[0]?.actor;
  const r = await formulario({
    titulo: `Curar a ${paciente.name}`, boton: "Continuar", ancho: 460,
    contenido: `<p>${s.inconsciente && !s.nivel ? "Inconsciente" : R.HERIDAS[s.nivel]}${s.paqmeds ? `. Paqmeds usados hoy: ${s.paqmeds}` : ""}</p>
      ${campo("Tratamiento", `<select name="metodo">${opciones({ paqmed: "Paqmed", natural: `Descanso (${R.DESCANSO[s.nivel] || "un minuto"})`, revivir: "Primeros auxilios: reanimar o estabilizar", bacta: "Tanque de bacta", cirugia: "Cirugía" })}</select>`)}
      ${campo("Quién lo atiende", `<select name="medico">${opciones(Object.fromEntries(medicos.map(m => [m.uuid, m.name])), (medicos.includes(actual) ? actual : paciente).uuid)}</select>`)}
      <fieldset><legend>Si descansa</legend>${campo("Ritmo", `<select name="ritmo">${opciones({ 0: "Reposo normal", "-3": "Intenta trabajar (-1D)", 3: "Descansa el doble de tiempo (+1D)" })}</select>`)}${casilla("acelerada", "Con el poder Acelerar la curación (+2)")}</fieldset>
      <button type="button" class="tecla menor" data-limpiar>Reiniciar los paqmeds del día</button>`,
    alMontar: form => form.querySelector("[data-limpiar]").addEventListener("click", () => paciente.update({ "system.salud.paqmeds": 0 }))
  });
  if (!r) return;
  const medico = await fromUuid(r.medico);
  const sano = { "system.salud.aturdidos": 0, "system.salud.aturdidoTurnos": 0, "system.salud.inconsciente": false };
  const poner = (n, x = {}) => paciente.update({ "system.salud.nivel": Math.min(5, n), "system.salud.estable": false, "system.salud.mortalTurnos": 0, ...x });

  if (r.metodo === "natural") {
    if (!s.nivel) return paciente.update(sano);
    const p = paciente.system.atributo("for") + Number(r.ritmo), t = await lanzar(Math.max(3, p));
    const total = R.total(t.dados, t.salvaje, t.plano) + (r.acelerada ? 2 : 0), n = R.curacionNatural(s.nivel, total);
    await poner(n, n < s.nivel ? sano : {});
    return anunciar(paciente, "Curación natural", [{ texto: `Fortaleza ${R.codigo(Math.max(3, p))}`, valor: total }, n === s.nivel ? `Sigue ${R.HERIDAS[n].toLowerCase()}.` : n < s.nivel ? `Mejora: ${R.HERIDAS[n].toLowerCase()}.` : `Empeora: ${R.HERIDAS[n].toLowerCase()}.`], { rolls: [t.roll] });
  }

  const auxilios = buscarHabilidad(medico, "Primeros auxilios"), medicina = medico.items.find(i => i.type === "habilidad" && i.name === "(A) Medicina");
  const propio = medico === paciente ? [{ etiqueta: "Se cura a sí mismo", puntos: -3 }] : [];

  if (r.metodo === "paqmed") {
    if (s.paqmeds >= 99) return ui.notifications.warn("El cuerpo del paciente no admite más paqmeds hoy.");
    const kit = medico.items.find(i => i.type === "equipo" && i.system.paqmed && i.system.cantidad > 0) ?? paciente.items.find(i => i.type === "equipo" && i.system.paqmed && i.system.cantidad > 0);
    if (!kit) return ui.notifications.warn("Nadie lleva un paqmed.");
    const q = R.subirNivel(R.DIF_PAQMED[s.nivel], s.paqmeds);
    const res = await tirar(medico, { titulo: `Paqmed para ${paciente.name}`, puntos: auxilios.puntos, limite: auxilios.limite, mods: propio, nivel: q.nivel, numero: R.numeroDe(q.nivel, ajuste("dificultad")) + q.extra, proceso: true });
    if (!res) return;
    await kit.update({ "system.cantidad": kit.system.cantidad - 1 });
    const dif = res.datos.dif ?? 0, bien = res.total >= dif, mal = dif - res.total > 10;
    const n = bien ? Math.max(0, s.nivel - 1) : s.nivel;
    await poner(n, { ...(bien ? sano : {}), "system.salud.paqmeds": mal ? 99 : s.paqmeds + 1 });
    return anunciar(paciente, "Paqmed", bien ? `Mejora: ${R.HERIDAS[n].toLowerCase()}.` : mal ? "El tratamiento lleva su cuerpo al límite. No admite más paqmeds durante un día." : "No mejora.");
  }
  if (r.metodo === "revivir") {
    const mortal = s.nivel === 4, nivel = mortal || s.nivel === 3 ? "moderada" : "facil";
    const res = await tirar(medico, { titulo: mortal ? `Estabilizar a ${paciente.name}` : `Reanimar a ${paciente.name}`, puntos: auxilios.puntos, limite: auxilios.limite, mods: propio, nivel, proceso: true });
    if (!res || res.total < (res.datos.dif ?? 0)) return;
    await paciente.update(mortal ? { "system.salud.estable": true } : { "system.salud.inconsciente": false, "system.salud.aturdidos": 0 });
    return anunciar(paciente, mortal ? "Estabilizado" : "Consciente", mortal ? "Necesita un paqmed o un tanque de bacta antes de una hora." : s.nivel === 3 ? "Despierta aturdido: no puede usar habilidades y solo se mueve a la mitad de su velocidad cautelosa." : "Recupera la consciencia.");
  }
  // Bacta o cirugía
  const bacta = r.metodo === "bacta";
  if (!bacta && !medicina) return ui.notifications.warn("La cirugía exige la habilidad (A) Medicina.");
  const res = medicina
    ? await tirarHabilidad(medico, medicina, { titulo: bacta ? "Tanque de bacta" : "Cirugía", nivel: bacta ? "muyfacil" : "facil", proceso: true })
    : await tirar(medico, { titulo: "Tanque de bacta sin (A) Medicina", puntos: auxilios.puntos, limite: auxilios.limite, nivel: "heroica", proceso: true });
  if (!res) return;
  if (res.total >= (res.datos.dif ?? 0)) {
    const f = (bacta ? R.TIEMPO_BACTA : R.TIEMPO_CIRUGIA)[s.nivel], [dado, u] = f ? f.split(" ") : ["0", ""];
    const t = f ? (await new Roll(dado).evaluate()).total : 0;
    await poner(0, sano);
    return anunciar(paciente, "Curado", t ? `Estará totalmente recuperado en ${t} ${u}.` : "Totalmente recuperado.");
  }
  const n = Math.min(5, s.nivel + 2);
  await poner(n);
  return anunciar(paciente, "El tratamiento falla", `Empeora dos niveles: ${R.HERIDAS[n].toLowerCase()}.`, { tono: "oscuro" });
}

/* ================ Movimiento ================ */

/** Mueve a un personaje o un vehículo: ajusta la dificultad del terreno y resuelve el fallo. */
export async function mover(actor, { vehiculo, puntos: fijos } = {}) {
  const m = vehiculo?.system ?? actor.system, nave = vehiculo?.type === "nave", perdida = vehiculo?.system.dano.movimiento ?? 0;
  const unidad = nave && m.espacio ? "unidades" : "m", mov = nave && m.espacio ? m.espacio : m.movimiento;
  const vel = Object.fromEntries(Object.entries(R.VELOCIDADES).slice(0, Math.max(0, 4 - perdida)).map(([k, v]) => [k, `${v.label} (${Math.ceil(mov * v.factor)} ${unidad})`]));
  if (vehiculo?.system.dano.congelado) return ui.notifications.warn("Los controles están congelados: mantiene velocidad y dirección.");
  if (!Object.keys(vel).length) return ui.notifications.warn("Los motores están inutilizados.");
  const r = await formulario({
    titulo: vehiculo ? `Pilotar ${vehiculo.name}` : "Moverse", boton: "Mover", ancho: 440,
    contenido: `${campo("Velocidad", `<select name="velocidad">${opciones(vel, "crucero")}</select>`)}
      ${campo("Terreno", `<select name="terreno">${niveles("facil")}</select>`)}
      ${vehiculo ? "" : campo("Forma de moverse", `<select name="forma">${opciones({ Correr: "Correr o caminar", Nadar: "Nadar", "Trepar / saltar": "Trepar" })}</select>`)}
      ${campo("Maniobra (+ dificultad)", numero("maniobra", 0))}${vehiculo ? casilla("embestir", "Embestir a otro vehículo (+10 y una acción más)") : ""}`
  });
  if (!r) return;
  const v = R.VELOCIDADES[r.velocidad], t = R.terreno(r.terreno, r.velocidad);
  if (!t.tirar && !r.maniobra && !r.embestir) return anunciar(vehiculo ?? actor, "Movimiento", `${v.label}: hasta ${Math.ceil(mov * v.factor)} ${unidad} sin tirar. ${t.accion ? "Cuenta como una acción." : "Es una acción libre."}`);
  const num = R.numeroDe(t.nivel, ajuste("dificultad")) + t.extra + (Number(r.maniobra) || 0) + (r.embestir ? 10 : 0);
  const h = vehiculo ? (fijos != null ? { nombre: m.habilidad, puntos: fijos, limite: "ninguno" } : buscarHabilidad(actor, m.habilidad, m.especializacion)) : buscarHabilidad(actor, r.forma);
  if (!h) return ui.notifications.warn(`${actor.name} no puede pilotar con ${m.habilidad || "esta habilidad"}.`);
  return tirar(actor ?? vehiculo, {
    titulo: vehiculo ? `${vehiculo.name}: ${v.label.toLowerCase()}` : `${r.forma}: ${v.label.toLowerCase()}`, puntos: h.puntos, limite: h.limite, numero: num, nivel: "",
    mods: [...(actor && !vehiculo ? modArmadura(actor, h.atributo) : []), ...(r.embestir ? [{ etiqueta: "Embestida", puntos: -3 }] : [])],
    equipo: vehiculo ? [{ etiqueta: "Maniobrabilidad", puntos: m.maniobraActual }] : [], sinEstado: fijos != null, siempre: fijos != null, sinFuerza: fijos != null,
    alTirar: d => { d.vehiculo = vehiculo?.uuid ?? null; d.movimiento = { vehiculo: !!vehiculo, velocidad: r.velocidad, distancia: `${Math.ceil(mov * v.factor)} ${unidad}` }; }
  });
}

/* ================ Progreso ================ */

export async function mejorar(actor, { item, atributo, fuerza, movimiento }) {
  const s = actor.system;
  const tipo = movimiento ? "movimiento" : atributo ? "atributo" : fuerza ? "fuerza" : item.system.padre ? "especializacion" : item.system.avanzada ? "avanzada" : "habilidad";
  const p = movimiento ? s.movimiento : atributo ? s.atributo(atributo) : fuerza ? R.puntos(s.fuerza[fuerza]) : item.system.puntos;
  const nombre = movimiento ? "Movimiento" : atributo ? R.ATRIBUTOS[atributo] : fuerza ? R.FUERZA[fuerza] : item.name;
  const especie = actor.items.find(i => i.type === "especie");
  const max = movimiento ? especie?.system.movimiento.max : atributo ? especie?.system.atributos[atributo].max : null;
  if (movimiento && max && p >= max) return ui.notifications.warn(`El Movimiento máximo de ${especie.name} es ${max}.`);
  const nuevaFuerza = fuerza && p < 3;
  const coste = m => (nuevaFuerza ? 10 : R.costeMejora(tipo, p, m));
  const despues = movimiento ? p + 1 : nuevaFuerza ? 3 : p + 1, ver = x => (movimiento ? x : R.codigo(x));
  const ent = m => (nuevaFuerza ? "1 semana" : R.entrenamiento(tipo, coste(m), m));
  const r = await formulario({
    titulo: `Mejorar ${nombre}`, boton: "Mejorar", ancho: 420,
    contenido: `<p class="paso"><b class="led">${ver(p)}</b> pasa a <b class="led">${ver(despues)}</b></p>
      <p>Cuesta <strong>${coste(true)}</strong> Puntos de Personaje${tipo === "fuerza" && !nuevaFuerza ? ` (${coste(false)} sin maestro)` : ""}. Tienes ${s.puntos.personaje}.</p>
      ${nuevaFuerza ? "<p>Aprender una habilidad de la Fuerza exige un maestro.</p>" : casilla("maestro", "Entrena con un maestro", tipo === "fuerza")}
      ${["habilidad", "especializacion"].includes(tipo) ? casilla("usada", "La usó en la última aventura: no necesita entrenar", true) : ""}
      ${tipo === "atributo" ? `<p class="nota">Al terminar tira el nuevo código contra el máximo de la especie (${max || "4D"}). Si saca más, no mejora y recupera la mitad de los puntos.</p>` : ""}`
  });
  if (!r) return;
  const maestro = nuevaFuerza || r.maestro, c = coste(maestro);
  if (s.puntos.personaje < c) return ui.notifications.warn(`Faltan ${c - s.puntos.personaje} Puntos de Personaje.`);
  const l = [`${ver(p)} pasa a ${ver(despues)} por ${c} Puntos de Personaje.`];
  if (!r.usada) l.push(`Entrenamiento: ${ent(maestro)}. Cada Punto de Personaje extra lo acorta un día.`);
  const up = { "system.puntos.personaje": s.puntos.personaje - c }, rolls = [];
  if (movimiento) up["system.movimiento"] = p + 1;
  else if (fuerza) up[`system.fuerza.${fuerza}`] = R.codigo(despues);
  else if (atributo) {
    const a = await lanzar(p + 1), b = await lanzar(R.puntos(max || "4D")), ta = R.total(a.dados, a.salvaje, a.plano), tb = R.total(b.dados, b.salvaje, b.plano);
    rolls.push(a.roll, b.roll);
    l.push({ texto: `Nuevo código ${R.codigo(p + 1)}`, valor: ta }, { texto: `Máximo de la especie ${max || "4D"}`, valor: tb });
    if (ta <= tb) up[`system.atributos.${atributo}.valor`] = R.codigo(p + 1);
    else { l[0] = `${nombre} no mejora. Recupera ${Math.floor(c / 2)} Puntos de Personaje.`; up["system.puntos.personaje"] += Math.floor(c / 2); }
  } else await item.update({ "system.mejora": R.codigo(R.puntos(item.system.mejora) + 1) });
  await actor.update(up);
  return anunciar(actor, `Progreso: ${nombre}`, l, { rolls });
}

/** Añade una habilidad: gratis durante la creación o pagando el aprendizaje (págs. 28-29). */
export async function anadirHabilidad(actor, atributo) {
  const libres = CONFIG.SWD6.habilidades.filter(h => h.atributo === atributo && !actor.items.some(i => i.type === "habilidad" && i.name === h.nombre));
  const propias = CONFIG.SWD6.habilidades.filter(h => h.atributo === atributo && !h.avanzada);
  const base = Math.floor(actor.system.atributo(atributo) / 3);
  const r = await formulario({
    titulo: `Añadir habilidad de ${R.ATRIBUTOS[atributo]}`, boton: "Añadir", ancho: 440,
    contenido: `${campo("Habilidad", `<select name="nombre">${opciones(Object.fromEntries([["", "Otra (escribe el nombre)"], ...libres.map(h => [h.nombre, h.nombre])]), libres[0]?.nombre)}</select>`)}
      ${campo("Otro nombre", `<input type="text" name="otra">`)}
      <fieldset><legend>Especialización</legend>${campo("De la habilidad", `<select name="padre">${opciones(Object.fromEntries([["", "Ninguna"], ...propias.map(h => [h.nombre, h.nombre])]))}</select>`)}${campo("En qué", `<input type="text" name="esp" placeholder="pistola bláster">`)}</fieldset>
      ${casilla("pagar", `Aprenderla con Puntos de Personaje (${base}; 2 si es avanzada)`)}`
  });
  if (!r) return;
  const def = CONFIG.SWD6.habilidades.find(h => h.nombre === r.nombre) ?? {};
  const nombre = r.padre && r.esp ? `${r.padre}: ${r.esp.trim()}` : r.nombre || r.otra?.trim();
  if (!nombre) return ui.notifications.warn("Escribe el nombre de la habilidad.");
  const esp = !!(r.padre && r.esp), av = !esp && !!def.avanzada, coste = av ? 2 : base;
  if (r.pagar) {
    if (actor.system.puntos.personaje < coste) return ui.notifications.warn(`Faltan ${coste - actor.system.puntos.personaje} Puntos de Personaje.`);
    await actor.update({ "system.puntos.personaje": actor.system.puntos.personaje - coste });
    await anunciar(actor, `Aprende ${nombre}`, `Por ${coste} Puntos de Personaje.${av && def.requisito ? ` Requisito: ${def.requisito}.` : ""}`);
  }
  return actor.createEmbeddedDocuments("Item", [{ name: nombre, type: "habilidad", system: { atributo, mejora: av ? "1D" : r.pagar ? "0D+1" : "0D", avanzada: av, padre: esp ? r.padre : "", tiempo: def.tiempo ?? "", requisito: def.requisito ?? "" } }]);
}

/** Recuento de la creación (págs. 23-26): dados de atributo y de habilidad repartidos y límites de la especie. */
export function recuento(actor) {
  const s = actor.system, especie = actor.items.find(i => i.type === "especie"), hs = actor.items.filter(i => i.type === "habilidad");
  const at = Object.keys(R.ATRIBUTOS).reduce((a, k) => a + s.atributo(k), 0) + 3 * ["controlar", "sentir", "alterar"].filter(k => R.puntos(s.fuerza[k]) >= 3).length;
  const totalAt = especie ? R.puntos(especie.system.dados) + R.puntos(especie.system.extra) : 54;
  const rasgos = actor.items.filter(i => i.type === "rasgo" && i.system.tipo !== "tecnica").reduce((a, i) => a + R.puntos(i.system.dados), 0);
  const padre = i => R.puntos(hs.find(h => !h.system.padre && h.name === i.system.padre)?.system.mejora ?? "0D");
  // 1D compra tres especializaciones con +1D cada una sobre la habilidad básica
  const esp = hs.filter(i => i.system.padre).reduce((a, i) => a + Math.max(0, R.puntos(i.system.mejora) - padre(i)), 0) / 3;
  const hab = hs.filter(i => !i.system.padre).reduce((a, i) => a + R.puntos(i.system.mejora), 0) + Math.ceil(esp);
  const avisos = [];
  if (!especie) avisos.push("Arrastra una especie a la hoja para comprobar sus límites. Se usan los 18D humanos.");
  else for (const [k, n] of Object.entries(R.ATRIBUTOS)) {
    const l = especie.system.atributos[k];
    if (R.puntos(l.min) && s.atributo(k) < R.puntos(l.min)) avisos.push(`${n} está por debajo del mínimo (${l.min}).`);
    if (R.puntos(l.max) && s.atributo(k) > R.puntos(l.max)) avisos.push(`${n} supera el máximo (${l.max}).`);
  }
  for (const i of hs) if (R.puntos(i.system.mejora) > 6 && !i.system.padre) avisos.push(`${i.name}: al crear el personaje solo se pueden sumar 2D.`);
  return { atributos: { usados: R.codigo(at), total: R.codigo(totalAt), resto: R.codigo(Math.abs(totalAt - at)), bien: at === totalAt, mal: at > totalAt }, habilidades: { usados: R.codigo(hab), total: R.codigo(21 + rasgos), resto: R.codigo(Math.abs(21 + rasgos - hab)), bien: hab === 21 + rasgos, mal: hab > 21 + rasgos }, avisos };
}

export async function creditosIniciales(actor) {
  const r = await formulario({ titulo: "Créditos iniciales", boton: "Tirar", ancho: 360, contenido: campo("Clase del personaje", `<select name="x">${opciones({ 100: "Pobre (2D × 100)", 250: "Media (2D × 250)", 400: "Rica (2D × 400)" }, 250)}</select>`) });
  if (!r) return;
  const roll = await new Roll(`2d6 * ${Number(r.x)}`).evaluate();
  await actor.update({ "system.creditos": roll.total });
  return anunciar(actor, "Créditos iniciales", `${roll.total.toLocaleString("es")} créditos.`, { rolls: [roll] });
}

/* ================ Vehículos y naves ================ */

export async function desplegarEscudos(vehiculo, actor, fijos) {
  const s = vehiculo.system, hab = s.escala === "capital" ? "Escudos de naves capitales" : "Escudos navales", disp = Math.floor(s.escudosActuales / 3);
  if (!disp) return ui.notifications.warn(`${vehiculo.name} no tiene dados de escudos disponibles.`);
  const ks = { frontal: "Frontal", trasero: "Trasero", izquierdo: "Izquierdo", derecho: "Derecho" };
  const r = await formulario({
    titulo: "Desplegar escudos", ancho: 380, boton: "Desplegar",
    contenido: `<p>Reparte ${disp}D entre los ángulos. Cuantos más cubras, más difícil es.</p><div class="angulos">${Object.entries(ks).map(([k, l]) => campo(l, numero(k, s.escudos[k], `min="0" max="${disp}"`))).join("")}</div>`
  });
  if (!r) return;
  const vs = Object.keys(ks).filter(k => r[k] > 0), n = vs.reduce((a, k) => a + r[k], 0);
  if (n > disp) return ui.notifications.warn(`Has repartido ${n}D y solo hay ${disp}D.`);
  const h = fijos != null ? { puntos: fijos, limite: "ninguno" } : buscarHabilidad(actor, hab);
  const res = vs.length ? await tirar(actor ?? vehiculo, { titulo: hab, puntos: h.puntos, limite: h.limite, nivel: ["facil", "moderada", "dificil", "muydificil"][vs.length - 1], proceso: true, sinEstado: fijos != null, siempre: fijos != null, sinFuerza: fijos != null }) : { total: 1, datos: {} };
  if (res && res.total >= (res.datos.dif ?? 0)) await vehiculo.update({ "system.escudos": Object.fromEntries(Object.keys(ks).map(k => [k, r[k]])) });
}

export async function esquivarVehiculo(vehiculo, actor, fijos) {
  const s = vehiculo.system, h = fijos != null ? { puntos: fijos, limite: "ninguno" } : buscarHabilidad(actor, s.habilidad, s.especializacion);
  if (!h) return ui.notifications.warn("El piloto no tiene la habilidad de este vehículo.");
  return tirar(actor ?? vehiculo, { titulo: `Esquivar con ${vehiculo.name}`, puntos: h.puntos, limite: fijos != null ? "ninguno" : "reaccion", equipo: [{ etiqueta: "Maniobrabilidad", puntos: s.maniobraActual }], reaccion: true, defensa: { campo: "distancia", tipo: "Esquivar", uuid: vehiculo.uuid }, boton: "Esquivar", sinEstado: fijos != null, siempre: fijos != null, sinFuerza: fijos != null });
}

export async function astrogracion(nave, actor, fijos) {
  const s = nave.system, sitios = [...new Set(Object.keys(RUTAS).flatMap(k => k.split("|")))].sort();
  const lista = Object.fromEntries([["", "Otro sistema"], ...sitios.map(x => [x, x])]);
  const dur = (a, b) => RUTAS[`${a}|${b}`] ?? RUTAS[`${b}|${a}`] ?? null;
  const mult = { ...(s.hiperimpulsor.principal ? { [s.hiperimpulsor.principal]: `Principal ×${s.hiperimpulsor.principal}` } : {}), ...(s.hiperimpulsor.emergencia ? { [s.hiperimpulsor.emergencia]: `Emergencia ×${s.hiperimpulsor.emergencia}` } : {}) };
  if (!Object.keys(mult).length) return ui.notifications.warn(`${nave.name} no tiene hiperimpulsor.`);
  const horas = h => `${h >= 24 ? `${Math.floor(h / 24)} d ` : ""}${Math.round((h % 24) * 10) / 10} h`;
  const calc = f => R.salto({ base: Number(f.numero) || 0, horas: Number(f.horas) || 0, multiplicador: Number(f.mult), extra: Number(f.extra) || 0, sinComputadora: f.sinc, apresurada: f.prisa, dano: Math.min(2, s.dano.nivel), obstaculos: Number(f.obst) || 0 });
  const r = await formulario({
    titulo: `Astrogración: ${nave.name}`, boton: "Calcular el salto", ancho: 520,
    contenido: `<div class="ventanilla" aria-hidden="true"></div><div class="dos">${campo("Origen", `<select name="a">${opciones(lista, "Tatooine")}</select>`)}${campo("Destino", `<select name="b">${opciones(lista, "Alderaan")}</select>`)}
      ${campo("Duración ×1 (horas)", numero("horas", 7, 'min="0" step="any"'))}${campo("Hiperimpulsor", `<select name="mult">${opciones(mult)}</select>`)}
      ${campo("Dificultad", `<select name="nivel">${niveles("moderada")}</select>`)}${campo("Número", numero("numero", R.numeroDe("moderada", ajuste("dificultad"))))}
      ${campo("Horas añadidas (- ahorradas)", numero("extra", 0))}${campo("Obstáculos (+ dificultad)", numero("obst", 0))}</div>
      ${casilla("sinc", "Sin computadora de navegación ni droide astromecánico (+30)", /^no/i.test(s.computadora) || !s.computadora)}${casilla("prisa", "Entrada apresurada, en un turno (dificultad ×2)")}
      <p class="lectura">Dificultad <b class="led" data-dif></b> Duración <b class="led" data-dur></b></p>`,
    alMontar: form => {
      const e = form.elements, pinta = ev => {
        if (["a", "b"].includes(ev?.target.name)) { const h = dur(e.a.value, e.b.value); if (h) e.horas.value = h; }
        if (ev?.target.name === "nivel") e.numero.value = R.numeroDe(e.nivel.value, ajuste("dificultad"));
        const x = calc({ numero: e.numero.value, horas: e.horas.value, mult: e.mult.value, extra: e.extra.value, sinc: e.sinc.checked, prisa: e.prisa.checked, obst: e.obst.value });
        form.querySelector("[data-dif]").textContent = x.dificultad; form.querySelector("[data-dur]").textContent = horas(x.horas);
      };
      form.addEventListener("input", pinta); pinta();
    }
  });
  if (!r) return;
  const x = calc(r), h = fijos != null ? { puntos: fijos, limite: "ninguno" } : buscarHabilidad(actor, "Astrogración");
  const res = await tirar(actor ?? nave, { titulo: `Astrogración: ${r.a || "origen"} a ${r.b || "destino"}`, puntos: h.puntos, limite: h.limite, numero: x.dificultad, proceso: true, sinEstado: fijos != null, siempre: fijos != null, sinFuerza: fijos != null, nota: `Duración: ${horas(x.horas)}.` });
  if (!res) return;
  const falta = x.dificultad - res.total;
  if (falta <= 0) return anunciar(nave, "Salto al hiperespacio", `Llegada en ${horas(x.horas)}.`, { tono: "luz" });
  if (falta >= 10) return anunciar(nave, "El salto no se inicia", "Falla por 10 o más: la nave no entra en el hiperespacio. Hay que volver a calcular.");
  const t = await new Roll("2d6").evaluate(), v = t.total;
  const txt = v === 2 ? "Hiperimpulsor parado y dañado: reparación Moderada o usar el de emergencia." : v <= 4 ? `Fluctuaciones de radiación: el viaje cambia en ${await suma(falta * 3)} horas, a más o a menos.` : v <= 6 ? "Corte en el hiperimpulsor: la nave vuelve al espacio real y hay que calcular otra ruta." : v <= 8 ? "Fuera de ruta: la nave emerge en el sistema equivocado." : v === 9 ? `Mynocks en los cables: el viaje se alarga ${await suma(3)} días.` : v === 10 ? "Accidente evitado por poco: la nave llega, pero otro sistema se estropea." : "Colisión con daño grave: brecha en el casco y la nave debe abandonarse.";
  return anunciar(nave, "Contratiempo de astrogración", [{ texto: "Tirada de 2D", valor: v }, txt], { tono: "oscuro", rolls: [t] });
}

/* ================ Dirección ================ */

const listaTiradas = () => Object.fromEntries([...Object.entries(R.ATRIBUTOS).map(([k, v]) => [`@${k}`, v]), ...CONFIG.SWD6.habilidades.filter(h => !h.avanzada).map(h => h.nombre).sort((a, b) => a.localeCompare(b)).map(n => [n, n])]);

export async function pedirTirada() {
  if (!game.user.isGM) return ui.notifications.warn("Solo el director puede pedir tiradas.");
  const r = await formulario({ titulo: "Pedir una tirada", boton: "Pedir", ancho: 420, contenido: `${campo("Qué", `<select name="que">${opciones(listaTiradas(), "Buscar")}</select>`)}${campo("Dificultad", `<select name="nivel">${opciones({ "": "Sin indicar", ...R.DIFICULTADES })}</select>`)}${campo("Motivo", `<input type="text" name="motivo">`)}` });
  if (!r) return;
  return publicar(null, { tipo: "texto", titulo: `Tirada de ${listaTiradas()[r.que]}`, lineas: [...(r.motivo ? [{ texto: r.motivo }] : []), ...(r.nivel && ajuste("mostrarDificultad") ? [{ texto: `Dificultad ${R.DIFICULTADES[r.nivel].label}` }] : [])], peticion: { que: r.que, nivel: r.nivel } });
}
const actorPropio = () => canvas?.tokens?.controlled[0]?.actor ?? game.user.character ?? game.actors.find(a => a.type === "personaje" && a.isOwner);
export async function responderPeticion({ que, nivel }) {
  const a = actorPropio();
  if (!a || a.esVehiculo) return ui.notifications.warn("Selecciona el token de tu personaje.");
  if (que.startsWith("@")) return tirarAtributo(a, que.slice(1), { nivel });
  const h = buscarHabilidad(a, que);
  return tirar(a, { titulo: h.nombre, puntos: h.puntos, limite: h.limite, mods: modArmadura(a, h.atributo), nivel });
}
export async function tiradaRapida() {
  const a = actorPropio();
  if (!a || a.esVehiculo) return ui.notifications.warn("Selecciona el token de tu personaje.");
  const r = await formulario({ titulo: `Tirada de ${a.name}`, boton: "Continuar", ancho: 360, contenido: campo("Qué", `<select name="que">${opciones(listaTiradas())}</select>`) });
  return r && responderPeticion({ que: r.que, nivel: "" });
}

export async function repartirPuntos() {
  if (!game.user.isGM) return ui.notifications.warn("Solo el director puede repartir puntos.");
  const pjs = game.actors.filter(a => a.type === "personaje" && a.hasPlayerOwner);
  if (!pjs.length) return ui.notifications.warn("No hay personajes con jugador asignado.");
  const r = await formulario({
    titulo: "Fin de la aventura", boton: "Repartir", ancho: 520,
    contenido: `<p>Devuelve los Puntos de Fuerza gastados con heroísmo y suma uno más si fue en el momento dramáticamente apropiado.</p><table class="reparto"><thead><tr><th>Personaje</th><th>Puntos de Personaje</th><th>Puntos de Fuerza</th></tr></thead><tbody>${pjs.map(a => `<tr><td>${esc(a.name)}</td><td>${numero(`pp_${a.id}`, 0)}</td><td>${numero(`pf_${a.id}`, 0)}</td></tr>`).join("")}</tbody></table>`
  });
  if (!r) return;
  const l = [];
  for (const a of pjs) {
    const pp = r[`pp_${a.id}`], pf = r[`pf_${a.id}`], f = a.system.fuerza;
    const tope = f.percibe ? Infinity : 5; // quien no percibe la Fuerza guarda cinco como máximo (pág. 89)
    await a.update({ "system.puntos.personaje": Math.max(0, a.system.puntos.personaje + pp), "system.fuerza.puntos": Math.min(tope, Math.max(0, f.puntos + pf)), "system.fuerza.invocaciones": 0 });
    if (pp || pf) l.push({ texto: a.name, valor: [pp && `${pp} PP`, pf && `${pf} PF`].filter(Boolean).join(", ") });
  }
  return anunciar(null, "Fin de la aventura", l.length ? l : "Sin puntos que repartir.", { tono: "luz" });
}

export async function limpiarTurno() {
  const as = canvas?.tokens?.controlled.map(t => t.actor) ?? [];
  for (const a of as.length ? as : [actorPropio()].filter(Boolean)) if (a.isOwner) await a.limpiarTurno();
  ui.notifications.info("Acciones y defensas reiniciadas.");
}
