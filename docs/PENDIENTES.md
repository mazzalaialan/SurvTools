# Pendientes de VikArg

> **Para arrancar una sesión se lee solo este archivo y `git log --oneline -15`.** No se lee el histórico ni se verifica cada pendiente contra el código: se verifica **solo el que elija el dueño**, cuando se empieza a trabajar en él. Este archivo tiene que quedar **por debajo de ~8 KB** (unos 2.500 tokens). El porqué y las cuentas están en `docs/COLABORAR.md` §9.

## RELEVO (2026-12-06, 0.149.0)

- **Publicada la 0.149.0** (`0ab8c6f4`), con APK: https://github.com/mazzalaialan/SurvTools/releases/download/v0.149.0/VikArg-0.149.0.apk (local: `app/release/VikArg-0.149.0.apk`). Sin aviso. Entró: sismos por magnitud, ozono y UV en toda América del Sur con el gráfico del agujero visto desde el polo, buscador del mapa (a) y calles y cruces por provincia (a2).
- **Producción (0.149.0):** sana, 0 reinicios; `cyano-pba` caída (ajena). Calles: se copiaron a mano a `~/vikarg/deploy/data-packs` los 42 archivos de la corrida del 2026-12-06 (después los renueva la corrida mensual). **Falta mirar:** `/api/ozone` todavía sin corrida de CAMS (sin `polar` en los días); `trails-AR/CL.json` no están en `data-packs` hasta la primera corrida de `update-maps.sh` + `update-data.sh` (la app usa los que trae).
- **Falta verlo en el celular:** buscador del mapa, calles (Buenos Aires, 13 MB) y ozono. A mejorar en calles: a veces la localidad es un lugar menor (un condominio).
- **Farmacias de turno (22), sin publicar** (`docs/investigaciones/farmacias-de-turno.md`): sin conexión **Rosario** (`tools/pharmacy-duty`, renovar con el turnero 2027) y **Hurlingham** (ciclo deducido de julio, aviso de confirmar por teléfono); 24 h de OSM; bandera para reportar errores a OSM. APK instalada en el Motorola el 2026-12-06. **CABA:** falta la planilla de turnos de la Nación; pedida el 2026-12-06 al Colegio de Capital y por la Ley 27.275 (plazo ~2026-12-29). Los otros pedidos (MINSAL, Rosario, Salta, Mendoza) siguen sin enviar (`pedidos-farmacias.md`; borradores a Gmail con `tools/mail/drafts.mjs`). **Falta:** la e2e completa antes de publicar.
- **Zonas peligrosas (18), etapa 0 hecha, sin publicar:** capa «Delitos» del mapa con CABA en hexágonos de ~500 m (BA Data, CC BY, 2023-2025), dos grupos (violentos / en la calle), solo las zonas con 2 veces el promedio por km² o más; viene con los datos de Argentina (16 KB). Capa aparte «Barrios populares» en rojo, un paquete por país: AR (RENABAP, BA Data y OSM con Fuerte Apache y Carlos Gardel), CL (campamentos MINVU) y UY (asentamientos MVOT). Decisión y etapas en `docs/investigaciones/zonas-peligrosas.md`. **Falta:** verla en el celular; la e2e completa antes de publicar.
- **Guardia pausada** (pedido del dueño): `.claude/hooks/guardia.pausada` (local); borrarlo la reactiva.
- **Para publicar:** después de la release, `cd app && bash scripts/publish-apk.sh` (el último commit tiene que ser «Versión X»). Sacar antes las capturas de `app/e2e-results/`.

## Abiertos (lista numerada para elegir)

Verificados contra el código el 2026-12-02. El detalle de cada uno está en `docs/PENDIENTES-HISTORICO.md`: buscalo con `grep -n` por el título entre comillas y leé solo esas líneas.

1. **Banda de pulso: probar la app cerrada.** Con la pantalla apagada anda (2026-12-03). Con la app cerrada se perdía el pulso: ahora lo guarda el lado nativo (`HeartLogPlugin`, `fcb84c79`). Falta probarlo en el Motorola con la JetBlack y hacer una salida real de 20-30 min. La JetBlack no informa el contacto: sin lectura manda 0.
2. **Alertas biológicas** (cianobacterias, bacterias fecales y dengue, 0.141.0). Falta: el **18/12/2026**, FEPAM (RS) con un solo lector del PDF para E. coli y cianobacterias, y ver que se renueve la capa del IAT; un log de que InfoDengue usa Mosqlimate; subcapas en la pantalla completa; pedido al Ministerio de Salud; push en un teléfono. Detalle: histórico, «Puntos 2 y 2b».
3. **Pruebas en el celular de la 0.138.0** (APK ya instalada): pasos del resumen de entrenamiento (0.146.0) en una caminata, cianobacterias, planificador, Plagas, recordatorios de hidroponía con la app cerrada, fotos con su paquete.
4. **Nudos:** controlar el stash `stash@{0}` (dinámico, mula, cornamusa); silla de bombero sin el proceso riguroso; ocho de dos gazas sin dibujos de pasos; diagonal y frapeo de las ataduras. Detalle: «PRIMERA TAREA al reiniciarse».
5. **Geología:** detalle fino de Uruguay, Brasil y Perú publicado en la 0.141.0 (`f762ba66`). Falta Chile (SERNAGEOMIN solo por hojas sueltas, sin servicio) y enviar los pedidos (`~/vikarg-fishing-work/geologia/pedidos.md`). Detalle: «Geología fina fuera de Argentina».

6. **Validar Huerta con INTA/ProHuerta:** 36 plagas con campos sin fuente, polilla de la papa sin fuente, kcal de 9 cultivos, vigencia de la Res. 204/2024 (langosta). Detalle: «Huerta: «Cuánto plantar para comer»».
7. **Nieve de Refugios y Anclajes con un guía argentino.** Los números y la tira de cámara están `sin-confirmar`. Detalle: «Anclajes para el refugio».
8. **Navegación en un celular real:** INA en Rosario o Corrientes, focos de calor, ríos de Uruguay, push de crecida, descarga incremental. Detalle: «Hay que probar en un celular real».
9. **Datos:** umbrales de calor y frío de burro, mula, pato, ganso y pavo (y de calor de llama y alpaca); caza de Mendoza y Formosa; zonas de Tucumán sin coordenadas; fotos de los frutos comestibles. Detalle: «Lista de pendientes revisada con el dueño».
10. **Ideas de Navegación:** pronóstico de altura del INA, caudales, marea del estuario con viento y estación más cercana en el waypoint. Detalle: «Avance de Navegación».
11. **Reloj Redmi Watch 5 Lite por Health Connect.** Datos ya guardados, no en vivo. Detalle: «Idea (2026-12-02, consulta del dueño».
12. **Radio AM/FM (0.142.0):** falta probar ▶ en la APK con la pantalla apagada y en Brasil, y «Abrir la radio» en un teléfono con app de radio. SDR: solo cuando el dueño lo traiga. Detalle: `docs/investigaciones/radio-fm.md`.
13. **Celular a celular sin señal:** análisis hecho (`docs/investigaciones/celular-a-celular.md`). La **etapa 0** (prueba de campo de Nearby, `a24ca794`) **espera a que el dueño tenga un segundo teléfono** (él avisa). Está en Ajustes → 7 toques en la versión. Después vienen las etapas 1-4 (~80-110 h) y la decisión de licencia de LoRa.
14. **Lo decide el dueño o un tercero:** correos de permiso sin enviar; copia comercial (`VITE_COMMERCIAL=1`) nunca probada; abogado; texto en español de las releases. Detalle: «Sin hacer / ideas abiertas», «Riesgos que decidir».
15. **Cobertura por país** (`docs/investigaciones/cobertura-por-pais.md`). Hecho: Brasil en `update-data.sh`, fuego por país, catálogo común de especies y Chile en Fauna, Pesca, Plantas y Hongos. **Falta:** lo anotado en el RELEVO.
16. **Ozono y UV** (`docs/investigaciones/ozono.md`): publicado en la 0.148.0 (CAMS). Falta: verlo en el celular, confirmar la redacción del crédito de Copernicus y, opcional, el aviso push (etapa 5).
17. **Alertas nuevas por waypoint** (`docs/investigaciones/alertas-nuevas.md`, decisión del dueño del 2026-12-06): **etapas 1 (tsunami, PTWC) y 2 (tormentas solares, SWPC) publicadas en la 0.148.0** (falta mostrar el boletín de tsunami vigente en el mapa). Siguen humo (HMS), crecida (Open-Meteo Flood) y calidad del aire. Sismos y volcanes ya se avisan.
18. **Zonas peligrosas** (`docs/investigaciones/zonas-peligrosas.md`): etapa 0 (CABA en hexágonos) hecha. Siguen la 1 (Argentina por departamento, SNIC), 2 (Uruguay), 3 (Rio de Janeiro), 4 (Chile, falta el CEAD) y los pedidos formales (PBA, SINESP, Perú, PY, BO). Solo datos agregados.
19. **Senderos en el mapa sin conexión** (`docs/investigaciones/senderos.md`): **etapa 1 publicada en la 0.148.0** (Argentina y Chile desde OSM, capa y ficha). Falta: los demás países, verlo en el celular con datos reales y, si el dueño quiere, el pedido formal a la APN por sus tracks.
20. **Buscador en el mapa sin conexión**: etapas (a) y (a2, calles y cruces de AR y CL por provincia) hechas. Sigue (b): cerros, lagos, glaciares y pasos. Detalle: «Buscador del mapa: medidas».
21. **Propagación de HF por banda** (pedido del dueño, 2026-12-06; sin analizar): qué bandas abren y cuándo (MUF/foF2, absorción D-RAP, flujo solar F10.7, Kp). Fuentes a revisar: SWPC (ya usado en la tarjeta de clima espacial), ionosondas GIRO/KC2G y modelos tipo VOACAP, con licencia. Iría en Radio, junto a la tarjeta de clima espacial.
22. **Farmacias de turno**: etapas 0-2 hechas (ver RELEVO). Siguen la 3 (Mendoza, Santa Fe, Salta, Tucumán), la 4 (listas «solo hoy») y la 5 (capa del mapa), según elija el dueño.

## Cómo mantener este archivo

- Al terminar un pendiente, sacalo de la lista y anotá en el RELEVO una línea con el commit. El detalle largo (archivos, datos, fuentes, decisiones) va **al principio del histórico**, no acá.
- Un pendiente nuevo es **una línea** acá, con su detalle en el histórico.
- El RELEVO es corto: qué se publicó, qué quedó a medias y qué agentes dejaron archivos.
