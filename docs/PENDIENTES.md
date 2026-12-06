# Pendientes de VikArg

> **Para arrancar una sesión se lee solo este archivo y `git log --oneline -15`.** No se lee el histórico ni se verifica cada pendiente contra el código: se verifica **solo el que elija el dueño**, cuando se empieza a trabajar en él. Este archivo tiene que quedar **por debajo de ~8 KB** (unos 2.500 tokens). El porqué y las cuentas están en `docs/COLABORAR.md` §9.

## RELEVO (2026-12-05, 0.147.0)

- **Publicada la 0.147.0** (`fb0bffc2`), con APK: https://github.com/mazzalaialan/SurvTools/releases/download/v0.147.0/VikArg-0.147.0.apk. Pruebas: app 1388, e2e 208. Producción sana (solo `cyano-pba` caída desde antes). Sin aviso. Entró: orden de herramientas, Chile en Hongos, Pesca de Chile (aguas, AMERB, caletas, fotos) y lo de Fauna de Chile. **Guardia pausada** (pedido del dueño): `.claude/hooks/guardia.pausada` (local); borrarlo la reactiva.
- **Entró en la 0.145.0:** Chile en Fauna, salud, fuego y datos del servidor por país, especies compartidas y el arreglo del IAT. **Falta:** temporadas de fuego de Brasil, SERFOR/SERNANP, el teléfono de RETOXBOL, los nombres bolivianos de las serpientes y la fuente del CNTox.
- **Pasos en el resumen de la sesión** (`80201062`, publicado en la 0.146.0; pedido del dueño tras una caminata): al terminar un entrenamiento ahora se ven los pasos, la cadencia media y el largo del paso. Instalada en el Motorola como APK 0.145.0+1. **Falta:** que el dueño lo confirme con una caminata; el podómetro no anda en iPhone ni en la web.
- **Ozono (punto 16), etapa 2a hecha** (`d7d87ba1`, sin publicar): el servidor baja CAMS y sirve `/api/ozone` (imágenes de ozono y UV por día y dato por punto); probado con la cuenta real (42 s, 2,3 MB). **Sigue la 2b:** la capa en el mapa del clima de la app. Alertas nuevas (punto 17): `docs/investigaciones/alertas-nuevas.md`.
- **Chile** (planes en `docs/investigaciones/chile-*.md`). Pesca y Plantas, en la 0.146.0; en la 0.147.0: Hongos completo; Pesca con 19 de 21 aguas, la costa, las AMERB, áreas protegidas y caletas; Fauna con caiquén/canquén, Ñuble y vedas locales; 7 peces más con foto y 7 fotos mejores (iNaturalist CC BY-NC: en una copia paga va la libre anterior, `commercialPhotos`). **Falta:** lago Juncos y río García (pedidos a Sernapesca), 7 peces sin foto (pedidos en `chile-pesca.md` §9), SAMU 131 sin fuente oficial legible, Geología. Pruebas: app 1388, e2e 208 (2026-12-05, después de las fotos y el orden de herramientas).
- **Para publicar:** después de la release, `cd app && bash scripts/publish-apk.sh` (exige que el último commit sea «Versión X»: no commitear encima mientras se publica). Las capturas que deja la e2e en `app/test-results/` hay que sacarlas antes.

## Abiertos (lista numerada para elegir)

Verificados contra el código el 2026-12-02. El detalle de cada uno está en `docs/PENDIENTES-HISTORICO.md`: buscalo con `grep -n` por el título entre comillas y leé solo esas líneas.

1. **Banda de pulso: probar la app cerrada.** Con la pantalla apagada anda (2026-12-03). Con la app cerrada se perdía el pulso: ahora lo guarda el lado nativo (`HeartLogPlugin`, `fcb84c79`). Falta probarlo en el Motorola con la JetBlack y hacer una salida real de 20-30 min. La JetBlack no informa el contacto: sin lectura manda 0.
2. **Alertas biológicas** (cianobacterias, bacterias fecales y dengue, 0.141.0). Falta: el **18/12/2026**, FEPAM (RS) con un solo lector del PDF para E. coli y cianobacterias, y ver que se renueve la capa del IAT; un log de que InfoDengue usa Mosqlimate; subcapas en la pantalla completa; pedido al Ministerio de Salud; push en un teléfono. Detalle: histórico, «Puntos 2 y 2b».
3. **Pruebas en el celular de la 0.138.0** (APK ya instalada): cianobacterias, planificador, Plagas, recordatorios de hidroponía con la app cerrada, fotos con su paquete.
4. **Nudos:** controlar el stash `stash@{0}` (dinámico, mula, cornamusa); silla de bombero sin el proceso riguroso; ocho de dos gazas sin dibujos de pasos; diagonal y frapeo de las ataduras. Detalle: «PRIMERA TAREA al reiniciarse».
5. **Geología:** detalle fino de Uruguay, Brasil y Perú publicado en la 0.141.0 (`f762ba66`). Falta Chile (SERNAGEOMIN solo por hojas sueltas, sin servicio) y enviar los pedidos (`~/vikarg-fishing-work/geologia/pedidos.md`). Detalle: «Geología fina fuera de Argentina».

6. **Validar Huerta con INTA/ProHuerta:** 36 plagas con campos sin fuente, polilla de la papa sin fuente, kcal de 9 cultivos, vigencia de la Res. 204/2024 (langosta). Detalle: «Huerta: «Cuánto plantar para comer»».
7. **Nieve de Refugios y Anclajes con un guía argentino.** Los números y la tira de cámara están `sin-confirmar`. Detalle: «Anclajes para el refugio».
8. **Navegación en un celular real:** INA en Rosario o Corrientes, focos de calor, ríos de Uruguay, push de crecida, descarga incremental. Detalle: «Hay que probar en un celular real».
9. **Datos:** umbrales de calor y frío de burro, mula, pato, ganso y pavo (y de calor de llama y alpaca); caza de Mendoza y Formosa; zonas de Tucumán sin coordenadas; fotos de los frutos comestibles. Detalle: «Lista de pendientes revisada con el dueño».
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
15. **Cobertura por país** (`docs/investigaciones/cobertura-por-pais.md`). Hecho: Brasil en `update-data.sh`, fuego por país, catálogo común de especies y Chile en Fauna, Pesca, Plantas y Hongos. **Falta:** lo anotado en el RELEVO.
16. **Capa de ozono e índice UV en el mapa del clima** (`docs/investigaciones/ozono.md`). **El dueño eligió CAMS** (2026-12-04). `CAMS_ADS_KEY` en `deploy/.env`; **falta copiarlo a `~/vikarg/deploy/.env` al publicar**. Servidor hecho (`d7d87ba1`); falta la capa en la app (2b).
17. **Alertas nuevas para revisar con el dueño** (`docs/investigaciones/alertas-nuevas.md`, 2026-12-04): tsunami de PTWC, clima espacial de SWPC, humo del HMS, crecida de Open-Meteo Flood, FWI de GWIS, sismos del IGP, calidad del aire de Open-Meteo, ANMAT, ver el calor extremo de la CAP del SMN; pedidos a VAAC, SMN, SNMF, SENAPRED y SHOA.
18. **Mapa de zonas peligrosas: seguridad urbana** (pedido del dueño, 2026-12-05; sin investigar): delitos por zona con datos oficiales abiertos y agregados (por ejemplo, el mapa del delito de BA Data y el SNIC en Argentina, el CEAD en Chile), con fuente, licencia y fecha. Decidir si va como mapa propio o como capa en Orientación. Nada de reportes de usuarios ni puntos que señalen a personas o domicilios.

## Cómo mantener este archivo

- Al terminar un pendiente, sacalo de la lista y anotá en el RELEVO una línea con el commit. El detalle largo (archivos, datos, fuentes, decisiones) va **al principio del histórico**, no acá.
- Un pendiente nuevo es **una línea** acá, con su detalle en el histórico.
- El RELEVO es corto: qué se publicó, qué quedó a medias y qué agentes dejaron archivos.
