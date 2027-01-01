/**
 * Guardado seguro de las hojas. Es igual en todos los sistemas y módulos.
 *
 * Foundry descarta el envío ENTERO de una hoja si un solo valor no valida: un número fuera de rango, un campo numérico
 * vacío, el nombre en blanco, una opción que ya no existe o el mismo campo dos veces en el formulario. Como la hoja no se
 * repinta, el valor malo sigue escrito y tampoco se guarda nada de lo que se cambie después.
 *
 *   _processFormData(ev, form, fd) { return delFormulario(this, super._processFormData(ev, form, fd)); }
 *   añadir(ev, el) { const l = listaViva(this, "system.idiomas"); l.push({ … }); return this.document.update({ "system.idiomas": l }); }
 */
const esObjeto = v => !!v && typeof v === "object" && !Array.isArray(v);

/** Las listas de un formulario llegan como {0: …, 1: …}: vuelven a ser listas, con lo guardado en lo que el formulario no trae. */
export function aListas(d, guardado) {
  for (const [k, v] of Object.entries(d ?? {})) {
    const g = guardado?.[k];
    if (Array.isArray(g) && esObjeto(v) && Object.keys(v).every(i => /^\d+$/.test(i))) d[k] = g.map((x, i) => (i in v ? (esObjeto(x) && esObjeto(v[i]) ? foundry.utils.mergeObject(foundry.utils.deepClone(x), aListas(v[i], x)) : v[i]) : x));
    else if (esObjeto(v)) aListas(v, g);
  }
  return d;
}

/** ¿Aceptaría el campo este valor? Cubre también las validaciones propias de cada campo (un código de dados, una fórmula). */
function vale(campo, v) { try { return !campo.validate?.(campo.clean ? campo.clean(v) : v); } catch { return false; } }

/** Ajusta un valor a su campo del esquema. Lo que no se puede ajustar se queda como estaba guardado. */
export function ajusta(v, campo, antes) {
  const F = foundry.data.fields;
  if (!campo) return v;
  if (campo instanceof F.SchemaField) {
    if (!esObjeto(v)) return antes;
    for (const k of Object.keys(v)) { const c = campo.fields[k]; if (!c) continue; const r = ajusta(v[k], c, antes?.[k]); if (r === undefined) delete v[k]; else v[k] = r; }
    return v;
  }
  if (campo instanceof F.ArrayField) return Array.isArray(v) ? v.map((x, i) => ajusta(x, campo.element, antes?.[i])).filter(x => x !== undefined) : v;
  if (F.TypedObjectField && campo instanceof F.TypedObjectField) { if (esObjeto(v)) for (const k of Object.keys(v)) { if (k.startsWith("-=") || k.startsWith("==")) continue; const r = ajusta(v[k], campo.element, antes?.[k]); if (r === undefined) delete v[k]; else v[k] = r; } return v; }
  // El mismo campo dos veces en la hoja llega como lista: vale el que se acaba de cambiar.
  if (Array.isArray(v)) v = v.find(x => String(x ?? "") !== String(antes ?? "")) ?? v[0];
  if (campo instanceof F.NumberField) {
    if (v === null || v === "" || v === undefined) return campo.nullable ? null : antes;
    let n = Number(v); if (!Number.isFinite(n)) return antes;
    if (campo.integer) n = Math.round(n);
    if (Number.isFinite(campo.min)) n = Math.max(n, campo.min);
    if (Number.isFinite(campo.max)) n = Math.min(n, campo.max);
    return vale(campo, n) ? n : antes;
  }
  if (campo instanceof F.StringField) {
    if (v === null || v === undefined) return campo.nullable ? null : antes;
    if (typeof v !== "string") return antes;
    const c = typeof campo.choices === "function" ? campo.choices() : campo.choices;
    if (c && v !== "" && !(Array.isArray(c) ? c.includes(v) : v in c)) return antes;
    if (c && v === "" && !campo.blank) return antes;
    return vale(campo, v) ? v : antes;
  }
  return vale(campo, v) ? v : antes;
}

/** Si un valor se ha ajustado o rechazado, el campo enseña lo que queda guardado, no lo que se escribió. */
function refleja(hoja, d, guardado) {
  const f = hoja.form ?? (hoja.element?.tagName === "FORM" ? hoja.element : hoja.element?.querySelector?.("form"));
  for (const e of f?.querySelectorAll?.("input[name^='system.'], textarea[name^='system.']") ?? []) {
    if (!["text", "number", "textarea"].includes(e.type) || e.disabled || e.readOnly) continue;
    const r = e.name.slice(7), v = foundry.utils.getProperty(d.system, r) ?? foundry.utils.getProperty(guardado, r);
    if (!["string", "number"].includes(typeof v) || String(v) === e.value || (e.value !== "" && Number(e.value) === Number(v))) continue;
    e.value = String(v);
  }
}

/** Deja los datos de un formulario listos para guardar. `listas: false` si la hoja ya convierte sus listas por su cuenta. */
export function delFormulario(hoja, d, { listas = true } = {}) {
  const doc = hoja.document; if (!d || !doc) return d;
  if ("name" in d && !String(d.name ?? "").trim()) delete d.name;
  if ("img" in d && !d.img) delete d.img;
  if (esObjeto(d.system)) {
    const guardado = doc._source?.system ?? {};
    if (listas) aListas(d.system, guardado);
    const esquema = doc.system?.schema; if (esquema?.fields) { ajusta(d.system, esquema, guardado); refleja(hoja, d, guardado); }
  }
  return d;
}

/**
 * Una lista tal como está escrita ahora en la hoja. Al pulsar «añadir» o «quitar», lo recién tecleado en otra fila puede
 * no haberse guardado todavía, y partir de lo guardado lo borraría.
 */
export function listaViva(hoja, ruta) {
  const doc = hoja.document, f = hoja.form ?? (hoja.element?.tagName === "FORM" ? hoja.element : hoja.element?.querySelector?.("form"));
  const guardada = () => foundry.utils.deepClone(foundry.utils.getProperty(doc._source ?? doc.toObject(), ruta) ?? []);
  if (!f || !hoja.isEditable) return guardada();
  try { const v = foundry.utils.getProperty(hoja._processFormData(null, f, new foundry.applications.ux.FormDataExtended(f)), ruta); return Array.isArray(v) ? v : guardada(); } catch { return guardada(); }
}

const filas = new Map();
/**
 * Pone en fila los cambios de una lista que se guarda campo a campo. La lista se lee DENTRO de la función: así dos cambios
 * seguidos (o un cambio y un «añadir») no parten los dos de la misma copia y el segundo no borra al primero.
 */
export function enFila(doc, f) {
  const k = doc.uuid, p = (filas.get(k) ?? Promise.resolve()).catch(() => {}).then(f);
  filas.set(k, p); const fin = () => { if (filas.get(k) === p) filas.delete(k); }; p.then(fin, fin);
  return p;
}
