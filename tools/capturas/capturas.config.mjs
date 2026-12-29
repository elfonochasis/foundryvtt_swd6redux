// Qué capturas hace tools/capturas/capturar.mjs para el README.
export default {
  carpeta: "docs",
  formato: "webp",
  async capturas({ crear, pintar, leerCarpeta }) {
    const buscar = (pack, nombre) => leerCarpeta(`src/packs/${pack}`).find(d => d.name === nombre) ?? (() => { throw new Error(`${pack}: no encuentro ${nombre}`); })();
    return [
      { nombre: "personaje", html: await pintar(await crear("Actor", buscar("plantillas", "Contrabandista"))) },
      { nombre: "nave", html: await pintar(await crear("Actor", buscar("naves", "Ala-X"))) }
    ];
  }
};
