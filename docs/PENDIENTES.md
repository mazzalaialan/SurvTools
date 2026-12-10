# Pendientes de VikArg

> **Para arrancar una sesión se lee solo este archivo y `git log --oneline -15`.** No se lee el histórico ni se verifica cada pendiente contra el código: se verifica **solo el que elija el dueño**, cuando se empieza a trabajar en él. Este archivo tiene que quedar **por debajo de ~8 KB** (unos 2.500 tokens). El porqué y las cuentas están en `docs/COLABORAR.md` §9.

## RELEVO (2026-12-09, 0.161.0)

- **Publicada la 0.162.0** (`dbbd6e12`, APK: https://github.com/mazzalaialan/SurvTools/releases/download/v0.162.0/VikArg-0.162.0.apk): restaurar sumando (fichas médicas juntas), ficha médica en el celular (Deshacer, llamar grande en bloqueo, textos viejos en filas), zonas de backup con «Volver a bajar» y aviso de descarga, «Reemplazar todo» conserva la cuenta de avisos. Servidor sin cambios: producción sigue en la imagen de la 0.161.0 (no hacía falta desplegar).

- **Punto 27:** suelo en producción (v0.156.0/0.157.0; barranca ↑194 m, GPS 95). **C1 a C4 publicadas en la 0.158.0** (`d2365c59`, APK incluida): altura del suelo por punto guardada (`Track.ground`) para perfil, mín/máx, línea de tiempo y seguimiento; importados sin altura, rutas y senderos la toman solos («Recalcular con el suelo» en los que traen altura); el altímetro muestra y calibra con el suelo; el relieve del mapa en z12 sale del suelo. Falta verlo en el celular.
- **Balanza (punto 26):** etapas 1, 2 (guarda sola, probada con la app cerrada) y 3 (composición estimada) publicadas en la 0.159.0 (APK incluida). Peso y altura de Entrenamiento van a la ficha «Yo» y la crean si falta (`9349d416`). Falta ver la composición en el celular con una pesada nueva.
- **Punto 29 (vehículo a pie):** etapas 1 a 3 publicadas en GitHub en la **0.160.0** (`cfcb56ff`, APK incluida; e2e completa 230 OK). Producción desplegada (healthy, sin reinicios; al arrancar, gdacs no dio timeout y OAVV falló una vez con «fetch failed»). Falta probar en el Motorola (pantalla apagada, colectivo real). La falla del CI de la 0.159.0 era el primer «Versión 0.159.0» (`f5e8d468`, claves de pt), ya arreglado en `5080f086`.
- **Punto 25, etapa 4 (0.161.0):** «Mañana en casa» en el resumen del día: rol «Casa» del waypoint (uno solo), el lado nativo baja mínima, máxima y alertas a la hora del aviso (`HomeForecast.java`; servidor propio y Open-Meteo; sin red, el último pronóstico de Clima). En GitHub (`266ea064`, sin versión nueva) y **servidor desplegado** (healthy, sin reinicios; `/api/alerts/at` y `/api/om` responden). APK de prueba instalada en el Motorola. Falta probarlo ahí («Probar en 1 minuto», con y sin red).
- **Borrar todos mis datos de este teléfono** (pedido del dueño, 2026-12-09, 0.161.0): botón en Ajustes › Eliminar mi cuenta (`WipeDevice.tsx`, `core/security/wipeDevice.ts`, plugin `AppDataPlugin.java`). Borra antes la cuenta del servidor (sin conexión ofrece «Borrar igual»); en la APK, sin conservar descargas, es el «Borrar datos» de Android. Opciones: conservar paquetes, libros, fotos y voces; borrar Documentos/VikArg. e2e en `account.spec.ts`. Falta probarlo en el Motorola.
- **Restaurar sumando** (pedido del dueño, 2026-12-09, 0.162.0): en Ajustes › Backup, «Sumar a lo que tengo» (por defecto) o «Reemplazar todo». Sumar (`mergeBackup` en `backup.ts`) agrega lo que falta, deja la versión más nueva por `updatedAt`, no aplica borrados del backup y no toca ajustes, contraseña ni archivos que ya están; re-cifra con la clave de acá. Fichas médicas de la misma persona (mismo id, las dos «Yo», o tipo y nombre) se juntan campo por campo (`mergeProfiles.ts`): lo vacío se completa, alergias/enfermedades/notas distintas quedan las dos, listas sin repetir, la foto pasa si acá no había. Pruebas en `backup.test.ts`, `mergeProfiles.test.ts` y `backup.spec.ts`.
- **Ficha médica en el celular** (`df6e1d29`, 0.162.0): el médico y el contacto de emergencia ya no se aplastan ni se enciman (revisión UX, probado en el Motorola). Después (`f60fd079`): «Deshacer» al quitar médico o contacto, botones de llamar grandes en la pantalla de bloqueo, textos viejos de médico/contacto partidos en filas (también al sumar), y «Volver a bajar» para zonas de mapa que vinieron de un backup (no se podían editar ni recargar). e2e completa: 231 OK + 1 que se colgó al abrir y pasó al repetirla. Falta verlo en el Motorola.
- **Falta probar:** a las 00, que se cierre el día (historial `days`). `gdacs` da timeout en cada reinicio de producción (0.157.0, 0.158.0 y 0.159.0; desde el host gdacs.org tarda ~5 s): mirar si el plazo del servidor es corto.
- **`cyano-pba` caída en el origen** (revisado el 2026-12-07): desde el 2026-12-05 el CSV y el visor dan 404 en el sitio del organismo (sin bloqueo ni cambio de formato, sin dirección nueva). El código no cambia: se sirve lo último (26/11) y vuelve solo. Detalle en `FUENTES-DE-DATOS.md`.
- **Pedidos en espera:** SOHMA (Uruguay, enviado el 2026-12-07), farmacias de CABA (plazo ~2026-12-29); sin enviar: Marinha de Brasil (`avisos-marinos-brasil.md`) y farmacias (`pedidos-farmacias.md`).
- **Guardia pausada** (pedido del dueño): `.claude/hooks/guardia.pausada` (local); borrarlo la reactiva.
- **Para publicar:** después de la release, `cd app && bash scripts/publish-apk.sh` (el último commit tiene que ser «Versión X»). Antes, sacar `app/test-results/` y `app/e2e-results/` de `app/` (no tiene que haber archivos sin seguimiento).

## Abiertos (lista numerada para elegir)

Verificados contra el código el 2026-12-02. El detalle de cada uno está en `docs/PENDIENTES-HISTORICO.md`: buscalo con `grep -n` por el título entre comillas y leé solo esas líneas.

1. **Banda de pulso: probar la app cerrada.** Con la pantalla apagada anda (2026-12-03). Con la app cerrada se perdía el pulso: ahora lo guarda el lado nativo (`HeartLogPlugin`, `fcb84c79`). Falta probarlo en el Motorola con la JetBlack y hacer una salida real de 20-30 min. La JetBlack no informa el contacto: sin lectura manda 0.
2. **Alertas biológicas** (0.141.0): `cyano-pba` revisada el 2026-12-07 (caída en el origen, ver RELEVO). El **18/12/2026** revisar FEPAM (RS) y que se renueve la capa del IAT; lo demás, en el histórico («Puntos 2 y 2b» y «Sacado de PENDIENTES el 2026-12-07»).
3. **Pruebas en el celular de la 0.138.0** (APK ya instalada): pasos del resumen de entrenamiento (0.146.0) en una caminata, cianobacterias, planificador, Plagas, recordatorios de hidroponía con la app cerrada, fotos con su paquete.
4. **Nudos:** controlar el stash `stash@{0}` (dinámico, mula, cornamusa); silla de bombero sin el proceso riguroso; ocho de dos gazas sin dibujos de pasos; diagonal y frapeo de las ataduras. Detalle: «PRIMERA TAREA al reiniciarse».
5. **Geología:** detalle fino de Uruguay, Brasil y Perú publicado en la 0.141.0 (`f762ba66`). Falta Chile (SERNAGEOMIN solo por hojas sueltas, sin servicio) y enviar los pedidos (`~/vikarg-fishing-work/geologia/pedidos.md`). Detalle: «Geología fina fuera de Argentina».

6. **Validar Huerta con INTA/ProHuerta:** 36 plagas con campos sin fuente, polilla de la papa sin fuente, kcal de 9 cultivos, vigencia de la Res. 204/2024 (langosta). Detalle: «Huerta: «Cuánto plantar para comer»».
7. **Nieve de Refugios y Anclajes con un guía argentino.** Los números y la tira de cámara están `sin-confirmar`. Detalle: «Anclajes para el refugio».
8. **Navegación en un celular real:** INA en Rosario o Corrientes, focos de calor, ríos de Uruguay, push de crecida, descarga incremental. Detalle: «Hay que probar en un celular real».
9. **Datos:** umbrales de calor y frío de burro, mula, pato, ganso y pavo (y de calor de llama y alpaca); caza de Mendoza y Formosa; zonas de Tucumán sin coordenadas; fotos de los frutos comestibles. Detalle: «Lista de pendientes revisada con el dueño».
10. **Ideas de Navegación:** pronóstico de altura del INA, caudales, marea del estuario con viento y estación más cercana en el waypoint. Detalle: «Avance de Navegación».
11. **Reloj por Health Connect:** etapas 1, 2 y 3 (sueño) hechas (2026-12-07). Falta probar «Traer del reloj» con una salida grabada con teléfono y reloj a la vez. Detalle: «Reloj por Health Connect».
12. **Radio AM/FM (0.142.0):** falta probar ▶ en la APK con la pantalla apagada y en Brasil, y «Abrir la radio» en un teléfono con app de radio. SDR: solo cuando el dueño lo traiga. Detalle: `docs/investigaciones/radio-fm.md`.
13. **Celular a celular sin señal** (`docs/investigaciones/celular-a-celular.md`): la etapa 0 (Nearby, `a24ca794`) **espera un segundo teléfono del dueño** (él avisa). Detalle en el histórico.
14. **Lo decide el dueño o un tercero:** correos de permiso sin enviar; copia comercial (`VITE_COMMERCIAL=1`) nunca probada; abogado; texto en español de las releases. Detalle: «Sin hacer / ideas abiertas», «Riesgos que decidir».
15. **Cobertura por país** (`docs/investigaciones/cobertura-por-pais.md`). Hecho: Brasil en `update-data.sh`, fuego por país, catálogo común de especies y Chile en Fauna, Pesca, Plantas y Hongos. **Falta:** lo anotado en el RELEVO.
16. **Ozono y UV** (`docs/investigaciones/ozono.md`): publicado en la 0.148.0 (CAMS). Falta: verlo en el celular, confirmar la redacción del crédito de Copernicus y, opcional, el aviso push (etapa 5).
17. **Alertas nuevas por waypoint** (`docs/investigaciones/alertas-nuevas.md`): etapas 1 y 2 publicadas (0.148.0); 3 (crecida), 4 (aire y humo) y 5 (tsunami en el mapa) publicadas (0.153.0). Falta verlas en el celular.
18. **Zonas peligrosas** (`docs/investigaciones/zonas-peligrosas.md`): siguen la etapa 1 (Argentina por departamento, SNIC), 2 (Uruguay), 3 (Rio), 4 (Chile) y los pedidos formales. Detalle en el histórico.
19. **Senderos y buscador (puntos 19 y 20):** publicados (0.151.0) y pasos oficiales de todas las fronteras publicados (0.152.0). Falta verlo en el celular; opcional, achicar los senderos de Perú (8,8 MB) y sumar los pasos fluviales de Paraguay con Brasil.
20. *(unido al 19)*
21. **Propagación de HF por banda** (pedido del dueño, 2026-12-06; sin analizar). Iría en Radio. Detalle en el histórico.
22. **Farmacias de turno**: etapas 0-2 hechas (ver RELEVO). Siguen la 3 (Mendoza, Santa Fe, Salta, Tucumán), la 4 (listas «solo hoy») y la 5 (capa del mapa), según elija el dueño.
23. **Granja: sumar apicultura** (pedido del dueño, 2026-12-07; sin analizar). Detalle en el histórico, «Granja: apicultura».
25. **Resumen del día con pasos:** etapas 1 a 4 hechas; la 4 («Mañana en casa») sin publicar y sin probar en el Motorola. Detalle en el histórico, «Resumen del día».
26. **Balanza Xiaomi por Bluetooth:** etapas 1 a 3 publicadas (0.159.0); la 3 (composición) falta verla en el celular. Detalle en el histórico, «Balanza Xiaomi».
27. **Desnivel con el terreno:** A y B publicadas (v0.156.0/0.157.0). **Etapa C (orden aprobado C1 → C2 → C3):** C1 a C4 publicadas (0.158.0); falta verlas en el celular. Detalle en el histórico, «Etapa C1» a «Etapa C4 hecha».
28. **Línea de tiempo en el mapa** (pedido del dueño, 2026-12-08): etapas T1 a T3 hechas (completo, desde atrás y panorámica 3D con vuelta lenta), sin publicar; la inclinación del mapa queda habilitada siempre. Falta probarlo en el Motorola. Detalle en el histórico, al final de «Desnivel con el terreno».
29. **Detectar vehículo en un entrenamiento a pie** (pedido del dueño, 2026-12-09): etapas aprobadas (1 detección, 2 aviso mientras graba, 3 recortar una sesión guardada, 4 opcional IN_VEHICLE). Etapas 1 a 3 publicadas (0.160.0); falta verlas en el Motorola (pantalla apagada, colectivo real). Detalle en el histórico, «Vehículo durante un entrenamiento».
24. **Rutas por calles sin conexión (vehículo):** medido el 2026-11-15 (`tools/route-graph/`, factible por provincia). Actualización espaciada (cada 3-6 meses, por provincia con fecha). Detalle en el histórico, «Rutas por calles sin conexión».

## Cómo mantener este archivo

- Al terminar un pendiente, sacalo de la lista y anotá en el RELEVO una línea con el commit. El detalle largo (archivos, datos, fuentes, decisiones) va **al principio del histórico**, no acá.
- Un pendiente nuevo es **una línea** acá, con su detalle en el histórico.
- El RELEVO es corto: qué se publicó, qué quedó a medias y qué agentes dejaron archivos.
