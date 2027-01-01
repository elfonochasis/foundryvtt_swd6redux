import * as R from "./reglas.mjs";
import { SYS, plantilla, formulario, ajuste, opciones } from "./util.mjs";
import { aplicarModo } from "./compat.mjs";
import { t as tr, registraDatos } from "./i18n.mjs";

const NOM_LIMITE = { reaccion: "reacción", especializacion: "especialización" };

/* ================ Dados ================ */

/** Tira un código en puntos. El último dado es siempre el salvaje. */
export async function lanzar(p) {
  const n = Math.floor(p / 3), plano = p % 3;
  if (n < 1) return { dados: [], salvaje: [], plano: Math.max(0, p), roll: null };
  const roll = await new Roll(`${n > 1 ? `${n - 1}d6 + ` : ""}1d6x6[dado salvaje]${plano ? ` + ${plano}` : ""}`).evaluate();
  const v = d => d.results.map(r => r.result);
  return { dados: n > 1 ? v(roll.dice[0]) : [], salvaje: v(roll.dice.at(-1)), plano, roll };
}
/** Tirada auxiliar de dados (dificultades, protección…): solo interesa el total. */
export async function suma(p) {
  if (!p) return 0;
  const t = await lanzar(Math.abs(p));
  return Math.sign(p) * R.total(t.dados, t.salvaje, t.plano);
}

/** Total vigente de una tarjeta, con la resolución del 1 y los Puntos de Personaje. */
export function totalDe(d) {
  return R.total(d.dados, d.salvaje, d.plano + (d.suma ?? 0), d.resolucion ?? "normal") + d.pp.flat().reduce((a, b) => a + b, 0);
}

/* ================ Tarjetas ================ */

function contexto(d) {
  const total = totalDe(d);
  const quitado = d.salvaje[0] === 1 && d.resolucion === "restar" ? d.dados.indexOf(Math.max(...d.dados)) : -1;
  const uno = d.salvaje[0] === 1;
  const objetivos = (d.objetivos ?? []).map(o => ({ ...o, acierta: o.dif == null ? null : total >= o.dif, margen: o.dif == null ? null : total - o.dif }));
  const exito = d.dif == null ? null : total >= d.dif;
  let fallo = null;
  if (d.movimiento && exito === false) {
    const f = R.falloMovimiento(d.dif - total, d.movimiento.vehiculo), v = R.VELOCIDADES[d.movimiento.velocidad].colision[d.movimiento.vehiculo ? 1 : 0];
    const p = f.mod == null ? 0 : Math.max(0, R.puntos(v) + f.mod);
    fallo = { ...f, colision: p ? R.codigo(p) : "" };
  }
  return {
    ...d, total, cifras: String(total).padStart(2, "\u2007"), exito, fallo, margen: d.dif == null ? null : Math.abs(total - d.dif), objetivos,
    carasDados: d.dados.map((v, i) => ({ v, quitado: i === quitado })),
    carasSalvaje: d.salvaje.map((v, i) => ({ v, seis: v === 6, uno: i === 0 && v === 1, quitado: i === 0 && quitado >= 0 })),
    carasPP: d.pp.flat(),
    pendiente: uno && !d.resolucion && d.tipo !== "dano",
    resolucionTexto: uno ? { normal: tr("swd6redux.UI.El1SeSumaSinMas"), complicacion: tr("swd6redux.UI.Complicacion2"), restar: tr("swd6redux.UI.SeAnulanEl1YEl") }[d.resolucion] : "",
    puedePP: d.limite > 0 && d.pp.length < d.limite && !d.cerrada, restanPP: d.limite - d.pp.length,
    puedeDano: d.ataque?.tieneDano && (exito !== false) && (!objetivos.length || objetivos.some(o => o.acierta !== false)),
    bonoCombinado: d.combinada ? R.codigo(R.accionCombinada(d.combinada, exito === false ? d.dif - total : 0)) : "",
    autolesion: d.ataque?.espadaLaser && (objetivos.some(o => o.margen <= -10) || (d.dif != null && total - d.dif <= -10))
  };
}

const cuerpoDe = async d => plantilla(`chat/${{ dano: "dano", texto: "texto" }[d.tipo] ?? "tirada"}`, contexto(d));

/** Publica una tarjeta. «datos» se guarda en el mensaje para poder recalcularlo. */
export async function publicar(actor, datos, { rolls = [], modo } = {}) {
  const d = { tipo: "tirada", dados: [], salvaje: [], plano: 0, pp: [], limite: 0, mods: [], ...datos, actor: actor?.uuid ?? null };
  const msg = aplicarModo({
    speaker: ChatMessage.getSpeaker({ actor }), content: await cuerpoDe(d), rolls: rolls.filter(Boolean),
    sound: rolls.some(Boolean) ? CONFIG.sounds.dice : undefined, flags: { [SYS]: d }
  }, modo);
  return ChatMessage.create(msg);
}

/** Tarjeta sin tirada principal: resultados, avisos y tiempos. */
export const anunciar = (actor, titulo, lineas, o = {}) =>
  publicar(actor, { tipo: "texto", titulo, lineas: [].concat(lineas).map(l => (typeof l === "string" ? { texto: l } : l)), tono: o.tono ?? "" }, o);

export async function actualizar(msg, cambios) {
  const d = { ...msg.flags[SYS], ...cambios };
  await msg.update({ content: await cuerpoDe(d), [`flags.${SYS}`]: d });
  await sincronizarDefensa(d);
  return d;
}

/** Una reacción fija la dificultad de los ataques hasta el final del turno. */
async function sincronizarDefensa(d) {
  if (!d.defensa || (d.salvaje[0] === 1 && !d.resolucion)) return;
  const a = await fromUuid(d.defensa.uuid ?? d.actor);
  if (a?.isOwner) await a.update({ [`system.turno.${d.defensa.campo}`]: { valor: totalDe(d), total: d.defensa.total, tipo: d.defensa.tipo } });
}

/* ================ Tirada con ventana ================ */

/**
 * @param {Actor} actor quien tira
 * @param {object} o
 *   titulo, puntos (código propio), equipo [{etiqueta,puntos}] (no se dobla con Punto de Fuerza),
 *   proceso (el resultado se aplica al momento: antes se ofrece gastar Puntos de Personaje),
 *   limite (clave de LIMITE_PP), nivel/numero de dificultad, ataque, defensa, reaccion, rapido, sinAcciones, siempre
 */
export async function tirar(actor, o) {
  const s = actor?.system ?? {};
  if (s.incapaz && !o.siempre) {
    ui.notifications.warn(tr("swd6redux.UI.NameEstaPYNoPuede", { name: actor.name, p: s.salud.inconsciente ? tr("swd6redux.UI.Inconsciente2") : s.salud.etiqueta.toLowerCase() }));
    return null;
  }
  const mods = [...(o.sinEstado ? [] : s.mods ?? []), ...(o.mods ?? [])];
  const equipo = (o.equipo ?? []).filter(m => m.puntos);
  const pf = !!s.turno?.fuerza && !o.sinFuerza;
  const limite = R.LIMITE_PP[o.limite ?? "habilidad"];
  const criterio = ajuste("dificultad");
  const ini = { acciones: o.sinAcciones ? 1 : s.turno?.acciones ?? 1, preparacion: 0, dados: "", plano: 0, nivel: o.nivel ?? "", numero: o.numero ?? (o.nivel ? R.numeroDe(o.nivel, criterio) : 0), ...(o.ataque?.inicial ?? {}) };

  const calcular = r => {
    let p = o.puntos + mods.reduce((a, m) => a + m.puntos, 0) - 3 * ((r.acciones || 1) - 1) + 3 * Number(r.preparacion || 0) + R.puntos(r.dados);
    if (pf) p *= 2;
    return p + equipo.reduce((a, m) => a + m.puntos, 0);
  };

  let r = ini;
  if (!o.rapido) {
    const ultima = game.messages.contents.findLast(m => m.flags?.[SYS]?.tipo === "tirada" && m.visible);
    const contenido = await plantilla("dialogos/tirada", {
      ...ini, base: R.codigo(o.puntos), mods: [...mods, ...equipo].map(m => ({ ...m, codigo: R.conSigno(m.puntos) })), pf,
      niveles: opciones({ "": tr("swd6redux.UI.SinDificultad"), ...R.DIFICULTADES }, ini.nivel), ultima: ultima ? { nombre: ultima.speaker.alias, total: totalDe(ultima.flags[SYS]) } : null,
      reaccion: o.reaccion, sinAcciones: o.sinAcciones, ataque: o.ataque, extra: o.extra, texto: o.texto,
      sel: o.ataque ? { alcance: opciones({ "": tr("swd6redux.UI.SinMedir"), ...R.ALCANCES }, ini.alcance), cobertura: opciones(R.COBERTURA), visibilidad: opciones(R.VISIBILIDAD), situacion: opciones(R.SITUACION), localizacion: opciones(R.LOCALIZACION) } : null,
      total: R.codigo(Math.max(0, calcular(ini)))
    });
    r = await formulario({
      titulo: o.titulo, contenido, boton: o.boton ?? tr("swd6redux.UI.Tirar"), ancho: o.ataque ? 560 : 460,
      alMontar: form => {
        const led = form.querySelector("[data-total]");
        const lee = n => form.elements[n]?.value;
        form.addEventListener("input", ev => {
          const t = ev.target;
          if (t.name === "nivel") form.elements.numero.value = R.numeroDe(t.value, criterio) ?? 0;
          if (t.name === "alcance" && t.value) { form.elements.nivel.value = R.ALCANCES[t.value].nivel; form.elements.numero.value = R.numeroDe(R.ALCANCES[t.value].nivel, criterio); }
          led.textContent = R.codigo(Math.max(0, calcular({ acciones: Number(lee("acciones")), preparacion: lee("preparacion"), dados: lee("dados") })));
        });
        form.querySelector("[data-ultima]")?.addEventListener("click", ev => { form.elements.nivel.value = ""; form.elements.numero.value = ev.currentTarget.dataset.ultima; });
      }
    });
    if (!r) return null;
    if (!R.esCodigo(r.dados)) { ui.notifications.error(tr("swd6redux.UI.LosDadosExtraSeEscribenComo")); return null; }
  }

  const p = calcular(r);
  if (p < 3) { ui.notifications.warn(tr("swd6redux.UI.TituloConLasPenalizacionesNoQueda", { titulo: o.titulo })); return null; }

  const modsTexto = [
    ...mods, ...(r.acciones > 1 ? [{ etiqueta: `${r.acciones} acciones`, puntos: -3 * (r.acciones - 1) }] : []),
    ...(Number(r.preparacion) ? [{ etiqueta: tr("swd6redux.UI.Preparacion"), puntos: 3 * r.preparacion }] : []),
    ...(R.puntos(r.dados) ? [{ etiqueta: tr("swd6redux.UI.DadosExtra"), puntos: R.puntos(r.dados) }] : []), ...equipo
  ].map(m => `${m.etiqueta} ${R.conSigno(m.puntos)}`);
  if (pf) modsTexto.push(tr("swd6redux.UI.PuntoDeFuerza2"));
  if (r.plano) modsTexto.push(tr("swd6redux.UI.ModificadorPPlano", { p: r.plano > 0 ? "+" : "", plano: r.plano }));

  // Dificultad: aleatoria (regla opcional, pág. 79) o el número elegido
  let dif = Number(r.numero) || null;
  if (r.nivel && ajuste("dificultadAleatoria")) dif = Math.max(1, await suma(R.DIFICULTADES[r.nivel].dados * 3));

  const t = await lanzar(p);
  const datos = {
    titulo: o.titulo, codigo: R.codigo(p), dados: t.dados, salvaje: t.salvaje, plano: t.plano, suma: Number(r.plano) || 0, mods: modsTexto,
    limite: pf || !actor || s.puntos === undefined ? 0 : limite, limiteTexto: NOM_LIMITE[o.limite] ?? "", dif, difTexto: r.nivel ? R.DIFICULTADES[r.nivel].label : "",
    oculta: !ajuste("mostrarDificultad"), nota: o.nota ?? "", poder: o.poder ?? null, combinada: r.combinada || 0
  };
  if (o.defensa) datos.defensa = { ...o.defensa, total: !!r.total };
  if (o.ataque) await prepararAtaque(datos, o.ataque, r);
  if (o.alTirar) await o.alTirar(datos, r);
  const msg = await publicar(actor, datos, { rolls: [t.roll] });
  await sincronizarDefensa(msg.flags[SYS]);
  if (actor?.isOwner && s.turno && !o.sinAcciones && r.acciones !== s.turno.acciones && s.turno.acciones !== undefined) await actor.update({ "system.turno.acciones": Math.max(1, r.acciones) });
  if (o.proceso) await rematar(msg);
  return { msg, datos: msg.flags[SYS], total: totalDe(msg.flags[SYS]), r };
}

/** Tira un Punto de Personaje y lo suma a la tarjeta. */
async function gastarPP(msg) {
  const d = msg.flags[SYS], a = await fromUuid(d.actor), pp = a?.system?.puntos?.personaje ?? 0;
  if (a?.system.turno?.fuerza) return ui.notifications.warn(tr("swd6redux.UI.NoSePuedenGastarPuntosDe"));
  if (!pp) return ui.notifications.warn(tr("swd6redux.UI.PNoTienePuntosDePersonaje", { p: a?.name ?? "Nadie" }));
  const roll = await new Roll("1d6x6[Punto de Personaje]").evaluate();
  await game.dice3d?.showForRoll(roll, game.user, true);
  await a.update({ "system.puntos.personaje": pp - 1, "system.turno.pp": true });
  return actualizar(msg, { pp: [...d.pp, roll.dice[0].results.map(r => r.result)] });
}
/** En curas, poderes o saltos el resultado se aplica enseguida: si falla, se pregunta antes de darlo por bueno. */
async function rematar(msg) {
  // Con un 1 en el dado salvaje el resultado depende de lo que decida el director: se espera a que pulse en la tarjeta
  if (contexto(msg.flags[SYS]).pendiente && game.users.activeGM) await new Promise(sigue => {
    const id = Hooks.on("updateChatMessage", m => { if (m.id === msg.id && m.flags[SYS].resolucion) { Hooks.off("updateChatMessage", id); sigue(); } });
  });
  for (;;) {
    const d = msg.flags[SYS], a = await fromUuid(d.actor), quedan = d.limite - d.pp.length, pp = a?.system?.puntos?.personaje ?? 0, falta = (d.dif ?? 0) - totalDe(d);
    if (falta <= 0 || quedan < 1 || !pp || a.system.turno?.fuerza) break;
    const r = await formulario({ titulo: d.titulo, boton: tr("swd6redux.UI.Gastar1Punto"), ancho: 420, extra: [{ id: "dejar", label: tr("swd6redux.UI.DejarloAsi") }], contenido: `<p>${tr("swd6redux.UI.Saca")} <b class="led">${totalDe(d)}</b> ${tr("swd6redux.UI.YLeFaltaPFaltaPara", { p: falta > 1 ? "n" : "", falta, pp, p2: pp > 1 ? "s" : "", pp2: Math.min(quedan, pp) })}</p>` });
    if (!r || r.accion === "dejar" || !(await gastarPP(msg))) break;
  }
  await actualizar(msg, { cerrada: true });
}

/* ================ Habilidades y atributos ================ */

/** Puntos de una habilidad por nombre: especialización, habilidad o atributo. */
export function buscarHabilidad(actor, nombre, esp = "") {
  const items = actor.items.filter(i => i.type === "habilidad");
  const n = s => s.toLowerCase().trim();
  const e = esp && items.find(i => n(i.system.padre) === n(nombre) && n(i.name).endsWith(`: ${n(esp)}`));
  if (e) return { nombre: e.name, puntos: e.system.puntos, limite: "especializacion", atributo: e.system.atributo };
  const h = items.find(i => !i.system.padre && n(i.name) === n(nombre));
  if (h) return { nombre: h.name, puntos: conAvanzada(actor, h), limite: "habilidad", atributo: h.system.atributo };
  const def = CONFIG.SWD6.habilidades.find(x => x.nombre === nombre);
  if (!def || def.avanzada) return null;
  return { nombre: `${nombre} (${R.ATRIBUTOS[def.atributo]})`, puntos: actor.system.atributo(def.atributo), limite: "habilidad", atributo: def.atributo };
}
/** Las habilidades avanzadas suman sus dados a la habilidad que exigen (pág. 24). */
function conAvanzada(actor, h) {
  const av = actor.items.filter(i => i.type === "habilidad" && i.system.avanzada && i.system.requisito && i.system.requisito.replace(/ \d+D.*/, "") === h.name);
  return h.system.puntos + av.reduce((a, i) => a + i.system.puntos, 0);
}
/** Penalización de la armadura a Destreza (y a Percepción en las pesadas). */
export function modArmadura(actor, atributo) {
  const a = actor.system.armadura;
  const p = atributo === "des" ? a?.destreza : atributo === "per" ? a?.percepcion : 0;
  return p ? [{ etiqueta: tr("swd6redux.UI.Armadura"), puntos: -p }] : [];
}

export function tirarAtributo(actor, k, o = {}) {
  return tirar(actor, { titulo: R.ATRIBUTOS[k], puntos: actor.system.atributo(k), mods: modArmadura(actor, k), ...o });
}
export function tirarHabilidad(actor, item, o = {}) {
  const s = item.system;
  const p = s.padre || s.avanzada ? s.puntos : conAvanzada(actor, item);
  const mando = item.name === "Mando" ? { combinada: true } : null;
  return tirar(actor, {
    titulo: item.name, puntos: p, mods: modArmadura(actor, s.atributo), extra: mando,
    limite: s.padre ? "especializacion" : R.REACCION5.includes(item.name) ? "reaccion" : "habilidad",
    ...o
  });
}
export function tirarFuerza(actor, k, o = {}) {
  const f = actor.system.fuerza;
  const mods = f.oscuros && !f.consumido && o.oscuro !== false ? [{ etiqueta: tr("swd6redux.UI.LadoOscuro"), puntos: 3 * f.oscuros }] : [];
  return tirar(actor, { titulo: R.FUERZA[k], puntos: R.puntos(f[k]), ...o, mods: [...mods, ...(o.mods ?? [])] });
}

export const REACCIONES = {
  esquivar: { label: "Esquivar", campo: "distancia" }, bloquear: { label: "Bloquear", campo: "cuerpo" },
  bloquearDesarmado: { label: "Bloquear desarmado", campo: "cuerpo" }, espadas: { label: "Espadas láser", campo: "cuerpo" }
};
export function reaccionar(actor, id, o = {}) {
  const x = REACCIONES[id], h = buscarHabilidad(actor, x.label);
  return tirar(actor, {
    titulo: h.nombre, puntos: h.puntos, mods: modArmadura(actor, "des"), limite: R.REACCION5.includes(x.label) ? "reaccion" : h.limite,
    reaccion: true, defensa: { campo: x.campo, tipo: x.label }, boton: tr("swd6redux.UI.Reaccionar"), ...o
  });
}

/* ================ Ataques ================ */

function distanciaA(origen, destino) {
  if (!canvas?.ready || !origen || !destino) return null;
  const d = canvas.grid.measurePath([origen.center, destino.center]).distance;
  const alto = Math.abs((origen.document.elevation ?? 0) - (destino.document.elevation ?? 0));
  return Math.max(d, alto) + Math.min(d, alto) / 2; // combate tridimensional (pág. 122)
}

/** Ataque con un arma. «quien» es el actor que dispara cuando el arma es de un vehículo; «puntosFijos», una tripulación genérica. */
export async function atacar(arma, { quien, puntosFijos, atm = false, rapido } = {}) {
  const dueno = arma.actor, s = arma.system, vehiculo = ["vehiculo", "nave"].includes(dueno.type);
  const actor = vehiculo ? quien : dueno;
  if (s.municion.max && s.municion.valor < 1) return ui.notifications.warn(tr("swd6redux.UI.NameNoTieneMunicionRecargaAntes", { name: arma.name }));
  if (s.clase === "explosivo" && !s.municion.max && s.cantidad < 1) return ui.notifications.warn(tr("swd6redux.UI.NoQuedanUnidadesDeName", { name: arma.name }));
  const nombreHab = s.habilidad || (s.cuerpo ? "Pelear" : tr("swd6redux.UI.Blasteres"));
  const h = puntosFijos != null ? { nombre: nombreHab, puntos: puntosFijos, limite: "ninguno" } : actor ? buscarHabilidad(actor, nombreHab, s.especializacion) : null;
  if (!h) return ui.notifications.warn(vehiculo ? tr("swd6redux.UI.EligeQuienDisparaElArmaEn") : tr("swd6redux.UI.PNoTieneLaHabilidadNombrehab", { p: actor?.name ?? tr("swd6redux.UI.ElActor"), nombreHab }));

  const token = dueno.getActiveTokens?.()[0];
  const blancos = [...(game.user.targets ?? [])].filter(t => t.actor);
  const primero = blancos[0];
  const rango = atm ? s.alcanceAtm : s.alcance;
  const dist = distanciaA(token, primero);
  const alc = s.cuerpo ? null : dist == null ? null : R.alcance(rango, dist);
  if (alc?.id === "fuera") ui.notifications.warn(tr("swd6redux.UI.NameEstaFueraDelAlcanceDe", { name: primero.name, name2: arma.name, dist: Math.round(dist), largo: rango.largo }));
  const e = primero ? R.escala(s.escala, primero.actor.system.escala ?? "personaje") : { ataque: 0, resistir: 0, esquivar: 0, dano: 0 };
  const defCampo = s.cuerpo ? "cuerpo" : "distancia";
  const armado = nombreHab !== "Pelear";
  const equipo = [
    { etiqueta: tr("swd6redux.UI.ControlDeDisparo"), puntos: Math.max(0, R.puntos(s.control) - (vehiculo ? dueno.system.ionizacion : 0)) }, { etiqueta: tr("swd6redux.UI.Escala"), puntos: e.ataque }
  ];
  const nivel = s.cuerpo ? R.nivelPorNombre(s.dificultad) || "muyfacil" : alc?.nivel || "moderada";
  const objetivos = blancos.map(t => ({ uuid: t.actor.uuid, token: t.document.uuid, nombre: t.name, img: t.document.texture?.src ?? t.actor.img, defensa: t.actor.system.turno?.[defCampo] ?? null, escala: t.actor.system.escala ?? "personaje", velocidad: t.actor.system.espacio ?? 0 }));

  const res = await tirar(actor ?? dueno, {
    titulo: arma.name, puntos: h.puntos, mods: actor && puntosFijos == null ? modArmadura(actor, h.atributo) : [], limite: h.limite, equipo, nivel, rapido,
    sinEstado: puntosFijos != null, sinFuerza: puntosFijos != null, siempre: puntosFijos != null, sinAcciones: puntosFijos != null,
    boton: s.cuerpo ? tr("swd6redux.UI.Atacar") : tr("swd6redux.UI.Disparar"),
    ataque: {
      arma: arma.uuid, nombre: arma.name, img: arma.img, cuerpo: s.cuerpo, habilidad: h.nombre, tieneDano: s.tieneDano, espadaLaser: nombreHab === "Espadas láser",
      escala: s.escala, danoEscala: e.dano, objetivos, atacante: (actor ?? dueno).uuid, dueno: dueno.uuid,
      aturdible: s.aturdidor || nombreHab === "Blásteres", aturdidor: s.aturdidor, distancia: dist == null ? "" : `${Math.round(dist)} ${canvas.scene?.grid?.units ?? ""}`,
      resumen: objetivos.map(x => `${x.nombre}${x.defensa?.valor ? ` (defensa ${x.defensa.valor}${x.defensa.total ? ", total" : ""})` : ""}`).join(", "),
      inicial: { alcance: alc && alc.id !== "fuera" ? alc.id : "" }, armado, defensaArma: armado && s.cuerpo, misil: vehiculo && /misil|torpedo|bomba/i.test(arma.name)
    }
  });
  if (res && s.municion.max && arma.isOwner) await arma.update({ "system.municion.valor": Math.max(0, s.municion.valor - 1) });
  if (res && s.clase === "explosivo" && !s.municion.max && nombreHab === "Granadas" && arma.isOwner) await arma.update({ "system.cantidad": Math.max(0, s.cantidad - 1) });
  return res;
}

/** Dificultad de un ataque contra la defensa de un objetivo: escala, armas contra manos desnudas y misiles contra blancos veloces. */
async function contra(a, o, defensa, base) {
  let dif = base;
  if (defensa?.valor) {
    let v = defensa.valor;
    const esq = R.escala(a.escala, o.escala ?? "personaje").esquivar;
    if (esq) v += await suma(esq);
    if (a.cuerpo && defensa.tipo === "Bloquear" && !a.armado) v += 5;
    if (a.cuerpo && defensa.tipo === "Bloquear desarmado" && a.armado) v -= 10; // +10 del atacante armado (pág. 94)
    dif = defensa.total ? base + v : v;
  }
  if (a.misil) dif += o.velocidad >= 6 ? 20 : o.velocidad === 5 ? 15 : o.velocidad === 4 ? 10 : o.velocidad === 3 ? 5 : 0;
  return dif;
}

/** Calcula la dificultad frente a cada objetivo: alcance o defensa, más cobertura y situación. */
async function prepararAtaque(d, a, r) {
  const extraPuntos = (R.COBERTURA[r.cobertura]?.[1] ?? 0) + (R.VISIBILIDAD[r.visibilidad]?.[1] ?? 0) + (R.SITUACION[r.situacion]?.[1] ?? 0) + (R.LOCALIZACION[r.localizacion]?.[1] ?? 0) + R.puntos(r.modDif);
  const extra = await suma(extraPuntos);
  const base = d.dif ?? 0;
  const difs = [];
  if (extraPuntos) difs.push(tr("swd6redux.UI.ExtrapuntosALaDificultadPExtra", { extraPuntos: R.conSigno(extraPuntos), p: extra > 0 ? "+" : "", extra }));
  const objetivos = [];
  for (const o of a.objetivos) {
    const dif = await contra(a, o, o.defensa, base);
    objetivos.push({ uuid: o.uuid, nombre: o.nombre, img: o.img, dif: Math.max(1, dif + extra), defensa: o.defensa?.valor ? o.defensa.tipo : "", escala: o.escala, velocidad: o.velocidad });
  }
  d.objetivos = objetivos;
  if (!objetivos.length && d.dif != null) d.dif = Math.max(1, d.dif + extra);
  if (objetivos.length) d.dif = null;
  d.difMods = difs;
  d.alcance = r.alcance ? R.ALCANCES[r.alcance].label : "";
  d.ataque = {
    arma: a.arma, nombre: a.nombre, img: a.img, tieneDano: a.tieneDano, espadaLaser: a.espadaLaser, atacante: a.atacante, dueno: a.dueno, danoEscala: a.danoEscala, escala: a.escala, cuerpo: a.cuerpo, armado: a.armado, misil: a.misil,
    aturdir: !!r.aturdir, localizacion: r.localizacion || "", fuerza: !!(await fromUuid(a.atacante))?.system?.turno?.fuerza, alcance: r.alcance || "", base, extra
  };
}

/** Vuelve a leer las defensas de los objetivos: útil si reaccionan después del disparo. */
async function recalcular(msg) {
  const d = msg.flags[SYS];
  const objetivos = [];
  for (const o of d.objetivos) {
    const def = (await fromUuid(o.uuid))?.system?.turno?.[d.ataque.cuerpo ? "cuerpo" : "distancia"];
    objetivos.push(def?.valor ? { ...o, dif: Math.max(1, (await contra(d.ataque, o, def, d.ataque.base)) + d.ataque.extra), defensa: def.tipo } : o);
  }
  await actualizar(msg, { objetivos });
}

/* ================ Daño y resistencia ================ */

/** Puntos de daño de un arma: "FOR+1D" usa la Fortaleza del atacante, doblada si gasta un Punto de Fuerza. */
export function puntosDano(texto, atacante, { fuerza = false, max = "" } = {}) {
  const t = String(texto).toUpperCase().replace(/\s/g, "");
  if (!t.startsWith("FOR")) return R.puntos(t);
  const p = (atacante?.system?.atributo?.("for") ?? 0) * (fuerza ? 2 : 1) + R.puntos(t.slice(3).replace(/^\+/, ""));
  return max && R.puntos(max) ? Math.min(p, R.puntos(max)) : p;
}

async function tirarDano(msg) {
  const d = msg.flags[SYS], a = d.ataque;
  const arma = await fromUuid(a.arma), atacante = await fromUuid(a.atacante), dueno = await fromUuid(a.dueno);
  if (!arma) return ui.notifications.warn(tr("swd6redux.UI.ElArmaYaNoExiste"));
  const s = arma.system, tramos = s.tramos ? s.tramos.split("/") : [];
  const radios = (s.radio.match(/[\d.]+/g) ?? []).slice(-tramos.length);
  const base = puntosDano(s.dano, atacante, { fuerza: a.fuerza, max: s.danoMax });
  const r = await formulario({
    titulo: tr("swd6redux.UI.DanoName", { name: arma.name }), boton: tr("swd6redux.UI.TirarDano"), ancho: 400,
    contenido: await plantilla("dialogos/dano", { base: R.codigo(base + a.danoEscala), texto: s.danoTexto || s.dano, fuerza: /^FOR/i.test(s.dano), tramos: tramos.map((x, i) => ({ x, d: radios[i] ? `hasta ${radios[i]} m` : `tramo ${i + 1}` })) })
  });
  if (!r) return;
  const loc = R.LOCALIZACION[a.localizacion] ?? R.LOCALIZACION[""];
  const ion = dueno?.system?.ionizacion ?? 0;
  const p = (tramos.length ? R.puntos(r.tramo) : base) + a.danoEscala + R.puntos(r.dados) - ion;
  if (p < 3) return ui.notifications.warn(tr("swd6redux.UI.ElDanoQuedaPorDebajoDe"));
  const t = await lanzar(p);
  const mods = [];
  if (a.danoEscala) mods.push(tr("swd6redux.UI.EscalaDanoescala", { danoEscala: R.codigo(a.danoEscala) }));
  if (loc[2]) mods.push(`${loc[0]} ${loc[2] > 0 ? "+" : ""}${loc[2]}`);
  if (R.puntos(r.dados)) mods.push(tr("swd6redux.UI.DadosExtraP", { p: R.conSigno(R.puntos(r.dados)) }));
  if (ion) mods.push(tr("swd6redux.UI.ControlesIonizadosIon", { ion: R.codigo(ion) }));
  await publicar(atacante ?? dueno, {
    tipo: "dano", titulo: arma.name, codigo: R.codigo(p), dados: t.dados, salvaje: t.salvaje, plano: t.plano, suma: loc[2] + (Number(r.plano) || 0), mods, resolucion: "normal",
    limite: a.fuerza || !atacante?.system?.puntos ? 0 : R.LIMITE_PP.dano,
    dano: { tipo: s.tipoDano, aturdir: a.aturdir || s.aturdidor, ionico: s.ionico, escala: a.escala },
    objetivos: d.objetivos.filter(o => totalDe(d) >= o.dif).map(o => ({ uuid: o.uuid, nombre: o.nombre, img: o.img }))
  }, { rolls: [t.roll] });
  await actualizar(msg, { cerrada: true });
}

/** Resiste un daño: tira Fortaleza y armadura, o resistencia y escudos, y aplica el resultado. */
export async function resistir(actor, dano, nombre = tr("swd6redux.UI.Dano")) {
  const s = actor.system, vehiculo = ["vehiculo", "nave"].includes(actor.type);
  const e = R.escala(dano.escala ?? "personaje", s.escala ?? "personaje");
  const equipo = [{ etiqueta: tr("swd6redux.UI.Escala"), puntos: e.resistir }];
  let base, extra = null;
  if (vehiculo) {
    base = R.puntos(s.resistencia);
    if (!dano.ionico && s.escudosActuales) extra = { angulos: ["frontal", "trasero", "izquierdo", "derecho"].map(k => ({ k, v: Math.min(s.escudos[k], Math.floor(s.escudosActuales / 3)) })).filter(x => x.v) };
  } else {
    base = s.atributo("for");
    equipo.push({ etiqueta: tr("swd6redux.UI.Armadura"), puntos: s.armadura[dano.tipo ?? "fisico"] });
  }
  return tirar(actor, {
    titulo: vehiculo ? `${actor.type === "nave" ? "Casco" : "Resistencia"} contra ${nombre}` : tr("swd6redux.UI.ResistirNombre", { nombre }), puntos: base, equipo, sinAcciones: true, siempre: true, limite: vehiculo ? "ninguno" : "resistencia",
    numero: dano.total, boton: tr("swd6redux.UI.Resistir"), extra, texto: tr("swd6redux.UI.DanoRecibidoTotal", { total: dano.total }),
    alTirar: async (d, r) => {
      const escudo = extra?.angulos.find(x => x.k === r.angulo)?.v;
      if (escudo) { d.suma += await suma(escudo * 3); d.mods.push(tr("swd6redux.UI.EscudoAnguloEscudoD", { angulo: r.angulo, escudo })); }
      d.dif = null; d.resistencia = { ...dano, actor: actor.uuid, vehiculo }; d.oculta = false;
    }
  });
}

/** Aplica el resultado de una tirada de resistencia. */
async function aplicarResistencia(msg) {
  const d = msg.flags[SYS], x = d.resistencia, actor = await fromUuid(x.actor);
  const margen = x.total - totalDe(d);
  const lineas = await actor.recibirDano(margen, x);
  await actualizar(msg, { aplicado: { margen, lineas }, cerrada: true });
}

/* ================ Botones de las tarjetas ================ */

const ACCIONES = {
  pp: msg => gastarPP(msg),
  uno: (msg, d, b) => actualizar(msg, { resolucion: b.dataset.valor }),
  dano: msg => tirarDano(msg),
  recalcular: msg => recalcular(msg),
  aplicar: msg => aplicarResistencia(msg),
  async resistir(msg, d, b) {
    const a = await fromUuid(b.dataset.uuid);
    if (!a?.isOwner) return ui.notifications.warn(tr("swd6redux.UI.SoloPuedeResistirQuienControlaA"));
    await resistir(a, { ...d.dano, total: totalDe(d) }, d.titulo);
  },
  async resistirSeleccion(msg, d) {
    const sel = canvas?.tokens?.controlled.map(t => t.actor).filter(Boolean) ?? [];
    if (!sel.length && game.user.character) sel.push(game.user.character);
    if (!sel.length) return ui.notifications.warn(tr("swd6redux.UI.SeleccionaLosTokensQueRecibenEl"));
    for (const a of sel) await resistir(a, { ...d.dano, total: totalDe(d) }, d.titulo);
  },
  async autolesion(msg, d) {
    const a = await fromUuid(d.ataque.atacante), arma = await fromUuid(d.ataque.arma);
    const total = await suma(R.puntos(arma.system.dano));
    await resistir(a, { total, tipo: "energia", escala: "personaje" }, arma.name);
  },
  async colision(msg, d, b) {
    const a = await fromUuid(d.vehiculo ?? d.actor);
    if (!a?.isOwner) return;
    await resistir(a, { total: await suma(R.puntos(b.dataset.codigo)), tipo: "fisico", escala: a.system.escala }, tr("swd6redux.UI.LaColision"));
  },
  async mantener(msg, d) {
    const p = await fromUuid(d.poder);
    await p?.update({ "system.activo": true });
    await actualizar(msg, { poder: null });
  },
  async bandoUltimo(msg, d) {
    const c = game.combats.get(d.iniciativa.combate);
    await c?.actuarUltimo(d.iniciativa.bando);
    await actualizar(msg, { iniciativa: null });
  },
  pedida: (msg, d) => game.swd6.responderPeticion(d.peticion)
};

/** Conecta los botones de una tarjeta y esconde lo que ese usuario no puede ver o usar. */
export function alMostrar(msg, html) {
  const d = msg.flags?.[SYS];
  if (!d) return;
  html.classList.add("swd6-mensaje");
  const mio = msg.isAuthor || game.user.isGM;
  for (const n of html.querySelectorAll("[data-ver]")) {
    if (n.dataset.ver === "dj" ? !game.user.isGM : n.dataset.ver === "autor" ? !mio : false) n.remove();
  }
  if (d.oculta && !game.user.isGM) html.querySelectorAll("[data-dificultad]").forEach(n => n.remove());
  html.querySelectorAll("[data-accion]").forEach(b => b.addEventListener("click", async ev => {
    ev.preventDefault();
    if (b.getAttribute("aria-busy")) return;
    b.setAttribute("aria-busy", "true");
    try { await ACCIONES[b.dataset.accion]?.(msg, msg.flags[SYS], b); } finally { b.removeAttribute("aria-busy"); }
  }));
}

registraDatos({ NOM_LIMITE, REACCIONES });
