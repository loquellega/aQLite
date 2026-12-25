# aQLite · edición Resonancias

![aQLite en el teléfono](docs/capturas/01-principal.png)

**Español** · [English](#english)

**Tu teléfono es la cabina.** aQLite es un micro media server y show control para teléfonos y navegador, basado en web, para hacer prototipos y aprender a construir la narrativa de un evento escénico. Es una versión ligera de [aurigaQ](https://github.com/loquellega/aurigaq), hecha para regalar a la comunidad de Espacio Resonancias, y el resultado de más de una década y media de investigación en multimedia escénica.

Es una herramienta didáctica: decidir cuándo entra cada imagen, cada sonido y cada señal en vivo, y qué los encadena, es también una forma de reflexionar sobre cómo se cuenta una historia en escena.

**Usar en línea:** https://loquellega.github.io/aQLite/

Versión **v0.9**.

## Descargar e instalar

- **Usarla en línea:** abre https://loquellega.github.io/aQLite/ en el teléfono.
- **Instalarla en el teléfono:** en Android o Chrome, *ajustes → instalar aQLite*. En iPhone o iPad, ábrela en Safari, toca **Compartir** y elige **Agregar a pantalla de inicio**. Ya instalada abre sin barras del navegador y sin internet.
- **Descargar el código:** [aQLite (zip)](https://github.com/loquellega/aQLite/archive/refs/heads/main.zip).
- **Subirla a tu propio hosting:** con Python 3 y Pillow, corre `python3 herramientas/empaquetar.py https://tu-dominio.com/aqlite/`. Se crea `aqlite-vX.zip` con la carpeta lista para subir por FTP; la tarjeta para compartir ya lleva tu dirección. El hosting debe tener HTTPS. Incluye un `.htaccess` para Apache.
- **Íconos y tarjeta para redes:** `python3 herramientas/generar-imagenes.py` los vuelve a dibujar (carpeta `iconos/` y `tarjeta-redes.png`).

![Tarjeta para compartir](tarjeta-redes.png)

## Qué hace

- **Cues** de video, imagen, audio, señal y fundido, con un botón GO grande.
- **Señal en vivo:** la cámara del teléfono (frontal o trasera) o una cámara USB o capturadora en la computadora, como un cue más: entra con fundido, va a una superficie mapeada, puede ir en espejo y se saca con un cue de fundido. Las cámaras IP de vigilancia (RTSP) no se pueden abrir desde el navegador.
- **Proyecto con medios (`.aqlite`):** guarda el show con todos sus videos, imágenes y audios en un solo archivo para llevarlo a otro aparato o a la función; al abrirlo aparece todo. Sin tope de tamaño y casi instantáneo. Ctrl/Cmd+S guarda y Ctrl/Cmd+O abre. Ver [docs/formato-aqlite.md](docs/formato-aqlite.md).
- **Fundidos** de entrada y de salida para imagen y sonido; un video nuevo funde sobre el anterior en su superficie.
- **Cues de fundido:** *fundir audio* (incluye el sonido de los videos), *fundir video* y *fundir todo*, cada uno con su duración en segundos; también pueden fundir una superficie o un cue específico.
- **Fundido a nivel:** cualquier fundido puede ir a un porcentaje en lugar de a cero (por ejemplo, bajar la música a 30 % mientras alguien habla y luego regresarla con otro fundido a 100 %).
- **Patrón de prueba** con el nombre que quieras (sala, proyector), en la salida completa para enfocar y encuadrar, o en cada superficie para revisar el mapeo. Con el patrón encendido, el siguiente GO solo lo quita.
- **Secuencias:** cada cue puede disparar el siguiente junto con él o al terminar, con espera en segundos.
- **Mapeo de cuatro esquinas** para hasta cuatro superficies, arrastrando en la vista o afinando con flechas por píxel.
- **Modo función** en el teléfono: la vista ocupa toda la pantalla. Un toque es GO, dos dedos funden todo, mantener presionado regresa a la lista.
- **Español e inglés:** abre en español; si el navegador está en otro idioma, abre en inglés. El botón **EN / ES** de arriba cambia el idioma y se recuerda. Los textos viven en `i18n.js`: para agregar otro idioma basta con copiar el bloque `en` y traducirlo.
- **Interfaz clara u oscura** con un botón arriba. La oscura es de bajo contraste para trabajar en la sala y atenúa la vista previa; si nunca la eliges, sigue la preferencia del teléfono.
- **Ventana de salida** en la computadora, para arrastrarla al proyector.
- **Sin internet y sin servidor:** los archivos se guardan en el navegador (IndexedDB) y nunca se suben. Se instala como app en la pantalla de inicio.
- **Ejemplo incluido:** carta de mapeo, imágenes, un pulso sonoro y un video («Media») generados en la misma app para probar de inmediato.
- *Exportar solo la lista* da un `.aqlite.json` sin medios; al importarlo en otro aparato, los cues buscan sus archivos por nombre.

## Para qué sirve

aQLite es primero un juguete para aprender: armar una lista de cues, disparar con GO, probar fundidos, encadenar secuencias y mapear superficies sobre un proyector, todo desde el teléfono.

- **Aprender y enseñar** la lógica de una función multimedia en talleres y clases.
- **Bocetar y ensayar:** probar una idea de proyección en el espacio real antes de montarla con el equipo definitivo.
- **Funciones pequeñas:** lecturas dramatizadas, piezas cortas de danza o teatro, presentaciones, instalaciones breves y muestras de proceso.

**No está pensada para** producciones grandes, varios proyectores con imágenes distintas, sincronía con las consolas de luces o sonido de la sala, ni funciones largas que no admiten fallas. Para eso hace falta un servidor de medios profesional.

### En una función pequeña

- Un **aparato dedicado** solo a la función, con la app instalada en la pantalla de inicio.
- **Conectado a la corriente** y por **cable HDMI**; el cable es más estable que AirPlay.
- **No molestar** activado y sin notificaciones; con cable puedes usar el modo avión para que ninguna llamada interrumpa.
- **Brillo fijo** y el teléfono en horizontal antes de entrar en función.
- **Archivos ligeros:** video H.264 (.mp4) a 720p, cargados desde antes; nada se descarga durante la función.
- **Patrón de prueba** para alinear el proyector antes de abrir sala.
- **Ensayo completo** con el mismo aparato, los mismos archivos y el mismo proyector.
- **Respaldo:** exporta el show y guarda tus archivos en otro aparato, listo para tomar el relevo.

### Aviso

aQLite es una herramienta experimental en proceso de creación. Se ofrece gratis y tal como está, sin garantía de ningún tipo. Úsala bajo tu propio riesgo: ni el autor ni Espacio Resonancias se hacen responsables de fallas, pérdidas de archivos o contratiempos durante un ensayo o una función. Ensaya siempre antes y ten un plan B.

## Cómo se usa

**En el teléfono.** Abre la app, agrega tus archivos en *medios* (o carga el ejemplo) y arma la lista en *cues*. Conecta el teléfono al proyector con su adaptador HDMI, o duplica la pantalla por AirPlay. Gíralo en horizontal y pulsa *función*. Conviene instalarla en la pantalla de inicio para que no aparezcan las barras del navegador.

**En la computadora.** Pulsa *salida ↗*, haz clic en la ventana nueva para activar el audio y el video, arrástrala al proyector y pulsa F para pantalla completa. La barra espaciadora es GO y Esc detiene todo (dos veces seguidas corta sin fundido).

**Teclas:** espacio GO · Esc detener todo · ↑ ↓ elegir el siguiente · P pausa.

**Archivos recomendados:** video H.264 en `.mp4` a 1280 × 720, imágenes PNG o JPG, audio MP3, M4A o WAV.

## Cómo está hecho

Lo más importante es que no se trabe. Por eso no hay bucle de dibujo: los videos e imágenes son elementos del navegador, deformados con una sola transformación CSS (`matrix3d`) por superficie, y el compositor del sistema hace el trabajo. Los fundidos son transiciones CSS y rampas de WebAudio. Cada superficie tiene una sola capa visible, el siguiente cue se precarga, y los elementos de video y audio se reciclan en un grupo pequeño que se desbloquea con el primer toque para que los cues automáticos suenen también en iPhone.

Además, para que una función pequeña corra sin contratiempos:

- **Precarga en cadena:** se prepara el siguiente cue y, si ese dispara otro solo, también el que sigue. Las imágenes se decodifican antes del GO.
- **Fotos reducidas al importar:** una foto de 12 MP ocuparía unos 48 MB de memoria al mostrarse; se guarda a lo que necesita la salida (1920 px aprox.). Los videos de más de 1080p se marcan en *medios*.
- **Protección contra doble GO:** dos toques en menos de 0.3 s cuentan como uno.
- **Si la página se recarga** a media función, regresa al mismo cue; si hay algo sonando, el navegador pregunta antes de cerrar.
- **iPhone en silencio:** en iOS 17 o posterior, el sonido sale aunque el interruptor de silencio esté activado.
- **Abre sin esperar al wifi:** la app sale de la copia guardada y se actualiza en segundo plano.
- **Sin acumulación:** en una prueba de 12 vueltas seguidas a la lista, nunca hubo más de un video, un audio y una imagen en memoria, y la memoria de la app se mantuvo en 2 a 5 MB.

Recomendaciones para la función: video H.264 a 720p o 1080p, no más de dos videos a la vez por superficie (durante un fundido), pantalla del teléfono con brillo fijo y la app instalada en la pantalla de inicio.

| Archivo | Qué es |
|---|---|
| `index.html`, `app.js`, `estilo.css` | interfaz: lista, medios, mapeo y ajustes |
| `i18n.js` | textos de la interfaz en español e inglés |
| `docs/formato-aqlite.md` | formato del proyecto con medios y notas para la versión de escritorio |
| `motor.js` | motor de salida, el mismo en el teléfono y en la ventana de salida |
| `salida.html` | ventana de salida para el proyector |
| `sw.js`, `manifest.webmanifest`, `iconos/` | app instalable y sin conexión |
| `tarjeta-redes.png` | imagen para compartir en redes (1200 × 630) |
| `herramientas/` | generar íconos y tarjeta; empaquetar para tu hosting |
| `.htaccess` | ajustes para hostings Apache |

Para correrla en local: `python3 -m http.server` dentro de la carpeta y abre `http://localhost:8000`.

### Límites conocidos

- En iPhone, la web no puede usar el proyector como una segunda pantalla independiente: se duplica la pantalla del teléfono, por eso existe el modo función.
- En iPhone el volumen depende de WebAudio; si el teléfono está en modo silencio puede no sonar.
- Los archivos muy pesados ocupan espacio del navegador; en *ajustes* puedes borrar los que no usa ningún cue.

## Capturas / Screenshots

| | | |
|---|---|---|
| ![](docs/capturas/01-principal.png) | ![](docs/capturas/02-editor.png) | ![](docs/capturas/03-mapeo.png) |
| Lista de cues y vista / Cue list and preview | Editor de cue / Cue editor | Mapeo de cuatro esquinas / Four-corner mapping |
| ![](docs/capturas/04-medios.png) | ![](docs/capturas/05-ajustes.png) | ![](docs/capturas/06-funcion.png) |
| Medios / Media | Ajustes / Settings | Modo función en horizontal / Show mode, landscape |
| ![](docs/capturas/07-escritorio-sala.png) | ![](docs/capturas/08-salida-mapeada.png) | ![](docs/capturas/09-patron.png) |
| ![](docs/capturas/10-fundido-nivel.png) | ![](docs/capturas/11-oscuro.png) | ![](docs/capturas/12-oscuro-editor.png) |
| Fundido a nivel / Fade to a level | Interfaz oscura / Dark interface | Editor en oscuro / Dark editor |
| ![](docs/capturas/13-usos-y-aviso.png) | ![](docs/capturas/14-ingles.png) | |
| Usos y aviso en ajustes / Uses and disclaimer in settings | Interfaz en inglés / English interface | |
| ![](docs/capturas/15-senal-editor.png) | ![](docs/capturas/16-senal-en-vivo.png) | |
| Cue de señal (cámara) / Signal cue (camera) | Señal en vivo en espejo / Live mirrored signal | |
| Escritorio en oscuro / Desktop, dark | Ventana de salida mapeada / Mapped output window | Patrón de prueba / Test pattern |

---

## English

**Your phone is the control booth.** aQLite is a web-based micro media server and show control for phones and the browser, for prototyping and for learning how to build the narrative of a live event; a teaching tool that also invites reflection on how a story is told on stage. It is a lightweight edition of [aurigaQ](https://github.com/loquellega/aurigaq), made as a gift for the Espacio Resonancias community: a tool to play with and learn how a sequence of cues, fades and surfaces comes together on a projector. It is the result of more than a decade and a half of research in multimedia for the performing arts.

**Use it online:** https://loquellega.github.io/aQLite/ · Version **v0.9**.

**What it does:** video, image, audio, live signal (phone, USB or capture-card camera) and fade cues; a single `.aqlite` project file with all its media (fade audio, fade video, fade all, each with its own duration, to zero or to a level such as 30 %); a named test pattern for the whole output or for each surface; Spanish and English interface (EN / ES button, follows the browser language); light or low-contrast dark interface for working in the dark with a big GO button; fade in and out for picture and sound; auto-follow (with the next cue, or when this one ends, with a wait time); four-corner mapping for up to four surfaces; a full-screen show mode on the phone (tap for GO, two fingers to fade everything, long press to go back); an output window on a computer; works offline with no server, files stay in the browser; a built-in example; show export and import as `.aqlite.json`, relinking files by name.

**What it is for.** Playing and learning first: teaching the logic of a multimedia show in workshops, sketching and rehearsing projection ideas in the real space, and small shows (staged readings, short dance or theatre pieces, presentations, brief installations). It is not meant for large productions, multiple projectors with different images, sync with the venue's lighting or sound desks, or long shows that cannot afford a failure; those need a professional media server. For a small show: a dedicated device with the app installed, on mains power and HDMI cable, Do Not Disturb on (airplane mode works with a cable), fixed brightness, light H.264 720p files loaded in advance, the test pattern before the house opens, a full rehearsal with the same gear, and a backup on another device.

**Disclaimer.** aQLite is an experimental tool, still being made. It is offered free and as is, without warranty of any kind. Use it at your own risk: neither the author nor Espacio Resonancias are liable for failures, lost files or mishaps during a rehearsal or a show. Always rehearse first and keep a plan B.

**Download and install.** Open https://loquellega.github.io/aQLite/ on your phone and add it to the home screen (Safari: Share → Add to Home Screen). To host it yourself, run `python3 herramientas/empaquetar.py https://your-domain.com/aqlite/` and upload the resulting folder (HTTPS required).

**How to use it.** On a phone: add your files in *medios*, build the list in *cues*, connect the phone to the projector (HDMI adapter or AirPlay mirroring), turn it landscape and press *función*. Install it on the home screen to hide the browser bars. On a computer: press *salida ↗*, click the new window to enable audio and video, drag it to the projector and press F for full screen. Space is GO, Esc stops everything (twice cuts with no fade), ↑ ↓ choose the next cue, P pauses.

**How it is built.** Stability first: chained preloading, images decoded before GO and downscaled on import, double-GO protection, resume after reload, sound even with the iPhone silent switch (iOS 17+), offline-first launch. there is no render loop. Videos and images are browser elements warped by one CSS `matrix3d` transform per surface, so the system compositor does the work. Fades are CSS transitions and WebAudio ramps. Each surface keeps one visible layer, the next cue is preloaded, and media elements are recycled from a small pool unlocked by the first tap so auto-follow cues also play sound on iPhone.

## Licencia / License

GPL-3.0. Ver / see [LICENSE](LICENSE).

## Créditos / Credits

Diseño, investigación y desarrollo: Héctor Cruz Juárez — https://hectorcruz.com.mx  
Colección Alchemy of Meaning.

Edición para / Edition for Espacio Resonancias — https://espacioresonancias.com
