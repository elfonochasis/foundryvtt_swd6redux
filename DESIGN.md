# Diseño de SWD6 Redux

- **Objeto y frase guía:** la hoja es la cabina de una nave. Estás a los mandos: la escena se ve por el parabrisas, tu retrato en el visor central y los datos en los paneles.
- **Referencias:** la hoja oficial del manual (orden de los datos), las cabinas y botoneras de la trilogía original y los simuladores de cazas de los noventa. Se toma la estructura, no el arte ni las marcas.
- **Bandos (cambia la silueta, no solo el color):**
  - Personajes: cabina rebelde de tres cristales, chapa gris gastada, títulos amarillos.
  - PNJ y criaturas: puente imperial de siete ventanas, chapa casi negra, títulos blancos.
  - Naves y vehículos: ordenador de puntería, línea naranja, escudos en los cuatro ángulos del visor.
- **Paleta:** casco `#4b5358`, panel `#0c0f10`, texto `#f0efe6`, texto tenue `#c3c9c6`, título `#ffe81f`, LED `#ff4a2e`, valor mejorado `#ffb52e`.
- **Teclas:** blanca, tirar. Roja, disparar o peligro. Ámbar, moverse o algo encendido. Azul, Fuerza y escudos. Verde, curar. Gris, gestión.
- **Fuentes:** Sofia Sans Extra Condensed para rótulos, Libre Franklin para datos, segmentos propios para cifras que se tiran.
- **Forma de cada dato:** retrato, círculo con mira. Atributo, panel negro con cifra LED. Salud, pilotos. Contador, LED entre dos teclas. Arma, línea de la consola atornillada con tecla roja.
- **Luz:** desde arriba.
- **Arte (`styles/arte/`):** `dosel-*.webp` son los parabrisas, 2200 × 472, con los cristales transparentes. La escena va detrás por CSS y sale del manual del usuario; si no la ha importado, hay estrellas. `marco.webp` se corta a 30 px. `casco-imperial.webp` se repite cada 512 px.
- **Iconos:** solo game-icons.net.
- **Prohibido:** imágenes generadas por IA, arte del manual dentro del repositorio, emojis, resplandores fuera de lo encendido.
- **Descartado:** pantalla de personaje a cuerpo entero (se cae sin ilustración recortada) y hoja de papel del manual (recuerda al juego de mesa, no a las películas).
