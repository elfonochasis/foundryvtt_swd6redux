/**
 * Busca fallos que ya han ocurrido en otros sistemas y módulos de Foundry. Sin dependencias.
 * Uso: node tools/trampas.mjs [carpeta]     Los errores cortan la release; los avisos se revisan a mano.
 * Para silenciar un aviso revisado, pon «trampas: ok» en un comentario de esa línea.
 */
import fs from "node:fs";
import path from "node:path";

const raiz = path.resolve(process.argv[2] ?? ".");
const errores = [], avisos = [];
const NO = /^(node_modules|dist|docs|tests?|tools|wiki|build|\.git|packs|packs-src|_.*)$/;
const lee = f => fs.readFileSync(path.join(raiz, f), "utf8");
const hay = f => fs.existsSync(path.join(raiz, f));
function lista(dir = "") {
  return fs.readdirSync(path.join(raiz, dir), { withFileTypes: true }).flatMap(e => {
    const r = dir ? `${dir}/${e.name}` : e.name;
    return e.isDirectory() ? (NO.test(e.name) ? [] : lista(r)) : [r];
  });
}
const archivos = lista();
const codigo = archivos.filter(f => /\.(mjs|js|ts)$/.test(f) && !/\.min\./.test(f));
const vistas = archivos.filter(f => /\.(hbs|html)$/.test(f));
const estilos = archivos.filter(f => /\.css$/.test(f));
const linea = (t, i) => t.slice(0, i).split("\n").length;
const visto = (t, i) => t.slice(t.lastIndexOf("\n", i) + 1, (t.indexOf("\n", i) + 1 || t.length + 1) - 1).includes("trampas: ok");
const busca = (fs_, re, fn) => { for (const f of fs_) { const t = lee(f); for (const m of t.matchAll(re)) if (!visto(t, m.index)) fn(f, linea(t, m.index), m, t); } };

/* ---- Manifiesto ---- */
const nombre = ["system.json", "module.json"].find(hay);
if (!nombre) { console.error("No hay system.json ni module.json en", raiz); process.exit(2); }
const m = JSON.parse(lee(nombre));
const rutas = [...(m.esmodules ?? []), ...(m.scripts ?? []), ...(m.styles ?? []).map(s => s.src ?? s), ...(m.languages ?? []).map(l => l.path)];
for (const r of rutas) if (!hay(r)) avisos.push(`${nombre}: «${r}» no existe en el repositorio (vale solo si se genera al publicar)`);
if (!(m.languages ?? []).some(l => l.lang === "es")) errores.push(`${nombre}: no declara el español`);
for (const [k, r] of [["background", m.background], ...(m.media ?? []).map(x => ["media", x.url ?? x.thumbnail])])
  if (r && !/^(systems|modules|worlds)\/|^https?:|^\//.test(r) && hay(r)) avisos.push(`${nombre}: ${k} «${r}» es relativa; Foundry la busca desde la raíz y sale rota. Escribe systems/${m.id}/${r}`);
const zip = m.download?.split("/").pop();
if (zip && zip !== `${m.id}.zip` && !/^(system|module)\.zip$/.test(zip)) avisos.push(`${nombre}: download apunta a «${zip}» y el id es «${m.id}»: ¿copiado de otro proyecto?`);
for (const f of ["tools/version.mjs", "tools/montar.mjs", ".github/workflows/release.yml"].filter(hay))
  for (const z of lee(f).matchAll(/\/([a-z][a-z0-9-]+)\.zip/g)) if (![m.id, "system", "module"].includes(z[1])) errores.push(`${f}: publica «${z[1]}.zip» y el id es «${m.id}»`);

/* ---- Idiomas ---- */
const claves = {};
for (const l of m.languages ?? []) {
  if (!hay(l.path)) continue;
  let d; try { d = JSON.parse(lee(l.path)); } catch (e) { errores.push(`${l.path}: JSON no válido (${e.message})`); continue; }
  const planas = claves[l.lang] ??= new Map(), arbol = {};
  const baja = (o, p) => { for (const [k, v] of Object.entries(o)) typeof v === "object" && v ? baja(v, p + k + ".") : planas.set(p + k, v); };
  baja(d, "");
  for (const k of planas.keys()) {
    const s = k.split("."); let t = arbol;
    for (let i = 0; i < s.length; i++) {
      const fin = i === s.length - 1;
      if (typeof t[s[i]] === "string" || (fin && t[s[i]])) { errores.push(`${l.path}: «${s.slice(0, i + 1).join(".")}» es texto y prefijo a la vez; Foundry descarta el idioma entero`); break; }
      t = fin ? (t[s[i]] = "x", t) : (t[s[i]] ??= {});
    }
  }
}
if (claves.es) {
  for (const [l, c] of Object.entries(claves)) {
    const f = [...claves.es.keys()].filter(k => !c.has(k)), s = [...c.keys()].filter(k => !claves.es.has(k));
    if (f.length) avisos.push(`idioma ${l}: faltan ${f.length} claves (${f.slice(0, 3).join(", ")}…)`);
    if (s.length) avisos.push(`idioma es: faltan ${s.length} claves que sí están en ${l} (${s.slice(0, 3).join(", ")}…)`);
  }
  const raices = new Set([...claves.es.keys()].map(k => k.split(".")[0]));
  const usa = (f, n, x) => { const k = x[1]; if (raices.has(k.split(".")[0]) && k.includes(".") && !k.endsWith(".") && !claves.es.has(k) && ![...claves.es.keys()].some(c => c.startsWith(k + "."))) errores.push(`${f}:${n}: usa «${k}», que no está en español`); };
  busca(codigo, /\b(?:localize|format)\(\s*["']([\w.-]+)["']\s*[,)]/g, usa);
  busca(vistas, /\{\{\{?\s*localize\s+["']([\w.-]+)["']/g, usa);
}

/* ---- Texto fijo: todo lo visible pasa por lang/es.json ---- */
if (!(m.languages ?? []).some(l => l.lang === "en")) avisos.push(`${nombre}: sin idioma «en». Foundry recurre al inglés cuando falta el idioma del usuario y enseñaría las claves: declara «en» apuntando a lang/es.json mientras no haya traducción`);
const letra = /[A-Za-zÁÉÍÓÚÜáéíóúüÑñ¿¡]{2,}/;
for (const f of vistas) {
  const t = lee(f).replace(/\{\{!--[\s\S]*?--\}\}|\{\{![\s\S]*?\}\}|<!--[\s\S]*?-->/g, c => c.replace(/[^\n]/g, " ")).replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, c => c.replace(/[^\n]/g, " ")).replace(/\{\{[\s\S]*?\}\}/g, c => c.replace(/[^\n]/g, "\u0000"));
  const fijos = [];
  for (const x of t.matchAll(/>([^<>]+)</g)) if (letra.test(x[1].replace(/&\w+;/g, "")) && !visto(lee(f), x.index)) fijos.push([linea(t, x.index), x[1].replace(/\u0000+/g, "…").trim()]);
  for (const x of t.matchAll(/\s(?:title|placeholder|aria-label|data-tooltip|alt|label)="([^"]*)"/g)) if (letra.test(x[1].replace(/\u0000/g, "")) && !visto(lee(f), x.index)) fijos.push([linea(t, x.index), x[1].replace(/\u0000+/g, "…")]);
  if (fijos.length) { fijos.sort((a, b) => a[0] - b[0]); avisos.push(`${f}: ${fijos.length} textos fijos sin {{localize}}, el primero en la línea ${fijos[0][0]}: «${fijos[0][1].slice(0, 50)}»`); }
}
for (const f of codigo) {
  const t = lee(f), fijos = [];
  const re = /(?:notifications\.(?:info|warn|error)\(\s*|\b(?:label|title|hint|name|content|placeholder|flavor|tooltip)\s*:\s*)(["'`])((?:(?!\1)[^\\\n]|\\.)*)\1/g;
  const datos = /registraDatos\(/.test(t);   // sus constantes se traducen en i18nInit
  for (const x of t.matchAll(re)) { if (datos && !/notifications/.test(x[0])) continue; const c = x[2].replace(/\$\{[^}]*\}/g, ""); if (/[áéíóúñ¿¡]/i.test(c) || (/\s/.test(c.trim()) && /\b(el|la|los|las|de|del|un|una|no|se|con|para|por|en|que|y|al|tu|su|sin)\b/i.test(c))) if (!visto(t, x.index)) fijos.push([linea(t, x.index), x[2]]); }
  if (fijos.length) avisos.push(`${f}: ${fijos.length} textos visibles fijos en el código, el primero en la línea ${fijos[0][0]}: «${fijos[0][1].slice(0, 50)}». Pásalos por game.i18n (t() de module/i18n.mjs)`);
}

/* ---- Trampas de Foundry ---- */
const v14 = Number(String(m.compatibility?.verified ?? 0).split(".")[0]) >= 14;
busca([...codigo, ...vistas], /<[^<>]*\bdata-action=["']tab["'][^<>]*>/g, (f, n, x) => { if (!/data-group/.test(x[0])) errores.push(`${f}:${n}: data-action="tab" sin data-group; Foundry reserva esa acción`); });
for (const f of vistas) { const t = lee(f); if (/data-action=["']tab["']/.test(t) && /data-group/.test(t) && !/class=["'][^"']*\btabs\b/.test(t)) avisos.push(`${f}: pestañas sin un contenedor con la clase «tabs»; Foundry 14.371 la exige para cambiar de pestaña`); }
busca([...codigo, ...vistas], /<[^<>]*\bdata-action=["']close["'][^<>]*>/g, (f, n) => avisos.push(`${f}:${n}: data-action="close" cierra la ventana de Foundry; si cierra otra cosa, cámbiale el nombre`));
const viejo = new Map();
busca(codigo, /\.render\(\s*true\s*[,)]/g, (f, n) => viejo.set(f, [...(viejo.get(f) ?? []), n]));
if (viejo.size) avisos.push(`render(true) es la firma antigua; en ApplicationV2 usa render({ force: true }): ${[...viejo].map(([f, l]) => `${f}:${l.join(",")}`).join("  ")}`);
const todo = codigo.map(lee).join("\n");
if (v14 && /["']rollMode["']|applyRollMode|Dice\.rollModes/.test(todo) && !/applyMode|messageMode/.test(todo)) avisos.push("solo usa rollMode; en Foundry 14 los sustituyen core.messageMode y ChatMessage.applyMode (referencia: compat.mjs)");
const PISADOS = new Set(["form", "element", "window", "state", "position", "options", "rendered", "minimized", "hasFrame", "parts"]);
busca(codigo, /class\s+\w+\s+extends\s+([^{]*(?:App|Sheet|Panel|Dialog|Ventana|Hoja|Ficha)[^{]*)\{/g, (f, n, x, t) => {
  const i = x.index + x[0].length, sig = t.slice(i).search(/\n\}/), cuerpo = t.slice(i, sig < 0 ? undefined : i + sig);
  for (const y of cuerpo.matchAll(/^(?: {2}|\t)(?:async |get |set )?(\w+)(?:\([^)]*\)\s*\{| = )/gm)) if (PISADOS.has(y[1]) && !visto(t, i + y.index + 1)) errores.push(`${f}:${linea(t, i + y.index + 1)}: «${y[1]}» pisa un miembro de ApplicationV2 y la ventana puede no abrirse en Foundry 14`);
});

/* Formularios y datos: fallos que hacen perder lo que se escribe */
// El mismo name dos veces: el formulario junta los valores en una lista, la validación la rechaza y se pierde todo el envío.
const porCarpeta = new Map();
for (const f of vistas) {
  const t = lee(f), dir = path.dirname(f);
  for (const x of t.matchAll(/\bname=["']((?:system|flags)\.[\w.]+)["']/g)) {
    if (visto(t, x.index)) continue;
    const mapa = porCarpeta.get(dir) ?? new Map(); porCarpeta.set(dir, mapa);
    mapa.set(x[1], [...(mapa.get(x[1]) ?? []), `${f}:${linea(t, x.index)}`]);
  }
}
const repes = [...porCarpeta.values()].flatMap(mp => [...mp].filter(([, l]) => l.length > 1));
const reduce = /_processFormData[\s\S]{0,400}?(Array\.isArray|unificar|repetid)/.test(todo);
if (repes.length && !reduce) avisos.push(`el mismo campo aparece dos veces en las plantillas de una ventana (${repes.slice(0, 3).map(([k, l]) => `${k} en ${l.join(" y ")}`).join("; ")}). Si están en la misma hoja, el envío llega como lista, no valida y no se guarda nada: deja uno o redúcelo en _processFormData`);
// getRollData sobre el propio system
busca(codigo, /getRollData\(\)\s*\{([\s\S]{0,300}?)\n\s{0,4}\}/g, (f, n, x) => {
  if (/super\.getRollData\(\)/.test(x[1]) && /mergeObject\(|Object\.assign\(|\.\w+\s*=/.test(x[1]) && !/deepClone\(\s*\{\s*\.\.\./.test(x[1])) avisos.push(`${f}:${n}: getRollData mezcla sobre super.getRollData(), que es el propio system; deepClone no copia un DataModel y los datos para fórmulas acaban escritos en el actor. Usa deepClone({ ...super.getRollData() })`);
});
// Roll.safeEval con Math.
for (const f of codigo) { const t = lee(f); if (/safeEval\(/.test(t) && /Math\.(floor|ceil|round|max|min|abs)|`Math\.\$\{/.test(t) && !/for\s*\(\s*const\s+\w+\s+of\s+\[[^\]]+\]\s*\)[\s\S]{0,160}safeEval/.test(t) && !visto(t, t.search(/Math\./))) avisos.push(`${f}: pasa «Math.floor» y compañía a Roll.safeEval; la 14 los rechaza (trae floor, max… propios). Evalúa sin prefijo y, si falla, con Math. para la 13`); }

busca(codigo, /template:\s*[`"']([^`"']+\.(?:hbs|html))[`"'][^{}]*?scrollable:\s*\[([^\]]*)\]/g, (f, n, x) => {
  const plantilla = vistas.find(v => v.endsWith("templates/" + x[1].split("templates/").pop())); if (!plantilla) return;
  const raizHbs = lee(plantilla).replace(/\{\{!--[\s\S]*?--\}\}|\{\{![^}]*\}\}|<!--[\s\S]*?-->/g, "").match(/<[\w-]+([^>]*)>/)?.[1].match(/class="([^"]*)"/)?.[1].split(/[\s{}]+/) ?? [];
  for (const [, sel] of x[2].matchAll(/["']\.([\w-]+)["']/g)) if (raizHbs.includes(sel)) avisos.push(`${f}:${n}: scrollable ".${sel}" es la raíz de ${plantilla}; Foundry solo busca dentro y la hoja salta arriba en cada cambio. Usa scrollable: [""]`);
});

/* ---- Archivos que se piden y no están ---- */
const propio = new RegExp(`(?:systems|modules)/${m.id}/([\\w./-]+\\.(?:webp|png|jpe?g|svg|hbs|html|woff2|ogg|mp3|webm))(?=["'\`)\\s])`, "g");
busca([...codigo, ...vistas, ...estilos], propio, (f, n, x) => { if (!hay(x[1])) errores.push(`${f}:${n}: falta el archivo ${x[1]}`); });
busca(estilos, /url\(\s*["']?(?!data:|https?:|#|%23|\/)([^"')]+?)(?:[?#][^"')]*)?["']?\s*\)/g, (f, n, x) => { if (!fs.existsSync(path.resolve(raiz, path.dirname(f), x[1])) && !/^(systems|modules|icons|ui)\//.test(x[1])) errores.push(`${f}:${n}: falta el archivo ${x[1]}`); });

/* ---- Estilos ---- */
const chica = new Map();
busca(estilos, /font(?:-size)?:[^;{}]*?\b(\d+(?:\.\d+)?)px/g, (f, n, x) => { if (+x[1] > 0 && +x[1] < 11) chica.set(f, [...(chica.get(f) ?? []), `${n} (${x[1]}px)`]); });
for (const [f, l] of chica) avisos.push(`${f}: texto por debajo de 11 px en ${l.length} reglas: líneas ${l.slice(0, 6).join(", ")}`);
busca(estilos, /font(?:-family)?:[^;{}]*Font Awesome 6[^;{}]*/g, (f, n, x) => { if (!/Font Awesome 7|var\(/.test(x[0])) avisos.push(`${f}:${n}: Font Awesome 6 fijo; Foundry 14 trae la 7 y el icono sale como un cuadrado`); });

const ids = [m.id, ...codigo.flatMap(f => [...lee(f).matchAll(/classes:\s*\[\s*["'`]([\w-]+)/g)].map(x => x[1]))];
busca(estilos, /([^{}]+)\{[^{}]*\bfont(?:-family)?:[^{}]*\}/g, (f, n, x, t) => {
  if (/header-control[^{}]*\{[^}]*font(?:-family)?:/.test(t)) return;
  // «.mi-sistema button» o «.mi-sistema.hoja :is(button, input)», sin nada en medio que lo limite al contenido.
  const sel = x[1].replace(/\/\*[\s\S]*?\*\//g, "").trim(), c = sel.match(/(?:^|,)\s*((?:\.[\w-]+)+)\s+(?::(?:is|where)\([^)]*\bbutton\b(?!\.)[^)]*\)|button)\s*(?=,|$)/)?.[1];
  if (c && c.slice(1).split(".").some(k => ids.includes(k))) avisos.push(`${f}:${n + (x[0].length - x[0].trimStart().length && x[0].slice(0, x[0].length - x[0].trimStart().length).split("\n").length - 1)}: «${sel.slice(0, 60)}» cambia la fuente también en la barra de la ventana y sus iconos pueden salir en blanco; limítalo a .window-content`);
});
if (vistas.some(f => /<prose-mirror[^>]*\btoggled\b/.test(lee(f))) && !estilos.some(f => /prose-mirror\.inactive|prose-mirror:not\(\.active\)/.test(lee(f)))) avisos.push("hay <prose-mirror toggled> sin estilo para prose-mirror.inactive: un texto largo sale en un recuadro con su propio scroll");
busca(vistas.filter(f => !/chat|tarjeta|card/i.test(f)), /<details(?![^>]*(?:data-sync|data-\w+=))[^>]*>/g, (f, n) => avisos.push(`${f}:${n}: <details> sin data-sync: se cierra solo cada vez que la ventana se vuelve a pintar`));
if (/\bwhisper:/.test(todo) && /ChatMessage\.applyMode\(/.test(todo) && !/whisper\??\.length/.test(todo)) avisos.push("applyMode pisa el whisper del mensaje: con el chat en público, los susurros salen a la vista de todos. No lo apliques si el mensaje ya trae destinatarios");

/* ---- Repositorio ---- */
if (hay(".gitignore") && /^packs\/?\s*$/m.test(lee(".gitignore"))) avisos.push(".gitignore: «packs/» sin barra delante ignora también src/packs; escribe «/packs/»");

for (const a of avisos) console.warn("aviso  ", a);
for (const e of errores) console.error("ERROR  ", e);
console.log(`${m.id} ${m.version}: ${errores.length} errores, ${avisos.length} avisos`);
process.exit(errores.length ? 1 : 0);
