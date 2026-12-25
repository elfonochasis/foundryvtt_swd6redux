/**
 * Compila src/packs/<pack>/*.json → packs/<pack> (LevelDB) y al revés con --unpack.
 *   npm run packs            compila todos
 *   npm run packs -- yak     solo los que empiezan por «yak»
 *   npm run unpack           extrae los LevelDB a JSON
 * Cierra Foundry antes de compilar: LevelDB no admite dos procesos a la vez.
 */
import { compilePack, extractPack } from "@foundryvtt/foundryvtt-cli";
import { readdir, rm, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(RAIZ, "src", "packs");
const DEST = path.join(RAIZ, "packs");
const args = process.argv.slice(2);
const extraer = args.includes("--unpack");
const filtro = args.find(a => !a.startsWith("--"));

const nombres = (await readdir(extraer ? DEST : SRC, { withFileTypes: true }))
  .filter(d => d.isDirectory() && (!filtro || d.name.startsWith(filtro))).map(d => d.name);

for (const n of nombres) {
  if (extraer) {
    const out = path.join(SRC, n);
    if (existsSync(out)) await rm(out, { recursive: true });
    await mkdir(out, { recursive: true });
    await extractPack(path.join(DEST, n), out, { clean: true, folders: false });
  } else {
    const out = path.join(DEST, n);
    if (existsSync(out)) await rm(out, { recursive: true });
    await compilePack(path.join(SRC, n), out, { recursive: true });
  }
  console.log(`${extraer ? "extraído" : "compilado"}: ${n}`);
}
console.log(`${nombres.length} compendios.`);
