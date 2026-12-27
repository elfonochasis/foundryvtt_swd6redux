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
export const recordar = () => { hechas = new Set(ajuste("laminas")); ponerEscenas(); };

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

const HUECO = 0.0008; // parte de la imagen: por debajo suele ser un brillo de la propia figura

/**
 * Vuelve transparente el papel que rodea la figura. El tono se mide en el borde, porque cada lámina tiene el suyo.
 * También se quita donde queda encerrado, por ejemplo entre las piernas: «huecos» es cuánto puede apartarse del tono (0, nada). En una «escena» solo se redondean las esquinas.
 */
export function quitarPapel(img, { escena = false, huecos = 8 } = {}) {
  const { width: w, height: h, data: p } = img;
  if (escena) {
    const r = Math.min(w, h) * 0.09;
    for (let i = 0; i < w * h; i++) { const x = i % w, y = (i / w) | 0, d = Math.hypot(Math.max(0, r - x, x - w + 1 + r), Math.max(0, r - y, y - h + 1 + r)); p[i * 4 + 3] *= Math.min(1, Math.max(0, r - d + 0.5)); }
    return { x: 0, y: 0, w, h };
  }
  const N = w * h, borde = [], fondo = new Uint8Array(N), cola = [];
  for (let x = 0; x < w; x++) borde.push(x, N - 1 - x);
  for (let y = 0; y < h; y++) borde.push(y * w, y * w + w - 1);
  const claros = borde.filter(i => p[i * 4 + 3] > 8 && Math.min(p[i * 4], p[i * 4 + 1], p[i * 4 + 2]) > 224), suelto = claros.length > borde.length / 4;
  const tono = [0, 1, 2].map(c => (suelto ? claros.map(i => p[i * 4 + c]).sort((m, n) => m - n)[claros.length >> 1] : 255));
  const lejos = i => (p[i * 4 + 3] < 9 ? 0 : Math.max(tono[0] - p[i * 4], tono[1] - p[i * 4 + 1], tono[2] - p[i * 4 + 2]));
  const vecinos = i => { const x = i % w, v = []; if (x) v.push(i - 1); if (x < w - 1) v.push(i + 1); if (i >= w) v.push(i - w); if (i < N - w) v.push(i + w); return v; };
  const inundar = tope => { while (cola.length) for (const v of vecinos(cola.pop())) if (!fondo[v] && lejos(v) <= tope) { fondo[v] = 1; cola.push(v); } };
  // Algunos escaneos traen una línea pegada al canto
  if (suelto) { const m = Math.ceil(Math.min(w, h) / 120); for (let i = 0; i < N; i++) { const x = i % w, y = (i / w) | 0; if (Math.min(x, w - 1 - x, y, h - 1 - y) < m) { fondo[i] = 1; cola.push(i); } } }
  for (const i of borde) if (!fondo[i] && lejos(i) <= 16) { fondo[i] = 1; cola.push(i); }
  inundar(16);
  if (suelto && huecos) {
    const visto = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (fondo[i] || visto[i] || lejos(i) > huecos) continue;
      const zona = [i]; visto[i] = 1;
      for (let k = 0; k < zona.length; k++) for (const v of vecinos(zona[k])) if (!visto[v] && !fondo[v] && lejos(v) <= huecos) { visto[v] = 1; zona.push(v); }
      if (zona.length >= HUECO * N) for (const z of zona) { fondo[z] = 1; cola.push(z); }
    }
    inundar(16);
  }
  // Tres píxeles de contorno: transparencia según lo que se parecen al papel, y se les resta su color para no dejar halo
  let capa = [];
  const dist = Uint8Array.from(fondo);
  for (let i = 0; i < N; i++) if (fondo[i]) { p[i * 4 + 3] = 0; for (const v of vecinos(i)) if (!dist[v]) { dist[v] = 2; capa.push(v); } }
  for (const firme of [120, 75, 40]) {
    const otra = [];
    for (const i of capa) {
      const a = Math.min(1, Math.max(0, lejos(i)) / firme);
      if (a === 1) continue; // un trazo firme cierra la figura: detrás ya no hay papel
      for (let c = 0; c < 3; c++) p[i * 4 + c] = a ? (p[i * 4 + c] - tono[c] * (1 - a)) / a : 0; p[i * 4 + 3] *= a;
      for (const v of vecinos(i)) if (!dist[v]) { dist[v] = 2; otra.push(v); }
    }
    capa = otra;
  }
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let i = 0; i < N; i++) if (p[i * 4 + 3] > 20) { const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { x: x0, y: y0, w: Math.max(1, x1 - x0 + 1), h: Math.max(1, y1 - y0 + 1) };
}

const lienzo = (w, h) => Object.assign(document.createElement("canvas"), { width: Math.round(w), height: Math.round(h) });
const webp = (c, n) => new Promise(r => c.toBlob(b => r(new File([b], n, { type: "image/webp" })), "image/webp", 0.86));

/** De arriba (0) a abajo (1), dónde queda lo importante cuando no es la parte de arriba. */
const ANCLA = { "especie/Clon de la República": 1, "pnj/Soldado clon": 1, "pnj/Droide sonda ojo oscuro": 1, "criatura/Katarn": 0.45 };
/** Cuadros completos cuyo cielo claro se confundiría con el papel. */
const ESCENAS = ["vehiculo/Flare-S", "personaje/Ewok"];
/** Figuras con ropa o blindaje blancos: buscar papel dentro de ellas las agujerearía. */
const CERRADAS = ["criatura/Torbull ukiano", "equipo/Datapad", "equipo/Vara luminosa", "especie/Chiss", "pnj/Droide agromecánico R4", "pnj/Droide secretario CZ", "pnj/Súper droide de batalla", "vehiculo/Geodeslizador X-34"];
const cerrada = c => c.startsWith("nave/") || (c.startsWith("personaje/") && !/Droide|Nativa/.test(c)) || CERRADAS.includes(c);
/** Del objeto de imagen del PDF salen la lámina entera y la cara cuadrada. */
export async function recortar(o, nombre, { ancla = 0, ...papel } = {}) {
  const e = Math.min(1, 1000 / Math.max(o.width, o.height)), c = lienzo(o.width * e, o.height * e), g = c.getContext("2d", { willReadFrequently: true });
  g.imageSmoothingQuality = "high";
  g.drawImage(o.bitmap, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height), r = quitarPapel(d, papel);
  g.putImageData(d, 0, 0);
  const l = lienzo(r.w, r.h);
  l.getContext("2d").drawImage(c, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  // De una figura de pie interesa la cabeza; lo apaisado se encaja entero
  const f = lienzo(400, 400), k = f.getContext("2d"), alta = r.h > r.w * 1.3, m = 400 / (alta ? r.w : Math.max(r.w, r.h));
  k.imageSmoothingQuality = "high";
  k.drawImage(l, (400 - r.w * m) / 2, alta ? (400 - r.h * m) * ancla : (400 - r.h * m) / 2, r.w * m, r.h * m);
  return [await webp(l, `${nombre}.webp`), await webp(f, `${nombre}-cara.webp`)];
}

/** Franja de cada escena que sirve de cabecera, en partes de la imagen: [x, y, ancho, alto]. Evita rótulos y esquinas redondeadas. */
export const FRANJAS = {
  "escena/personaje": [0, 0.425, 1, 0.34], "escena/pnj": [0, 0.43, 1, 0.325], "escena/criatura": [0, 0.43, 1, 0.325], "escena/objeto": [0.03, 0.05, 0.94, 0.8],
  "escena/vehiculo": [0.03, 0.04, 0.94, 0.92], "escena/dano": [0.03, 0.04, 0.94, 0.92], "escena/salto": [0.03, 0.05, 0.94, 0.9], "escena/nave": [0.03, 0.04, 0.94, 0.92],
  "escena/especie": [0.03, 0.04, 0.94, 0.92], "escena/poder": [0.04, 0.04, 0.92, 0.6], "escena/luz": [0.35, 0.04, 0.6, 0.5], "escena/oscuro": [0.04, 0.04, 0.4, 0.4]
};
export async function franja(o, clave) {
  const [x, y, w, h] = FRANJAS[clave], e = Math.min(1, 1200 / (o.width * w)), c = lienzo(o.width * w * e, o.height * h * e), g = c.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(o.bitmap, o.width * x, o.height * y, o.width * w, o.height * h, 0, 0, c.width, c.height);
  return [await webp(c, `${id(clave)}.webp`)];
}
/** Deja cada escena importada en una variable CSS; sin ella, la cabecera es metal liso. */
function ponerEscenas() {
  document.documentElement.classList.toggle("swd6-con-escenas", [...hechas].some(i => i.startsWith("escena-")));
  for (const clave of Object.keys(FRANJAS)) {
    const i = id(clave), v = `--${i}`;
    if (hechas.has(i)) document.documentElement.style.setProperty(v, `url("${new URL(foundry.utils.getRoute(`${CARPETA}/${i}.webp`), location.origin).href}")`);
    else document.documentElement.style.removeProperty(v);
  }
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
        if (o?.bitmap) { for (const c of claves) await alHallar(c, FRANJAS[c] ? await franja(o, c) : await recortar(o, id(c), { ancla: ANCLA[c], escena: ESCENAS.includes(c), huecos: cerrada(c) ? 0 : c === "especie/Gand" ? 15 : 8 })); }
      }
      p.cleanup();
      alAvanzar(++n / libro.laminas.length, libro.nombre);
    }
    return libro.nombre;
  } finally { await tarea.destroy(); URL.revokeObjectURL(url); }
}

/* ================ Ventana del director ================ */

export async function importarLaminas(motivo = "") {
  let archivos = [];
  const r = await formulario({
    titulo: "Ilustraciones de los manuales", boton: "Importar", ancho: 460,
    contenido: `${motivo ? `<p><strong>${motivo}</strong></p>` : ""}<p>Elige tus PDF de SWD6 Redux y de Razas de la Galaxia. Sus ilustraciones se recortan en este ordenador y se guardan en tu carpeta de datos, para todos tus mundos.</p>
      <label class="campo"><span>Archivos PDF</span><input type="file" accept="application/pdf" multiple data-pdf></label>
      <p class="nota">Tarda alrededor de un minuto. No cierres Foundry mientras tanto.</p>`,
    alMontar: form => form.querySelector("[data-pdf]").addEventListener("change", ev => { archivos = [...ev.target.files]; })
  });
  if (!r) return;
  if (!archivos.length) return ui.notifications.warn("No has elegido ningún PDF.");
  await Archivos().createDirectory("data", CARPETA).catch(() => { /* ya existe */ });
  let hechasAhora = 0;
  const nuevas = new Set(ajuste("laminas")), aviso = ui.notifications.info("Preparando las ilustraciones", { progress: true });
  const subir = async f => { if (!(await Archivos().upload("data", CARPETA, f, {}, { notify: false }))?.path) throw new Error(`No se pudo guardar ${f.name}. Comprueba que tu usuario puede subir archivos.`); };
  try {
    for (const a of archivos) {
      const libro = await extraer(a, async (clave, fs) => { for (const f of fs) await subir(f); nuevas.add(id(clave)); hechasAhora++; }, (pct, l) => aviso.update({ pct, message: `Ilustraciones de ${l}` }));
      if (!libro) ui.notifications.warn(`${a.name} no coincide con ninguno de los dos manuales.`);
    }
  } catch (e) { console.error(e); ui.notifications.error(e.message); }
  aviso.remove?.();
  await game.settings.set(SYS, "laminas", [...nuevas]);
  const cambios = game.actors.map(a => ({ a, c: cambiosDe(a) })).filter(x => x.c);
  for (const { a, c } of cambios) await a.update(c);
  ui.notifications.info(`${hechasAhora} fichas con ilustración${cambios.length ? ` y ${cambios.length} actores actualizados` : ""}.`);
}

/** Al abrir un mundo nuevo se reaprovecha lo ya importado; si no hay nada, se ofrece una sola vez. */
export async function prepararLaminas() {
  if (game.user !== game.users.activeGM) return;
  const tiene = ajuste("laminas");
  // Quien importó antes de que hubiera escenas en las cabeceras: se le ofrece una vez
  if (tiene.length && (tiene.some(i => i.startsWith("escena-")) || ajuste("escenasOfrecidas"))) return;
  if (tiene.length) { await game.settings.set(SYS, "escenasOfrecidas", true); return importarLaminas("Las cabeceras de las hojas ahora llevan escenas de Star Wars sacadas de tu manual. Vuelve a elegir el PDF de SWD6 Redux para añadirlas."); }
  const b = await Archivos().browse("data", CARPETA).catch(() => null);
  const ya = (b?.files ?? []).map(f => /(escena-[^/]+(?=\.webp$)|[^/]+(?=-cara\.webp$))/.exec(f)?.[1]).filter(Boolean);
  if (ya.length) return game.settings.set(SYS, "laminas", ya);
  if (ajuste("laminasOfrecidas")) return;
  await game.settings.set(SYS, "laminasOfrecidas", true);
  return importarLaminas();
}
