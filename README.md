[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/B0B83H7BQ)

# SWD6 Redux para Foundry VTT

> **No oficial.** Sistema hecho por un aficionado, sin relación con la editorial. *SWD6 Redux* y sus textos pertenecen a sus autores y editoriales; para jugar necesitas los manuales originales. El sistema lo recuerda al iniciar un mundo.

[![Última versión](https://img.shields.io/github/v/release/elfonochasis/foundryvtt_swd6redux?label=versi%C3%B3n)](https://github.com/elfonochasis/foundryvtt_swd6redux/releases/latest)
![Foundry v13–v14](https://img.shields.io/badge/Foundry-v13%20%E2%80%93%20v14-orange)
[![Descargas](https://img.shields.io/github/downloads/elfonochasis/foundryvtt_swd6redux/total?label=descargas)](https://github.com/elfonochasis/foundryvtt_swd6redux/releases)

Sistema en español para **SWD6 Redux (REUP)** en Foundry VTT 13 y 14. Necesitas el manual para jugar: aquí están las reglas automatizadas y los datos de juego, con la página donde consultarlos.

![Hoja de personaje](docs/personaje.webp)

## Instalar

En Foundry, *Sistemas de juego → Instalar sistema*, pega esta dirección:

```
https://github.com/elfonochasis/foundryvtt_swd6redux/releases/latest/download/system.json
```

Cada commit en `main` publica una versión nueva y Foundry la ofrece como actualización.

## Hojas

| Hoja | Contenido |
| --- | --- |
| Personaje | Puesto de mando con atributos, salud, defensas y armas a la vista; equipo, Fuerza, historial y creación con recuento de dados |
| Personaje del director, droide y criatura | La misma hoja, reducida, en gris imperial |
| Vehículo y nave | Computadora de puntería con escudos por ángulo, velocidades, sensores, armas y tripulación |
| Objetos | Habilidad, arma, armadura, equipo, poder, especie y rasgo |

![Nave espacial](docs/nave.webp)

## Automatizaciones

- **Dado salvaje:** explota con 6. Con un 1, el director decide en la propia tarjeta: sumarlo, complicación o quitar el dado más alto.
- **Acciones múltiples, heridas, aturdimiento, armadura y poderes activos** restan dados sin que nadie lleve la cuenta.
- **Puntos de Personaje** desde la tarjeta, después de ver el resultado, con el límite de cada tirada. **Puntos de Fuerza** que doblan los códigos hasta el final del turno.
- **Ataques:** fija objetivos y el sistema mide el alcance, aplica escala, cobertura, visibilidad y localización, y compara con la defensa. Si el objetivo reacciona después, un botón vuelve a comparar.
- **Daño:** resistencia con armadura o escudos, herida resultante, inconsciencia, daños de la armadura, sistemas averiados e ionización.
- **Combate:** iniciativa por bandos cada turno, defensas que caducan y tiradas de los mortalmente heridos.
- **Curación, movimiento, embestidas, escudos, astrogración, poderes, Lado Oscuro y progreso** con sus dificultades y costes.

![Tarjetas del chat](docs/chat.webp)

## Ilustraciones de tus manuales

El sistema no incluye las ilustraciones, porque no son nuestras para repartirlas. Las saca de **tus PDF**: en *Ajustes → Configurar ajustes → SWD6 Redux → Importar desde tus PDF*, elige SWD6 Redux y Razas de la Galaxia. Se recortan en tu ordenador, sin el fondo del papel, y quedan en la carpeta `swd6redux-laminas` de tus datos, a salvo de las actualizaciones y disponibles en todos tus mundos.

También salen de ahí las escenas que se ven por el parabrisas de las hojas: el combate de cazas ante la Estrella de la Muerte para los personajes y las naves, los destructores estelares para los PNJ y la astrogración, o los AT-AT para los vehículos. Sin importarlas se ven estrellas. Si importaste antes de la versión 1.0.6, el sistema te ofrecerá hacerlo de nuevo una vez.

Ilustran especies, criaturas, droides, vehículos, naves, plantillas y algunos objetos: retrato, token, ficha y tarjeta del chat. Si ya habías elegido una imagen propia, se respeta.

## Atajos para jugadores

- Mayúsculas y clic tira sin abrir la ventana.
- Arrastra una habilidad, un atributo, un arma o un poder a la barra de macros.
- Buscador de habilidades y reacciones con su código a la vista.
- El compendio de macros trae tirada rápida, esquivar, limpiar el turno, pedir una tirada y repartir Puntos de Personaje.
- La ventana de tirada muestra el código final mientras cambias las opciones y puede enfrentar tu tirada a la última del chat.

## Compendios

26 plantillas, 107 especies (59 de Razas de la Galaxia), 110 habilidades, 56 ventajas, desventajas y técnicas, 77 poderes, 66 armas, 30 armaduras, 153 objetos, 29 personajes del director, 30 criaturas, 22 droides, 24 vehículos, 34 naves, tablas, planetas y reglas de referencia.

## Decisiones donde el manual calla o admite varias lecturas

- El Punto de Fuerza dobla el código propio, no los dados del equipo (control de disparo, maniobrabilidad, escala).
- Si llevas varias piezas de armadura, cuenta la mejor protección de cada tipo. No se suman.
- El número propuesto para cada dificultad es el central de su intervalo. El director puede cambiarlo en los ajustes o en cada tirada.
- Razas de la Galaxia no da el Movimiento de la mayoría de especies. En esas no se toca el del personaje.
- Los efectos de los poderes están resumidos. Consulta la página indicada para el texto completo.

## Los mandos

Las teclas siguen un código de colores en hojas, ventanas y chat: blanca o gris para tirar, roja para disparar o algo peligroso, ámbar para moverse, saltar o lo que está encendido, azul para la Fuerza y los escudos, y verde para curar.

## Traducir

Todo el texto del sistema está en `lang/es.json`. Para traducirlo, copia ese archivo como `lang/xx.json` (con el código del idioma), traduce los textos sin tocar las claves ni lo que va entre llaves, como `{nombre}`, y añádelo a `languages` en `system.json`. Los pasos y detalles están en la [wiki](https://github.com/elfonochasis/foundryvtt_swd6redux/wiki/Traducir). Las traducciones son bienvenidas como *pull request*.

## Soporte y otros sistemas

Dentro de Foundry, en **Configurar ajustes → SWD6 Redux → Soporte y otros sistemas** o con los botones de la sección **Soporte y comunidad** de la pestaña de ajustes, tienes:

- **Informar de un error:** abre una [incidencia en GitHub](https://github.com/elfonochasis/foundryvtt_swd6redux/issues) o un correo a [elfonochasis@gmail.com](mailto:elfonochasis@gmail.com) con el diagnóstico ya rellenado (versiones, módulos activos y últimos errores de la consola). También puedes copiarlo para pegarlo donde quieras.
- **Más sistemas y módulos:** el catálogo del [recopilatorio](https://github.com/elfonochasis/recopilatorio_foundryvtt), con lo que ya usas marcado, aviso cuando hay una versión nueva y el manifiesto de cada uno listo para copiar.
- **Apoyar el proyecto** en [Ko-fi](https://ko-fi.com/elfonochasis): todo esto se hace en ratos libres y es gratis.

## Desarrollo

```
cd tools && npm install
npm run comprobar   # sintaxis, plantillas, manifiesto y compendios
npm run prueba      # código real contra una imitación de Foundry 13 y 14
npm run packs       # compila src/packs en packs
```

Licencia MIT para el código. Fuentes, iconos y procedencia de los datos en [CREDITOS.md](CREDITOS.md).

Las capturas de `docs` se generan sin Foundry, con las plantillas reales y los datos de los compendios: `npm install --no-save handlebars jsdom playwright` y `node tools/capturas/capturar.mjs` (Chrome o Chromium; ruta en `CHROME` si no se encuentra). Qué se captura está en `tools/capturas/capturas.config.mjs`.

