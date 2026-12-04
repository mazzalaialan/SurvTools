# Pendientes de VikArg

> **Para arrancar una sesión se lee solo este archivo y `git log --oneline -15`.** No se lee el histórico ni se verifica cada pendiente contra el código: se verifica **solo el que elija el dueño**, cuando se empieza a trabajar en él. Este archivo tiene que quedar **por debajo de ~8 KB** (unos 2.500 tokens). El porqué y las cuentas están en `docs/COLABORAR.md` §9.

## RELEVO (2026-12-04, 0.144.0)

- **Publicada la 0.144.0** (`4699c36f`), con APK: https://github.com/mazzalaialan/SurvTools/releases/download/v0.144.0/VikArg-0.144.0.apk. Pruebas: app 1344, servidor 371 y e2e 206 (3 saltadas por diseño). El aviso de actualización no se mandó. Instalada en el Motorola.
- **Entró el podómetro** (pedido del dueño, 2026-12-04): pasos al grabar a pie en la APK (`StepLogPlugin`, `tracks/steps.ts`). En vivo, pasos y pasos por minuto: cada 1 s con la pantalla en vivo abierta y cada 30 s en las demás. En el recorrido, pasos, cadencia y largo del paso. **Falta:** probarlo caminando en el Motorola. No anda en iPhone ni en la web, y los entrenamientos todavía no guardan los pasos.
- **Producción sana** (2026-12-04): `sourcesDown` solo `fecal-iat`. **Ya arreglado** (`7558b02d`): el IAT mudó su capa a `Boletins_Balneabilidade` (la vieja da 404 desde el 2026-12-03), con los mismos campos y 76 puntos. Está en main, pero no en producción: entra con la próxima versión.
- **Salud por país, hecho** (`969628cf`, sin publicar): la guía de mordeduras nombra las serpientes del país (`{snakes}`) y dónde está el antiveneno (`{antivenom}`). PY, botón del CNTox (sin confirmar); BO, hospital más cercano y RETOXBOL. **Falta:** el teléfono de RETOXBOL, una fuente oficial del CNTox, los nombres bolivianos de las serpientes y una fuente del MINSAL para Chile.
- **Datos del servidor, hecho** (`c6d5c22a`, sin publicar): `update-data.sh` regenera Brasil por sectores (paquete con el CNES y servicios), `emergency-AR.json` y `repeaters-CL.json` (busca el PDF de SUBTEL). `update-maps.sh` arma los recortes de Brasil. Probado en local. **Al publicar:** copiar `~/osm-br-work/out/{places,meta,border,borders-raw}-BR-*` a `~/vikarg/deploy/osm/countries/` para no esperar al próximo mapa; `parks-BR` queda fuera (edición fija del CNUC).
- **Fuego por país, hecho** (`9ce7c318`, `0bebb341`, sin publicar): selector por país, aviso neutro, «si se escapa» con los números del país, leñas por zona, normas de CL (CONAF), UY (Decreto 245/025), BR, PY y BO. Perú, neutro. **Falta:** temporadas por estado de Brasil, SERFOR/SERNANP, leñas de Brasil, Perú y el altiplano.
- **Especies compartidas, hecho** (fauna `0695c3c4`, `0f5b1421`; pesca, plantas y hongos en el commit siguiente; sin publicar): cada sección tiene `<sección>-especies.json` (catálogo común) y `<sección>-AR.json` (lo del país), unidos en la app igual que antes. Los límites van en `limites-AR.json` y los mariscos de Pesca usan la ficha y la foto de Fauna. Las fotos se bajan según los paquetes guardados (`1ddebb8a`, `35679383`; este último también arregla `storedDate`, que no leía las fechas con hora y los paquetes nunca figuraban desactualizados). **Falta:** los textos «para Argentina» (181 fichas de fauna) y las fuentes nacionales, al entrar Chile.
- **En curso (punto 15): Chile en Fauna**, por etapas cerradas (commit por etapa). Plan, decisiones y estado en `docs/investigaciones/chile-fauna.md`: retomar en la primera etapa sin marcar. **3b hecha**: 31 fichas nuevas con foto; el escorpión chileno quedó unido a `escorpion-bothriurus` (decisión del dueño, commit «escorpión chileno»). **3c hecha** (textos neutros en el catálogo; hábitat en Chile de las 89 compartidas con fuentes, dudas anotadas en el plan). **4a hecha** (la app: Chile habilitado, mapas sin islas lejanas, textos de región y provincia en es, en y pt). **4b hecha** (trampas con la ley de Chile, `countries.CL`). Sigue la **etapa 5**: e2e completa (ya hay una prueba «fauna en Chile») y `FUENTES-DE-DATOS.md`.
- **Para publicar:** después de la release, `cd app && bash scripts/publish-apk.sh`. Las capturas que deja la e2e en `app/test-results/` hay que sacarlas antes.

## Abiertos (lista numerada para elegir)

Verificados contra el código el 2026-12-02. El detalle de cada uno está en `docs/PENDIENTES-HISTORICO.md`: buscalo con `grep -n` por el título entre comillas y leé solo esas líneas.

1. **Banda de pulso: probar la app cerrada.** Con la pantalla apagada anda (2026-12-03). Con la app cerrada se perdía el pulso: ahora lo guarda el lado nativo (`HeartLogPlugin`, `fcb84c79`). Falta probarlo en el Motorola con la JetBlack y hacer una salida real de 20-30 min. La JetBlack no informa el contacto: sin lectura manda 0.
2. **Alertas biológicas** (cianobacterias, bacterias fecales y dengue, publicadas en la 0.141.0). Falta:
   - el **18/12/2026**: FEPAM (RS), con un solo lector del PDF para E. coli y cianobacterias, y verificar que se renueve la capa del IAT;
   - verificar que InfoDengue use Mosqlimate (la clave ya está; falta un log);
   - las subcapas en la pantalla completa;
   - el pedido al Ministerio de Salud;
   - probar los avisos push en un teléfono.

   Detalle: histórico, «Puntos 2 y 2b».
3. **Pruebas en el celular de la 0.138.0** (APK ya instalada): cianobacterias, planificador, Plagas, recordatorios de hidroponía con la app cerrada, fotos con su paquete.
4. **Nudos:**
   - controlar el stash `stash@{0}` (dinámico, mula, cornamusa);
   - silla de bombero sin el proceso riguroso;
   - ocho de dos gazas sin dibujos de pasos;
   - diagonal y frapeo de las ataduras.

   Detalle: «PRIMERA TAREA al reiniciarse».
5. **Geología:** detalle fino de Uruguay, Brasil y Perú publicado en la 0.141.0 (`f762ba66`). Falta Chile (SERNAGEOMIN solo por hojas sueltas, sin servicio) y enviar los pedidos (`~/vikarg-fishing-work/geologia/pedidos.md`). Detalle: «Geología fina fuera de Argentina».

6. **Validar Huerta con INTA/ProHuerta:**
   - 36 plagas con campos sin fuente;
   - polilla de la papa sin ninguna fuente;
   - kcal de 9 cultivos;
   - vigencia de la Res. 204/2024 (langosta).

   Detalle: «Huerta: «Cuánto plantar para comer»».
7. **Nieve de Refugios y Anclajes con un guía argentino.** Los números y la tira de cámara están `sin-confirmar`. Detalle: «Anclajes para el refugio».
8. **Navegación en un celular real:** INA en Rosario o Corrientes, focos de calor, ríos de Uruguay, push de crecida, descarga incremental. Detalle: «Hay que probar en un celular real».
9. **Datos:**
   - umbrales de calor y frío de burro, mula, pato, ganso y pavo, y de calor de llama y alpaca;
   - caza de Mendoza y Formosa;
   - zonas de Tucumán sin coordenadas;
   - fotos de los frutos comestibles.

   Detalle: «Lista de pendientes revisada con el dueño».
10. **Ideas de Navegación:** pronóstico de altura del INA, caudales, `bahias_met.json`, marea del estuario con viento, estación más cercana en la ficha del waypoint. Detalle: «Avance de Navegación».
11. **Reloj Redmi Watch 5 Lite por Health Connect.** Datos ya guardados, no en vivo. Detalle: «Idea (2026-12-02, consulta del dueño».
12. **Radio AM/FM (0.142.0):** falta probar ▶ en la APK con la pantalla apagada y en Brasil, y «Abrir la radio» en un teléfono con app de radio. SDR: solo cuando el dueño lo traiga. Detalle: `docs/investigaciones/radio-fm.md`.
13. **Celular a celular sin señal:** análisis hecho (`docs/investigaciones/celular-a-celular.md`). La **etapa 0** (prueba de campo de Nearby, `a24ca794`) **espera a que el dueño tenga un segundo teléfono** (él avisa). Está en Ajustes → 7 toques en la versión. Después vienen las etapas 1-4 (~80-110 h) y la decisión de licencia de LoRa.
14. **Lo decide el dueño o un tercero:**
    - correos de permiso sin enviar;
    - copia comercial (`VITE_COMMERCIAL=1`) nunca probada;
    - abogado;
    - texto en español de las releases.

    Detalle: «Sin hacer / ideas abiertas», «Riesgos que decidir».
15. **Cobertura por país** (relevado el 2026-12-03, `docs/investigaciones/cobertura-por-pais.md`). **Arreglado el mismo día:** claves de Brasil, aviso del clima por país, llamadas con los números del país (plantas, hongos, fauna, fuego, cianobacterias), push neutros y créditos. **Falta:** `update-data.sh` no regenera Brasil; fuego por país (normas, temporadas y leñas por ecorregión); catálogo común de especies (hecho para fauna; falta pesca, plantas y hongos); Chile como primer país de contenido.
16. **Capa de ozono en el mapa del clima** (pedido del dueño, 2026-12-04): ver si hay una fuente abierta del agujero de ozono (columna total o índice UV) para sumarla como capa. Sin investigar. Detalle: «Capa de ozono en el mapa del clima».

## Cómo mantener este archivo

- Al terminar un pendiente, sacalo de la lista y anotá en el RELEVO una línea con el commit. El detalle largo (archivos, datos, fuentes, decisiones) va **al principio del histórico**, no acá.
- Un pendiente nuevo es **una línea** acá, con su detalle en el histórico.
- El RELEVO es corto: qué se publicó, qué quedó a medias y qué agentes dejaron archivos.
