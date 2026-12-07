# Pendientes de VikArg

> **Para arrancar una sesión se lee solo este archivo y `git log --oneline -15`.** No se lee el histórico ni se verifica cada pendiente contra el código: se verifica **solo el que elija el dueño**, cuando se empieza a trabajar en él. Este archivo tiene que quedar **por debajo de ~8 KB** (unos 2.500 tokens). El porqué y las cuentas están en `docs/COLABORAR.md` §9.

## RELEVO (2026-12-07, 0.152.0)

- **Alertas nuevas, etapa 3 (crecida, GloFAS por Open-Meteo Flood): hecha, sin publicar** (commit «Alertas nuevas, etapa 3»). Aviso push desde la crecida de 5 años en los lugares sin estación del INA o la ANA cerca; tabla nueva `flood_points` (migración 17, probada con una copia de producción); `COMMERCIAL=1` la apaga. **El humo del HMS no sirve** (solo cubre América del Norte): propuesta, avisar humo con el PM2.5 de CAMS en la etapa de calidad del aire; lo decide el dueño.
- **⚠ `docs/SERVIDOR.md` perdió ~300 líneas en `3c2e4bf9`** (avisos, seguridad, mudanza, FCM, tsunami, SWPC, Open-Meteo propio…), al parecer sin querer: recuperarlas de `3c2e4bf9^` en una sesión aparte.
- **Publicada la 0.152.0** (`5568227e`): pasos oficiales de todas las fronteras en el buscador y estado en vivo de los de Argentina (`GET /api/passes/status`). Release, APK (instalada) y producción actualizadas.
- **Falta verlo en el celular:** 0.152.0 (pasos y su estado en vivo), 0.151.0 y 0.150.0 (zonas peligrosas, farmacias, oleaje de Brasil); mirar la corrida mensual de `trails-*`, `geo-*`, `streets-*` y `passes-AR.json`.
- **Respaldo a Google Drive:** `server/src/backup/backup.sh` (cron diario a las 3, clave en `~/.config/vikarg-backup/restic-pass`); primera copia completa y restauración probada el 2026-12-07.
- **País nuevo:** ahora suma senderos, `geo`, calles por región y pasos oficiales: lista en `docs/PAISES-E-IDIOMAS.md` §A.
- **Pedidos en espera:** SOHMA (Uruguay, enviado el 2026-12-07), farmacias de CABA (plazo ~2026-12-29); sin enviar: Marinha de Brasil (`avisos-marinos-brasil.md`) y farmacias (`pedidos-farmacias.md`).
- **Guardia pausada** (pedido del dueño): `.claude/hooks/guardia.pausada` (local); borrarlo la reactiva.
- **Para publicar:** después de la release, `cd app && bash scripts/publish-apk.sh` (el último commit tiene que ser «Versión X»). Antes, sacar `app/test-results/` y `app/e2e-results/` de `app/` (no tiene que haber archivos sin seguimiento).

## Abiertos (lista numerada para elegir)

Verificados contra el código el 2026-12-02. El detalle de cada uno está en `docs/PENDIENTES-HISTORICO.md`: buscalo con `grep -n` por el título entre comillas y leé solo esas líneas.

1. **Banda de pulso: probar la app cerrada.** Con la pantalla apagada anda (2026-12-03). Con la app cerrada se perdía el pulso: ahora lo guarda el lado nativo (`HeartLogPlugin`, `fcb84c79`). Falta probarlo en el Motorola con la JetBlack y hacer una salida real de 20-30 min. La JetBlack no informa el contacto: sin lectura manda 0.
2. **Alertas biológicas** (0.141.0): el **18/12/2026** revisar FEPAM (RS) y que se renueve la capa del IAT; lo demás, en el histórico («Puntos 2 y 2b» y «Sacado de PENDIENTES el 2026-12-07»).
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
13. **Celular a celular sin señal** (`docs/investigaciones/celular-a-celular.md`): la etapa 0 (Nearby, `a24ca794`) **espera un segundo teléfono del dueño** (él avisa). Detalle en el histórico.
14. **Lo decide el dueño o un tercero:** correos de permiso sin enviar; copia comercial (`VITE_COMMERCIAL=1`) nunca probada; abogado; texto en español de las releases. Detalle: «Sin hacer / ideas abiertas», «Riesgos que decidir».
15. **Cobertura por país** (`docs/investigaciones/cobertura-por-pais.md`). Hecho: Brasil en `update-data.sh`, fuego por país, catálogo común de especies y Chile en Fauna, Pesca, Plantas y Hongos. **Falta:** lo anotado en el RELEVO.
16. **Ozono y UV** (`docs/investigaciones/ozono.md`): publicado en la 0.148.0 (CAMS). Falta: verlo en el celular, confirmar la redacción del crédito de Copernicus y, opcional, el aviso push (etapa 5).
17. **Alertas nuevas por waypoint** (`docs/investigaciones/alertas-nuevas.md`): etapas 1 y 2 publicadas (0.148.0), etapa 3 (crecida) hecha sin publicar. Sigue la calidad del aire (con el humo por PM2.5, si el dueño acepta; el HMS no cubre Sudamérica) y, opcional, el boletín de tsunami en el mapa.
18. **Zonas peligrosas** (`docs/investigaciones/zonas-peligrosas.md`): siguen la etapa 1 (Argentina por departamento, SNIC), 2 (Uruguay), 3 (Rio), 4 (Chile) y los pedidos formales. Detalle en el histórico.
19. **Senderos y buscador (puntos 19 y 20):** publicados (0.151.0) y pasos oficiales de todas las fronteras publicados (0.152.0). Falta verlo en el celular; opcional, achicar los senderos de Perú (8,8 MB) y sumar los pasos fluviales de Paraguay con Brasil.
20. *(unido al 19)*
21. **Propagación de HF por banda** (pedido del dueño, 2026-12-06; sin analizar). Iría en Radio. Detalle en el histórico.
22. **Farmacias de turno**: etapas 0-2 hechas (ver RELEVO). Siguen la 3 (Mendoza, Santa Fe, Salta, Tucumán), la 4 (listas «solo hoy») y la 5 (capa del mapa), según elija el dueño.
23. **Granja: sumar apicultura** (pedido del dueño, 2026-12-07; sin analizar). Detalle en el histórico, «Granja: apicultura».
24. **Rutas por calles sin conexión (vehículo):** medido el 2026-11-15 (`tools/route-graph/`, factible por provincia). Actualización espaciada (cada 3-6 meses, por provincia con fecha). Detalle en el histórico, «Rutas por calles sin conexión».

## Cómo mantener este archivo

- Al terminar un pendiente, sacalo de la lista y anotá en el RELEVO una línea con el commit. El detalle largo (archivos, datos, fuentes, decisiones) va **al principio del histórico**, no acá.
- Un pendiente nuevo es **una línea** acá, con su detalle en el histórico.
- El RELEVO es corto: qué se publicó, qué quedó a medias y qué agentes dejaron archivos.
