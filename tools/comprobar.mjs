/** Antes de publicar: sintaxis, plantillas, manifiesto y compendios con imágenes y claves correctas. */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import Handlebars from "handlebars";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const errores = [], err = m => errores.push(m), en = (...p) => path.join(RAIZ, ...p);
const recorrer = (dir, ext) => fs.readdirSync(dir, { recursive: true }).filter(f => f.endsWith(ext)).map(f => path.join(dir, f));

for (const f of recorrer(en("module"), ".mjs")) try { execFileSync(process.execPath, ["--check", f], { stdio: "pipe" }); } catch (e) { err(`${f}: ${e.stderr}`); }
for (const f of recorrer(en("templates"), ".hbs")) try { Handlebars.precompile(fs.readFileSync(f, "utf8")); } catch (e) { err(`${f}: ${e.message}`); }

const sys = JSON.parse(fs.readFileSync(en("system.json"), "utf8"));
for (const s of [...sys.styles, ...sys.esmodules, ...sys.languages.map(l => l.path)]) if (!fs.existsSync(en(s))) err(`system.json cita ${s}, que no existe`);
for (const [, u] of fs.readFileSync(en("styles/swd6.css"), "utf8").matchAll(/url\("([^"]+)"\)/g)) if (!fs.existsSync(en("styles", u))) err(`El CSS cita ${u}, que no existe`);

for (const f of recorrer(en("module"), ".mjs")) for (const [, u] of fs.readFileSync(f, "utf8").matchAll(/\$\{RUTA\}\/(icons\/[\w/-]+\.svg)/g)) if (!fs.existsSync(en(u))) err(`${f} cita ${u}, que no existe`);

const ids = new Set();
let docs = 0;
const imagen = (img, donde) => { if (img?.startsWith(`systems/${sys.id}/`) && !fs.existsSync(en(img.slice(`systems/${sys.id}/`.length)))) err(`${donde}: falta ${img}`); };
for (const p of sys.packs) for (const f of fs.readdirSync(en("src/packs", p.name))) {
  const d = JSON.parse(fs.readFileSync(en("src/packs", p.name, f), "utf8")), donde = `${p.name}/${f}`;
  docs++;
  if (!/^[A-Za-z0-9]{16}$/.test(d._id) || !d._key?.endsWith(d._id)) err(`${donde}: _id o _key incorrectos`);
  for (const x of [d, ...(d.items ?? []), ...(d.pages ?? []), ...(d.results ?? [])]) { if (!x._key || ids.has(x._key)) err(`${donde}: clave ausente o repetida ${x._key}`); ids.add(x._key); imagen(x.img, donde); }
  imagen(d.prototypeToken?.texture?.src, donde);
}
if (errores.length) { console.error(errores.join("\n")); process.exit(1); }
console.log(`${sys.packs.length} compendios y ${docs} documentos en orden.`);
