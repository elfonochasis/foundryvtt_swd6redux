export const SYS = "swd6redux";
export const RUTA = `systems/${SYS}`;
export const { DialogV2 } = foundry.applications.api;
export const esc = s => foundry.utils.escapeHTML ? foundry.utils.escapeHTML(String(s ?? "")) : String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const plantilla = (n, d) => foundry.applications.handlebars.renderTemplate(`${RUTA}/templates/${n}.hbs`, d);
export const ajuste = k => game.settings.get(SYS, k);
export const opciones = (o, sel) => Object.entries(o).map(([k, v]) => `<option value="${k}" ${k === String(sel ?? "") ? "selected" : ""}>${esc(Array.isArray(v) ? v[0] : v?.label ?? v)}</option>`).join("");

/** Ventana de formulario. Devuelve los valores o null si se cierra. «alMontar» recibe el <form>. */
export async function formulario({ titulo, contenido, boton = "Tirar", icono, extra = [], alMontar, ancho = 480 }) {
  const leer = b => {
    const datos = {};
    for (const n of b.form.elements) if (n.name) {
      if (n.type === "radio" && !n.checked) continue;
      datos[n.name] = n.type === "checkbox" ? n.checked : n.type === "number" || n.dataset.num !== undefined ? Number(n.value) || 0 : n.value;
    }
    return datos;
  };
  return DialogV2.wait({
    window: { title: titulo, resizable: true }, classes: ["swd6", "swd6-dialogo"], position: { width: ancho }, content: contenido, rejectClose: false,
    render: (ev, dlg) => alMontar?.((dlg?.element ?? dlg).querySelector("form"), dlg),
    buttons: [{ action: "ok", label: boton, icon: icono, default: true, callback: (ev, b) => leer(b) }, ...extra.map(x => ({ action: x.id, label: x.label, callback: (ev, b) => ({ ...leer(b), accion: x.id }) }))]
  }).then(r => (r && typeof r === "object" ? r : null));
}

export const confirmar = (titulo, texto) => DialogV2.confirm({ window: { title: titulo }, classes: ["swd6", "swd6-dialogo"], content: `<p>${texto}</p>`, rejectClose: false });
export const enriquecer = (t, doc) => foundry.applications.ux.TextEditor.implementation.enrichHTML(t ?? "", { relativeTo: doc, secrets: doc?.isOwner });
/** Director conectado que resuelve las automatizaciones, para que solo las haga uno. */
export const soyArbitro = () => game.users.activeGM?.isSelf ?? false;
