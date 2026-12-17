# Guía para colaborar en VikArg

Documento de traspaso para quien se suma al proyecto (persona o sesión de Claude Code). Junta lo que antes estaba solo en la memoria de la sesión de trabajo: cómo se trabaja, cómo se publica, cómo funciona el servidor, qué agentes ayudan y qué reglas se respetan. Estado al **15 de noviembre de 2026** (versión 0.70.0 publicada).

Lo que ya estaba documentado no se repite acá:
- Principios, arquitectura, modelo de datos, módulos: `docs/ARQUITECTURA.md`.
- Servidor opcional y autoalojado: `docs/SERVIDOR.md`.
- Qué está hecho, qué falta y en qué orden: `docs/PENDIENTES.md` (el documento vivo; se actualiza al terminar cada cosa).
- Fuentes de datos investigadas y sus límites: `docs/FUENTES-DE-DATOS.md`.
- Requisitos originales de Entrenamiento: `docs/ENTRENAMIENTO.md`.

## 0. Antes de aportar código: el acuerdo de contribución

VikArg se ofrece bajo GPL-3.0-or-later y también bajo una licencia comercial (doble licencia). Para poder hacerlo, **todo aporte de código de otra persona** va con el acuerdo de [`CONTRIBUTING.md`](../CONTRIBUTING.md): quien aporta conserva la titularidad y le da al titular del proyecto una licencia amplia (incluso comercial); el aporte se publica bajo GPL-3.0-or-later; y si usó herramientas de IA, lo indica. Se acepta escribiendo en el pull request: «Acepto el acuerdo de contribución de CONTRIBUTING.md». **El texto es un borrador pendiente de revisión por un abogado matriculado:** no se modifica sin esa revisión, y quien dirige decide a quién se le acepta un aporte. `CONTRIBUTING.md` es la puerta de entrada para colaboradores externos; este documento es la guía técnica de cómo se trabaja una vez dentro.

## 1. Quién dirige y cómo se trabaja

- **Rol:** una persona desarrolla y supervisa; Claude Code implementa. Cada versión la aprueba quien dirige.
- **Idioma:** español rioplatense (voseo) en la conversación, en los textos de la app, en los comentarios («el porqué», no el qué) y en los commits. La app tiene español e inglés (`app/src/locales/es.json` y `en.json`; se editan **como texto**, sin reserializar el JSON, para no cambiarles el formato).
- **Commits:** los de cambios llevan un mensaje descriptivo en español; el de versión se llama exactamente `Versión X.Y.Z`.
- **Pruebas por cambio:** tipos (`npx tsc --noEmit -p .`) y unitarias (`npx vitest run`), que son baratas. La e2e se corre **una vez al final de un lote de cambios** y antes de publicar: correrla después de cada ajuste es tiempo perdido porque el estado sigue cambiando. Quien la ejecuta verifica los fallos (real, intermitente o error de la prueba) y reintenta antes de informar; nunca se entrega un informe a medias.
- **Presupuesto de uso de Claude:** el límite semanal de quien dirige se reinicia el domingo cerca de las 15:00 (hora de Argentina) y se pidió parar antes del 95 %. Las tareas grandes (revisión de nudos con agentes, investigación de datos) conviene arrancarlas justo después del reinicio; cerca del tope, cambios chicos y dejar el estado escrito en `PENDIENTES.md`.

## 2. Reglas de privacidad y contacto

- **Ningún mail personal** en la app, los documentos, la configuración del servidor (`.env`, Caddy, asunto VAPID) ni los commits. El único permitido es `contacto.vikarg@gmail.com`, que está como `CONTACT_EMAIL` (formulario de contacto y reportes de errores). Si una función necesita una dirección de contacto, se deja configurable y vacía y se pregunta. `VAPID_SUBJECT` vale por defecto `https://${DOMAIN}` y Caddy pide los certificados sin correo.
- **Ubicación:** cuando las notificaciones con el servidor están activas, la app manda por defecto la última ubicación conocida (redondeada a ~1 km) para los avisos de lluvia y rayos. Hay un interruptor en Ajustes → Notificaciones que lo apaga y el servidor borra el dato. Fue una decisión deliberada (se descartó el consentimiento previo): **no volver a «solo si acepta»**, y mantener visible el aviso de privacidad donde se activan las notificaciones. Radio de aviso de rayos: 30 km. Si la ubicación está cerca de un waypoint con alertas, se omite para no duplicar la notificación.
- **Datos y licencias:** de cada dato o texto que se cargue hay que anotar fuente, licencia y fecha. Lo que no tiene licencia clara que lo permita no se copia. OpenStreetMap exige atribución. Las alertas oficiales se presentan como «avisos informativos» (el SMN lo pidió por escrito; la leyenda está en `legal.smn`, ver `ARQUITECTURA.md`, «Aclaración del SMN»).
- **Terceros protegidos (regla cambiada por el dueño el 2026-12-11):** un desafío anti-bot (Cloudflare y similares) delante de datos públicos **se puede pasar** con un navegador automatizado. Condiciones: pocas consultas y espaciadas (lo mínimo para la frecuencia del dato), sin rotar IP ni proxies para esquivar un bloqueo, y anotar en `FUENTES-DE-DATOS.md` qué fuente lo necesita (si cambia la protección, se rompe). Sigue prohibido: logins o cuentas ajenas, claves de API ajenas (aunque estén en la página) o de pago, captchas que exigen una persona y saltear límites de uso o bloqueos explícitos. Si la fuente ofrece un camino formal (lista de permitidos, API gratuita), se prefiere ese. Antes, la regla era no pasarlos nunca (caso del radar del SMN, `FUENTES-DE-DATOS.md`).
- **Lo que no vive en el repositorio (a propósito):** presupuestos, contratos y notas comerciales de clientes. Si hace falta algo de eso, se pide a quien dirige; nunca se agrega al repositorio público.

## 3. Entorno de desarrollo y servidor

La máquina de desarrollo es también el servidor de producción (Ubuntu en una PC de casa), con **dos copias del repositorio**:
- `~/PrepperApp`: la copia de desarrollo. Ahí se edita, se prueba, se commitea y se empuja a GitHub (remoto SSH `mazzalaialan/SurvTools`; la carpeta conserva el nombre viejo).
- `~/vikarg`: la copia de despliegue. **No se edita.** Solo hace `git pull --ff-only` y `docker compose up -d --build` desde `~/vikarg/deploy`; su `.env` tiene `DOMAIN` e `IOC_API_KEY` (clave de la API de mareógrafos de la IOC; no se commitea; `docker-compose.yml` la pasa al servidor). Producción siempre corre lo que hay en GitHub.

Particularidades:
- **CPU con AVX (desde el 2026-11-16 es un Intel i7-9700, 8 núcleos, sin GPU):** antes era un Celeron G4930 sin AVX y `app/package.json` reemplazaba `rollup` por `@rollup/wasm-node` mediante `overrides` porque el binario nativo se caía con «Illegal instruction». Con el procesador nuevo se **quitó ese parche** (el build genera `dist/sw.js` con el Rollup nativo; la e2e completa pasó de 15–20 a unos 6 minutos). Si algún día se vuelve a una CPU sin AVX, hay que volver a poner el `overrides` y regenerar el `package-lock.json` desde cero (el lock conserva el reemplazo). El build de Docker (`node:26-alpine`) nunca se vio afectado. **Lockfile:** `app/package-lock.json` está en el orden alfabético que genera npm (el 2026-11-16 se normalizó: había quedado desordenado por el injerto del Rollup nativo y cada `npm install --package-lock-only` de una publicación lo reordenaba entero, unas 4.000 líneas de diferencia sin cambios reales); desde entonces subir la versión toca solo 2 líneas del lock. Se quitó además una entrada huérfana (`@napi-rs/lzma-linux-x64-gnu`) que nada necesitaba.
- **Sin `sudo`:** el usuario está en el grupo `docker`, pero los comandos con `sudo` los corre quien dirige. Node viene de `nvm` en el home; la integración continua usa Node 22 y 26.
- **Dominio:** `valhallarust2.ddns.net` (No-IP gratuito: hay que **confirmarlo cada 30 días** y falta un actualizador automático si cambia la IP pública). El router redirige 80 y 443 a esta máquina y Caddy mantiene el certificado de Let's Encrypt.
- **Otro proyecto en la misma máquina** usa los puertos 8080 y 9999 (Project N.O.M.A.D.): no tocarlos. Su contenedor `nomad_ollama` consume ~160 % de CPU de forma constante y hace fallar por tiempo agotado las pruebas de mapas.
- **Tras desplegar:** comprobar que `deploy-vikarg-1` corre la imagen nueva `vikarg-survival:latest` (una vez compose armó la imagen pero no recreó el contenedor; si pasa, `docker compose up -d --force-recreate vikarg`) y que no se reinicia.
- Si otra persona o cuenta también empuja cambios (por ejemplo desde otra PC con GitHub Desktop), **siempre `git pull` antes de empezar**.
- Un **segundo Claude sobre la misma copia** se pisa: dos sesiones editando el árbol y compartiendo puertos de la e2e o publicando a la vez es un riesgo real. Que una sola toque el repositorio, o trabajar en una copia aparte (`git worktree`).

## 4. Cómo se publica una versión

Solo cuando quien dirige lo aprobó explícitamente. Lo controla además un hook de Claude Code (`.claude/hooks/guardia.sh`, activado en `.claude/settings.json`): antes de `git push`, `gh release`, `publish-apk.sh`, el despliegue de `~/vikarg` o el aviso sin `--dry-run` le pide confirmación a quien dirige, y antes de un `git commit` pregunta si lo agregado trae correos fuera de `contacto.vikarg@gmail.com` (salvo los de organismos públicos y los `noreply`). Pasos (los hace el agente `vikarg-publicador` o una persona):

1. Todas las pruebas en verde: unitarias de `app/` y de `server/`, tipos y e2e completa.
2. Subir `version` en `app/package.json` y correr `npm install --package-lock-only`.
3. Commit `Versión X.Y.Z` y `git push` a `main` (sin `--force`).
4. Esperar unos 5 minutos y comprobar en GitHub que el flujo «Deploy a GitHub Pages» terminó bien y que existe la release `vX.Y.Z`. El flujo también verifica que la página servida contenga el título «Herramientas de Supervivencia por VikArg»: si se cambia el nombre de la app hay que cambiar ese chequeo en `.github/workflows/deploy.yml`.
4b. **APK de la app nativa (si hay APK instalados a mano):** desde el commit «Versión X.Y.Z» y con la Release ya creada, `cd app && bash scripts/publish-apk.sh` compila el APK limpio (cinta «APK X.Y», sin «+N»), lo copia a `app/release/VikArg-X.Y.Z.apk` y lo sube a la Release. Con ese archivo en la Release, el aviso de «hay una versión nueva» de la app nativa lleva a la descarga directa en vez de a la página de la versión. Sale firmado con la llave de depuración de esta máquina (instala encima de las pruebas hechas con ella); la de Google Play será otra. **El APK solo trae los datos de Argentina:** `npm run android:debug` corre `scripts/prune-native-data.mjs` después de `cap sync` y saca de `android/app/src/main/assets/public/data` los paquetes de los demás países y los sectores de Brasil (queda el índice, `*-AR.json`, ecorregiones, mareas, IOC y los parques y repetidoras de Chile; 34 MB → 6,5 MB sin comprimir, unos 7 MB menos de APK). La app nativa pide esos archivos a la web publicada (`PUBLIC_APP_URL/data/…`, ver `loadDataFile` en `dataFile.ts`) o al servidor propio cuando se baja un país: **hay que tener la web publicada con los datos al día antes de que alguien use un país nuevo en la APK**. Si se agrega un archivo de Argentina o uno compartido que tenga que venir en el APK, sumarlo a `keepInNativeApp`.
**Versiones y `versionCode` de Android:** la versión es `0.X.0` y la X es un entero, no un decimal: después de la 0.99.0 viene la **0.100.0** (la app compara por números, `compareVersions`, probado). La 1.0.0 será cuando se publique en las dos tiendas. El `versionCode` del APK sale de `android/app/build.gradle` como `mayor*1.000.000 + menor*1.000 + parche` (0.99.0 → 99000, 0.100.0 → 100000, 1.0.0 → 1000000): con la fórmula vieja (`mayor*10000 + menor*100 + parche`) la 0.100.0 chocaba con la 1.0.0 y Android no deja instalar un `versionCode` más bajo. Prueba: `androidVersionCode.test.ts`. Menor y parche, hasta 999.
5. Actualizar producción: en `~/vikarg`, `git pull --ff-only` y **después**, desde `~/vikarg/deploy`, `docker compose up -d --build`. Esos dos pasos **no se corren en paralelo**: una vez la reconstrucción salió con el código viejo. El sistema de permisos de Claude Code puede bloquear `git checkout -- deploy`; no hace falta (si `git status` no muestra cambios en `deploy`, el `pull` solo alcanza).
6. Verificar: `https://valhallarust2.ddns.net/api/health` con `ok: true` y `sourcesDown: []`, contenedor `healthy` sin reinicios y logs sin errores. El campo `version` de ese endpoint es la del servidor (0.1.0), no la de la app. Revisar también `observedRain.available`: lleva varias publicaciones vacío y conviene mirarlo.
7. **No mandar el aviso de actualización a los usuarios** salvo que se pida.

El agente se detiene si `server/src/db.ts` cambió y nadie lo verificó (ver migraciones).

### Migraciones del servidor (lección de producción)

Las migraciones de `server/src/db.ts` (lista `MIGRATIONS`, aplicadas según `PRAGMA user_version`) se **agregan siempre al final**, nunca en el medio. El 6 de noviembre de 2026, la v0.41.0 puso columnas de lluvia antes de `source_status`: producción (en la versión 9) corrió las entradas equivocadas, falló al crear `source_status` y el contenedor se reinició en bucle unos 10 minutos. Se corrigió con migraciones por función que agregan columnas solo si faltan (`addColumnIfMissing`) y una prueba que reabre una base a medio migrar (`server/test/migrations.test.ts`).

Las pruebas siempre arrancan con la base vacía, así que **no detectan** una migración reordenada: solo una base real de producción. Antes de desplegar un cambio de esquema, abrir una copia de la base de producción con el código nuevo (copiarla del volumen `deploy_vikarg-data` usando la imagen `vikarg-survival`) y revisar `PRAGMA user_version` y las columnas. Después de `docker compose up`, confirmar que el contenedor no se reinicia antes de dar el éxito por hecho.

## 5. Pruebas

- **Unitarias de la app:** `npx vitest run` en `app/` (~35 s; más de 550 pruebas). **Servidor:** `npm test` en `server/` (usa `node --test`: no tiene vitest, `npx vitest run` ahí no sirve; más de 290 pruebas). **Tipos:** `npx tsc --noEmit -p .` en cada uno.
- **e2e (Playwright, Chromium):** `npm run e2e:full` en `app/` (unas 88 pruebas, ~22 minutos). Ese script (`scripts/e2e-full.sh` → `scripts/heavy-containers.sh`) pausa los contenedores pesados (`nomad_ollama` y el conversor de la biblioteca, que se identifica por su imagen `vikarg-library-builder` y cambia de ID en cada lote; además detiene el bucle `auto-convert.sh`), verifica que de verdad estén pausados (si no, aborta) y los reanuda siempre al salir. `sh scripts/heavy-containers.sh status` muestra el estado. Cuidado: un `pgrep -f` cuyo patrón aparece en tu propio comando también encuentra tu shell (una vez se detuvo a sí mismo).
- **Un solo proceso de Playwright por vez** (decisión del dueño, 2026-12-14): `e2e-full.sh` corre con `--workers=1` y, mientras corre, no se lanza ninguna otra corrida de Playwright (capturas, specs temporales, reintentos) ni trabajos pesados como `routes.sh ... ALL`. Con varios Chromium a la vez se colgaba el escritorio remoto de la máquina (no tiene aceleración de video y comprime con el procesador).
- Una sola especificación: `npx playwright test e2e/<archivo>.spec.ts --project=desktop`.
- **Sin pausar los contenedores pesados, las pruebas de mapas y de tracks fallan por tiempo.** En un equipo sin GPU el WebGL es por software, y alguna prueba de mapas en 3D puede fallar sola: se tratan como del entorno, no como una regresión, pero se comprueba que pasen en otro equipo.
- Al agregar una función se escribe o ajusta también su e2e (existen para que se corran al final).

## 6. Agentes (subagentes de Claude Code)

Definidos en `.claude/agents/` y cargados al iniciar la sesión (si se crearon después del inicio, usar `general-purpose` con el mismo modelo y pedirle que lea el `.md` del agente). Regla de la casa: la sesión principal se reserva para arquitectura, lógica compleja y programación; las tareas repetitivas, de estimación o de poca complejidad se derivan al agente que corresponde, y la sesión principal solo integra o muestra el resultado. Si aparece otra tarea que valga la pena derivar, **se pausa y se pregunta antes de crear un agente nuevo**.

| Agente | Modelo | Qué hace |
|---|---|---|
| `vikarg-probador` | haiku | Corre unitarias, tipos, servidor y e2e (solo con `npm run e2e:full`), informa fallos de sintaxis, tipos y pruebas. No edita código. |
| `vikarg-publicador` | sonnet | Comprobación de build, subida de versión, push, espera de la release, despliegue en `~/vikarg` y verificación de salud. **Solo con aprobación explícita en el pedido** (más número de versión y pruebas pasadas). Aviso de actualización solo si se pide. |
| `vikarg-investigador` | sonnet | Busca y verifica datos en la web, OSM y APIs (teléfonos, frecuencias, direcciones, coordenadas, fuentes abiertas y su licencia) con URL, fecha y nivel de confianza. No edita el repositorio. |
| `vikarg-generador-datos` | haiku | Corre los generadores de `tools/country-data`, `tools/emergency-data` y `tools/geo-data` y verifica el resultado. |
| `vikarg-documentador` | sonnet | Comentarios del código (en español, el porqué), README y `docs/*.md`. No cambia comportamiento. |
| `vikarg-limpieza` | haiku | Imports y variables sin usar, estilo del proyecto en los archivos indicados, lista de código muerto (informa, no borra). No hay linter ni formateador y no se agregan. |
| `vikarg-analista-nudos` | — | Mira los diagramas paso a paso de los nudos y los compara con el texto y la técnica real; devuelve defectos o «OK». Solo analiza. |
| `vikarg-corrector-nudos` | — | Corrige los specs de `tools/knot-diagrams` según esa lista, regenera y verifica. Solo toca `tools/knot-diagrams/specs` y los SVG generados. |
| `vikarg-legal` | — | Propiedad intelectual, licencias (GPL, CC BY-SA, ODbL, dominio público), contratos y datos personales (Argentina y reglas de Apple/Google). Solo analiza y redacta borradores: lo valida un abogado matriculado. |
| `vikarg-ux` | haiku | Evaluador de UX/UI: arquitectura de la información, flujos, accesibilidad y consistencia en el celular. Solo lee; devuelve hallazgos en formato fijo. |
| `vikarg-grafico` | haiku | Evaluador de diseño gráfico: estética, colores, tipografía, espaciado y animaciones, con legibilidad a pleno sol y de noche. Solo lee. |
| `vikarg-disenador` | sonnet | Diseñador/a front end: mira capturas reales (claro, oscuro, rojo; celular y escritorio) y **mejora estilos** (variables de `theme.css`, `app.css`, clases y marcado visual) con una guía contra el aspecto «hecho por IA». Edita pero **no commitea ni toca textos, comportamiento, testids ni `server/`/`android/`**; verifica con tsc, vitest y las e2e de lo que tocó. Se lo usa de a una pantalla o módulo por vez, y no a la vez que otro agente que saque capturas (comparten navegador de pruebas). Quien lo llama revisa y commitea. |
| `vikarg-ilustrador` | sonnet | Ilustrador/a técnico: redibuja los SVG de equipo (hoy los mosquetones de `CarabinerFigure.tsx`) mirando fotos reales de `tools/carabiner-refs/` y renderizándolos con `node ../tools/carabiner-refs/preview.mjs` hasta que se parezcan. Edita solo trazados; no commitea ni toca textos ni comportamiento. Va en pareja con el crítico. |
| `vikarg-critico-dibujos` | opus | Compara el render de los dibujos con las fotos reales y devuelve defectos concretos por forma u «OK». Solo mira. |
| `vikarg-conversor-libros` | sonnet | Arregla el conversor de la biblioteca (`tools/library-builder/builder`): capítulos mal cortados (fragmentos, capítulos que son solo un título), prueba en libros de muestra y rehace los afectados de a lotes de 15 con `redo.txt`. Se guía con `python3 tools/library-builder/audit.py`. No publica ni commitea. |
| `vikarg-catalogador-libros` | sonnet | Cataloga libros por lotes de hasta 25: título entendible, autor, año, idioma y categoría, investigando la obra; escribe solo en `tools/library-builder/books.yaml`. No convierte ni publica. |
| `vikarg-guia-montana` | haiku | Se pone en el lugar de un guía de montaña profesional: uso intensivo, expediciones, seguridad, mapas offline y orientación. No opina de huerta, inventario ni documentos. Solo lee. |
| `vikarg-trekking` | haiku | Se pone en el lugar de una persona común que hace trekking y camping de fin de semana: simplicidad y uso con una mano. Mismas exclusiones. Solo lee. |
| `vikarg-horticultor` | haiku | Evalúa solo la sección Huerta con criterio de botánica y agricultura urbana. No opina de la montaña. Solo lee. |
| `vikarg-qa` | sonnet | Tester exploratorio: corre la batería y prueba flujos y casos borde con specs temporales de Playwright; informa con pasos de reproducción. No modifica el repositorio. (Para solo correr las suites, `vikarg-probador`.) |

Hay además un agente privado de presupuesto que vive fuera del repositorio porque cita a un cliente; no se comparte.

### Ciclo de mejora continua (feedback con evaluadores)

Se pide cuando hay un lote de cambios visibles para el usuario. La sesión principal actúa como **«Desarrollador Core»**: orquesta, recopila y decide; los evaluadores no tocan el código.
1. **Evaluadores de solo lectura** (`vikarg-ux`, `vikarg-grafico`, `vikarg-guia-montana`, `vikarg-trekking`, `vikarg-horticultor`): se les indica qué pantallas o módulos mirar. Respetan el **aislamiento de dominio** (los de montaña ignoran huerta, inventario y documentos; el horticultor ignora la montaña) y devuelven cada hallazgo como `[Prioridad: Alta/Media/Baja] | [Vista/Componente] | [Problema detectado] | [Solución Técnica Propuesta]`. Los de solo lectura pueden correr en paralelo.
2. **Pruebas** (`vikarg-probador` para las suites y `vikarg-qa` para la exploración de casos borde): comparten el navegador de pruebas, así que **van de a uno** y nunca a la vez que un evaluador que saque capturas (puertos 5179 y 8099).
3. **Integración:** la sesión principal junta los informes, descarta lo que no aplica, ordena por impacto/esfuerzo y le muestra a quien dirige lo que se propone hacer; los cambios los hace la sesión principal y se publican solo con aprobación explícita.
4. Durante una corrida que arma capturas o corre e2e no se editan los archivos de interfaz (las capturas saldrían de un estado a medio cambiar). Los agentes no hacen `git add` amplios ni dejan specs temporales (`_ux_*`, `_qa_*`) en el árbol.

**Regla de costo** (medida en la sesión): cada agente cuesta ~35 a 45 mil tokens aunque la tarea dure 30 segundos (arranque en frío), y los de modelo chico a veces devuelven informes a medias o paran la e2e antes de tiempo. Por eso:
- **Hacerlo en la sesión principal:** tipos, `vitest` de un módulo o de todo (~35 s), una e2e puntual. Redirigir la salida a un archivo y leer solo el final o las líneas que fallan; para corridas largas usar ejecución en segundo plano y esperar el aviso de fin (sin consultar a cada rato).
- **Derivar:** publicación (≈12 pasos con salidas largas y lista de control estricta), e2e completa, investigación web con muchas lecturas, regeneración de paquetes de datos con salidas grandes, pasadas largas de documentación o comentarios.
- Nunca crear un agente para correr un solo comando.
- Antes de que un agente publique no se debe editar el árbol de trabajo (revisa `git status` y empuja desde `~/PrepperApp`).
- Los agentes no escriben la memoria de la sesión: lo que haya que recordar lo registra la sesión principal a partir de su informe.

## 7. Decisiones de producto que conviene no revertir

- **App móvil:** envoltorio Capacitor (Android y, en lo posible, iPhone) sobre el mismo código; la web sigue igual. Para grabar con la pantalla apagada, `@capgo/background-geolocation` (MPL-2.0) a través de una bifurcación pública propia. No Transistorsoft (binario cerrado, clave paga por app, sin excepción GPL), no el complemento comunitario (sin cola nativa), no `@capacitor/geolocation` (solo en primer plano). Antes de comprometerse se hace la prueba de una semana (Xiaomi, Samsung, Pixel o Motorola y un iPhone si se puede; tres salidas de 4 a 6 h con la pantalla apagada y una de 8 h o más, con ahorro de batería y matando la app; segundo teléfono con OsmAnd o Strava como referencia; «confiable» = ≥ 95 % de los puntos esperados, ningún hueco de más de 2 minutos, error de distancia menor al 3 % y registro nativo recuperado entero). Plan B: complemento propio basado en Capgo. Las ediciones a archivos de Capgo se publican bajo MPL-2.0. Detalle en `PENDIENTES.md` §3.
- **Licencia:** VikArg es GPL-3.0-or-later; el titular del código es su autor (no afirmar a terceros que el código asistido por IA esté todo protegido; validarlo con un abogado). Las versiones institucionales se ofrecen con una licencia de uso no exclusiva distinta. Ver `PENDIENTES.md`, «Licencia: doble licencia».
- **Biblioteca:** privada por defecto, solo en el servidor propio detrás de una clave de acceso y con aviso de «uso personal»; los libros con derechos de autor van cifrados. Ver `ARQUITECTURA.md` §11.2.
- **Zips de la biblioteca al rehacer un libro:** los libros convertidos son zips en `~/vikarg-library/packages/books/` (fuera del repo). Si un libro se reconvierte o cambia de id o de título, borrá antes su zip anterior de esa carpeta; si no, el zip viejo sigue en el catálogo y aparece duplicado o como entrada huérfana en quien ya lo tenía instalado. (Nota anotada por inferencia; confirmar el motivo exacto con quien dirige el proyecto.)
- **Mapa topográfico impreso:** PDF de una hoja (A4 u Oficio) con escritor de PDF propio, sin conexión, con cuadrícula UTM y su escala, norte verdadero, magnético y de la cuadrícula, tramos con rumbo geográfico y magnético. Si los tramos y las coordenadas no entran enteros, la hoja 1 es solo el mapa y el detalle va desde la hoja 2. Siempre dice que no es una carta oficial. A3 se descartó.
- **Bóveda sin contraseña (0.60.0):** es **opcional** y se elige de forma explícita, con una advertencia que hay que confirmar («cualquiera que tenga este dispositivo desbloqueado puede ver todo»). La clave de cifrado se guarda sin envolver junto a los datos, que mantienen el mismo formato, así que poner o sacar la contraseña después no re-cifra nada. El backup sale siempre cifrado, con una contraseña que se elige al hacerlo (sin clave de recuperación). Los datos de emergencia en la pantalla de bloqueo son otro opcional que los deja sin cifrar y lo avisa. No volver a obligar una contraseña ni sacar las advertencias. Ver `ARQUITECTURA.md` y `app/src/core/security/vault.ts`.
- **Después de regenerar un paquete de `app/public/data/`:** correr `node scripts/pack-photos.mjs` (si cambiaron fotos) y `node scripts/data-sizes.mjs` desde `app/`: `index.json` guarda la fecha de cada paquete y, si queda vieja, el teléfono lo ve siempre «para actualizar» (rompió la e2e de Plantas el 2026-12-13).
- **Buscar cercanos (0.59.0):** los servicios (vehículos, farmacias, DEA, veterinarias, agua, refugios y cajeros) se generan con `tools/services-data/build.mjs` desde OpenStreetMap (ODbL) y, para las estaciones de servicio de la Argentina, desde la Secretaría de Energía (CC BY 4.0). No van en la descarga inicial: se bajan una vez por país. Cada fuente con atribución obligatoria tiene que figurar en la pantalla de Licencias (`licenses.credit.*` en los locales).
- **Alertas:** informativas, nunca oficiales (así lo exige el SMN: `legal.smn`); las notificaciones push reales dependen del servidor.
- **País elegido (Ajustes) y lugar elegido:** desde el 2026-11-19 las pantallas de emergencia (números de emergencia de Contactos, guía de primeros auxilios, tarjeta de emergencia, radio, vista inicial del mapa del clima, los paquetes que se bajan) usan **siempre el país elegido en Ajustes** (`useCountry`), **sin mirar el GPS ni la última ubicación** (pueden tardar en actualizarse o ser incorrectas). Si el GPS detecta otro país (`countryAutomation.ts`, por fronteras), se **pregunta** si querés cambiarlo («Estás en Perú: ¿usar Perú en la app?»); solo al aceptar se cambia el país y se baja su paquete (en Brasil, el sector donde estás). **No se baja nada de un país que no elegiste.** Lo que tiene un selector de lugar (GPS o waypoint: lugares cercanos, clima, navegación, huerta, la lista de emisoras de Radio) usa el país de **ese lugar** (`usePlaceCountries`, fronteras y vecinos a menos de 50 km) y cae en el país elegido si no cae en ninguno. Excepción a propósito: «Mi ubicación» (`MyLocationPage`) da el número de emergencias del país de su ubicación EN VIVO, porque sirve para dictar el lugar a quien atiende. La detección reacciona a eventos de ubicación, sin GPS extra ni segundo plano. No volver a atar las pantallas de emergencia al país detectado.
- **Semillas:** la ficha de cada cultivo trae «Guardar semilla propia» (`app/src/modules/garden/seeds.json`; la investigación completa, con fuentes, está en `tools/garden-data/semillas-investigacion.json`) y hay una categoría de inventario «Semillas» con aviso de vencimiento. Las cifras son orientativas y varían mucho entre guías: se muestra «mínimo» y «mejor», y los años habituales de la semilla (no los extremos). Una categoría del sistema nueva va **siempre al final** de `SYSTEM_CATEGORIES` y se agrega sola en las instalaciones existentes.
- **Voz:** ninguna voz de la app dice «dos puntos» ni lee «10:40» como una hora: todo texto hablado pasa por `forSpeech` (`core/speech/speech.ts`) y las duraciones se dicen con palabras (`training/kmSpeech.ts`). Los avisos de la grabación viven en la barra de grabación y no en una pantalla concreta (si no, fuera de esa pantalla no se disparan).
- **Cortes de la grabación (pantalla apagada):** nunca dejan hueco ni descartan distancia: se unen con una recta que suma su largo y se dibuja en otro color. No volver a abrir un tramo nuevo por un corte (las pausas manuales sí abren tramo).
- **Qué recorridos se ven en el mapa y en la lista de Tracks:** por defecto, solo el que se graba o el último (Automático); los cargados y los grabados van en pestañas separadas. No volver a dibujar todos juntos por defecto.
- **Nudos:** el aviso de beta es grande, está al entrar a la Guía y no se oculta hasta que una persona revise todos los nudos. Un diagrama solo se da por verificado si sale de una referencia real (`tools/knot-diagrams/refs/`); los agentes anotan lo que no pudieron leer y no inventan.

- **Mensajes del modo grupo:** un campo nuevo va al final y solo cuando hace falta (el modo de viaje de la posición no se manda a pie: queda en 17 bytes), y el decodificador acepta el largo viejo y el nuevo. Así una versión vieja sigue entendiendo a una nueva. Un tipo de mensaje nuevo que la versión vieja no conoce se descarta sin romper nada. No cambiar el significado de un byte que ya existe.

## 8. Cosas que cambian cuando hay más de una persona

- **Tareas programadas:** la tarea del domingo 15/11 a las 15:07 que estaba en otra sesión de Claude Code (abierta desde `~/TP-Simulacion1`) **no va a correr**, porque esa sesión se cerró; los puntos de la primera tarea de `PENDIENTES.md` se ejecutan a mano en otra sesión, y quien dirige puede dejar otras cosas programadas para el domingo. Las tareas programadas viven dentro de la sesión que las creó: si se cierra, desaparecen, y una sesión no ve las de otra (`CronList` solo muestra las propias). Nunca dos sesiones sobre los mismos archivos a la vez. Hay además un `git stash` con nudos a medio revisar (dinámico, mula, cornamusa): **no borrarlo**; revisarlo con `git stash show -p` antes de rehacer esos nudos.
- **Ya pasó:** el 12 y 13 de noviembre de 2026 otra sesión publicó las versiones 0.58.4 a 0.61.0 (y esta sesión la 0.61.1, con las atribuciones de licencia) en este mismo repositorio mientras la primera sesión seguía abierta. Antes de empezar, `git fetch` y `git log origin/main` para ver si hubo versiones nuevas; no asumir que el número de versión que recordás sigue vigente.
- La memoria de la sesión de Claude (`~/.claude/projects/.../memory`) es **local**: no viaja con el repositorio. Todo lo importante tiene que estar en estos documentos, en `CLAUDE.md` o en `PENDIENTES.md`. Si descubrís algo que vale para el resto, escribilo acá o en `FUENTES-DE-DATOS.md`.
- Los permisos de Claude Code (qué comandos se permiten sin preguntar) son por usuario. Si el sistema bloquea una acción como destructiva o como una evasión de protección de un sitio, no se fuerza: se explica y decide quien dirige.

## 9. Cuánto cuesta arrancar una sesión (medido el 2026-12-02)

**Problema:** ponerse al día no puede costar más que seguir trabajando en la sesión vieja. Si cuesta más, conviene seguir en la misma sesión y la regla de «una sesión por tema» pierde el sentido.

**Medición (sesión del 2026-12-02, solo para listar los pendientes):**

| Parte | Tamaño | Tokens aprox. | ¿Se puede bajar? |
|---|---|---|---|
| Fijo de Claude Code (instrucciones, herramientas, lista de agentes) | — | ~25 a 30 mil | No |
| `CLAUDE.md` + `MEMORY.md` | 9,7 KB | ~3 mil | Poco |
| `docs/PENDIENTES.md` entero (RELEVO de 9 KB + 19 KB de bloques «Antes») | 28 KB | ~9 mil | **Sí** |
| Lectura de secciones del histórico (350 KB) para el detalle | ~70 KB de salida, dos veces cortada por tamaño | ~15 a 20 mil | **Sí** |
| Verificar los ~12 pendientes contra el código y el `git log` | varias búsquedas | ~5 mil | **Sí** |
| **Ponerse al día (sin el fijo)** | | **~30 a 35 mil** | |

**Causas:**
- `PENDIENTES.md` acumulaba los RELEVO viejos y el detalle de cada sección.
- Los «abiertos de antes» solo nombraban secciones de un histórico de 350 KB, que mezcla lo hecho con lo que falta. Para armar la lista había que leer partes enormes.
- El prompt de arranque pedía verificar **todos** los pendientes contra el código, aunque después se trabaje en uno solo.

**Regla (decisión del dueño, 2026-12-02):**
1. Al arrancar se lee **solo** `docs/PENDIENTES.md` y `git log --oneline -15`. La meta es **menos de ~5 mil tokens** además del fijo. El histórico no se lee al arrancar.
2. `PENDIENTES.md` queda **por debajo de ~8 KB**: un RELEVO corto y la lista numerada de abiertos, cada uno en una línea con el título de su detalle en el histórico.
3. Se verifica contra el código **solo el pendiente elegido**, al empezarlo, con `grep -n` por el título en el histórico y leyendo solo esas líneas (`sed -n 'a,bp'`, `cut -c1-400`). Nunca se vuelca una sección entera.
4. Al cerrar un tema, el detalle va al **principio** del histórico y en `PENDIENTES.md` queda una línea.
5. **Cuándo cambiar de sesión:** cuando lo acumulado en la sesión que no sirve para el tema siguiente supera bastante lo que cuesta arrancar de nuevo (unos 30 a 35 mil tokens con el fijo). Eso pasa en un cambio de tema grande, después de una compactación o con varios lotes terminados encima. Para un pendiente chico del mismo tema conviene seguir en la misma sesión.
