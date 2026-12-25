/**
 * Ilustraciones de los manuales. El sistema no las distribuye: el director elige sus PDF
 * y se recortan en su navegador a una carpeta de datos que comparten todos sus mundos.
 */
import { LIBROS } from "./laminas-datos.mjs";
import { SYS, RUTA, ajuste, formulario } from "./util.mjs";

const CARPETA = "swd6redux-laminas";
const id = clave => clave.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
const claveDe = d => `${d.type}/${d.name}`;
const Archivos = () => foundry.applications.apps.FilePicker.implementation;

let hechas = new Set();
export const recordar = () => { hechas = new Set(ajuste("laminas")); };

/** Rutas de la ilustración de un documento: «cara» cuadrada para retrato y token, «lamina» completa. */
export function lamina(doc) {
  const i = id(doc.flags?.[SYS]?.lamina ?? claveDe(doc));
  return hechas.has(i) ? { cara: `${CARPETA}/${i}-cara.webp`, lamina: `${CARPETA}/${i}.webp` } : null;
}
const conIcono = img => !img || img.startsWith(`${RUTA}/icons/`);
/** Cambios para dejar fija la ilustración en un actor, o null si ya tiene imagen propia. */
export function cambiosDe(actor) {
  const l = lamina(actor);
  return l && conIcono(actor._source.img) ? { img: l.cara, "prototypeToken.texture.src": l.cara, [`flags.${SYS}.lamina`]: actor.flags?.[SYS]?.lamina ?? claveDe(actor) } : null;
}
/** Enseña la ilustración sin escribir en el documento: los compendios se sustituyen al actualizar el sistema. */
export function vestir(doc) {
  if (!conIcono(doc._source.img)) return;
  const l = lamina(doc);
  if (l) doc.img = l.cara;
}
export function vestirIndices() {
  for (const p of game.packs) if (p.metadata.packageName === SYS) for (const e of p.index) if (e.type && conIcono(e.img)) e.img = lamina({ type: e.type, name: e.name })?.cara ?? e.img;
}

/* ================ Recorte ================ */

/** Vuelve transparente el papel que rodea la figura, entrando solo desde los bordes. */
export function quitarPapel(img) {
  const { width: w, height: h, data: p } = img, papel = i => p[i * 4 + 3] < 8 || (p[i * 4] > 238 && p[i * 4 + 1] > 238 && p[i * 4 + 2] > 236);
  const visto = new Uint8Array(w * h), cola = [];
  const meter = i => { if (!visto[i] && papel(i)) { visto[i] = 1; cola.push(i); } };
  for (let x = 0; x < w; x++) { meter(x); meter((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { meter(y * w); meter(y * w + w - 1); }
  while (cola.length) {
    const i = cola.pop(), x = i % w;
    if (x) meter(i - 1);
    if (x < w - 1) meter(i + 1);
    if (i >= w) meter(i - w);
    if (i < w * (h - 1)) meter(i + w);
  }
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let i = 0; i < w * h; i++) {
    const x = i % w, y = (i / w) | 0;
    if (visto[i]) { p[i * 4 + 3] = 0; continue; }
    // El contorno se funde según lo claro que sea, para no dejar un halo blanco
    if ((x && visto[i - 1]) || (x < w - 1 && visto[i + 1]) || (y && visto[i - w]) || (y < h - 1 && visto[i + w])) p[i * 4 + 3] = Math.min(255, (255 - Math.min(p[i * 4], p[i * 4 + 1], p[i * 4 + 2])) * 3);
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return { x: x0, y: y0, w: Math.max(1, x1 - x0 + 1), h: Math.max(1, y1 - y0 + 1) };
}

const lienzo = (w, h) => Object.assign(document.createElement("canvas"), { width: Math.round(w), height: Math.round(h) });
const webp = (c, n) => new Promise(r => c.toBlob(b => r(new File([b], n, { type: "image/webp" })), "image/webp", 0.86));

/** De arriba (0) a abajo (1), dónde queda lo importante cuando no es la parte de arriba. */
const ANCLA = { "especie/Clon de la República": 1, "pnj/Soldado clon": 1, "pnj/Droide sonda ojo oscuro": 1, "criatura/Katarn": 0.45 };
/** Del objeto de imagen del PDF salen la lámina entera y la cara cuadrada. */
export async function recortar(o, nombre, ancla = 0) {
  const e = Math.min(1, 1000 / Math.max(o.width, o.height)), c = lienzo(o.width * e, o.height * e), g = c.getContext("2d", { willReadFrequently: true });
  g.imageSmoothingQuality = "high";
  g.drawImage(o.bitmap, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height), r = quitarPapel(d);
  g.putImageData(d, 0, 0);
  const l = lienzo(r.w, r.h);
  l.getContext("2d").drawImage(c, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  // De una figura de pie interesa la cabeza; lo apaisado se encaja entero
  const f = lienzo(400, 400), k = f.getContext("2d"), alta = r.h > r.w * 1.3, m = 400 / (alta ? r.w : Math.max(r.w, r.h));
  k.imageSmoothingQuality = "high";
  k.drawImage(l, (400 - r.w * m) / 2, alta ? (400 - r.h * m) * ancla : (400 - r.h * m) / 2, r.w * m, r.h * m);
  return [await webp(l, `${nombre}.webp`), await webp(f, `${nombre}-cara.webp`)];
}

/** Recorre un PDF y entrega cada ilustración ya recortada. */
export async function extraer(archivo, alHallar, alAvanzar = () => {}) {
  const lib = await import("../lib/pdfjs/pdf.min.mjs");
  lib.GlobalWorkerOptions.workerSrc = new URL("../lib/pdfjs/pdf.worker.min.mjs", import.meta.url).href;
  const url = URL.createObjectURL(archivo), tarea = lib.getDocument({ url, disableFontFace: true, verbosity: 0 });
  try {
    const pdf = await tarea.promise, libro = LIBROS.find(l => l.paginas === pdf.numPages);
    if (!libro) return null;
    let n = 0;
    for (const [pag, w, h, ...claves] of libro.laminas) {
      const p = await pdf.getPage(pag), ops = await p.getOperatorList();
      const nombre = ops.fnArray.map((f, i) => (f === lib.OPS.paintImageXObject ? ops.argsArray[i] : null)).find(a => a && a[1] === w && a[2] === h)?.[0];
      if (nombre) {
        const o = await new Promise(r => (nombre.startsWith("g_") ? p.commonObjs : p.objs).get(nombre, r));
        if (o?.bitmap) { for (const c of claves) await alHallar(c, await recortar(o, id(c), ANCLA[c])); }
      }
      p.cleanup();
      alAvanzar(++n / libro.laminas.length, libro.nombre);
    }
    return libro.nombre;
  } finally { await tarea.destroy(); URL.revokeObjectURL(url); }
}

/* ================ Ventana del director ================ */

export async function importarLaminas() {
  let archivos = [];
  const r = await formulario({
    titulo: "Ilustraciones de los manuales", boton: "Importar", ancho: 460,
    contenido: `<p>Elige tus PDF de SWD6 Redux y de Razas de la Galaxia. Sus ilustraciones se recortan en este ordenador y se guardan en tu carpeta de datos, para todos tus mundos.</p>
      <label class="campo"><span>Archivos PDF</span><input type="file" accept="application/pdf" multiple data-pdf></label>
      <p class="nota">Tarda alrededor de un minuto. No cierres Foundry mientras tanto.</p>`,
    alMontar: form => form.querySelector("[data-pdf]").addEventListener("change", ev => { archivos = [...ev.target.files]; })
  });
  if (!r) return;
  if (!archivos.length) return ui.notifications.warn("No has elegido ningún PDF.");
  await Archivos().createDirectory("data", CARPETA).catch(() => { /* ya existe */ });
  const nuevas = new Set(ajuste("laminas")), antes = nuevas.size, aviso = ui.notifications.info("Preparando las ilustraciones", { progress: true });
  const subir = async f => { if (!(await Archivos().upload("data", CARPETA, f, {}, { notify: false }))?.path) throw new Error(`No se pudo guardar ${f.name}. Comprueba que tu usuario puede subir archivos.`); };
  try {
    for (const a of archivos) {
      const libro = await extraer(a, async (clave, fs) => { for (const f of fs) await subir(f); nuevas.add(id(clave)); }, (pct, l) => aviso.update({ pct, message: `Ilustraciones de ${l}` }));
      if (!libro) ui.notifications.warn(`${a.name} no coincide con ninguno de los dos manuales.`);
    }
  } catch (e) { console.error(e); ui.notifications.error(e.message); }
  aviso.remove?.();
  await game.settings.set(SYS, "laminas", [...nuevas]);
  const cambios = game.actors.map(a => ({ a, c: cambiosDe(a) })).filter(x => x.c);
  for (const { a, c } of cambios) await a.update(c);
  ui.notifications.info(`${nuevas.size - antes} fichas nuevas con ilustración${cambios.length ? ` y ${cambios.length} actores actualizados` : ""}.`);
}

/** Al abrir un mundo nuevo se reaprovecha lo ya importado; si no hay nada, se ofrece una sola vez. */
export async function prepararLaminas() {
  if (game.user !== game.users.activeGM || ajuste("laminas").length) return;
  const b = await Archivos().browse("data", CARPETA).catch(() => null);
  const ya = (b?.files ?? []).map(f => /([^/]+)-cara\.webp$/.exec(f)?.[1]).filter(Boolean);
  if (ya.length) return game.settings.set(SYS, "laminas", ya);
  if (ajuste("laminasOfrecidas")) return;
  await game.settings.set(SYS, "laminasOfrecidas", true);
  return importarLaminas();
}
