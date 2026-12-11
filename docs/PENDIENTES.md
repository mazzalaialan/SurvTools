# Pendientes de VikArg

> **Para arrancar una sesión se lee solo este archivo y `git log --oneline -15`.** No se lee el histórico ni se verifica cada pendiente contra el código: se verifica **solo el que elija el dueño**, cuando se empieza a trabajar en él. Este archivo tiene que quedar **por debajo de ~8 KB** (unos 2.500 tokens). El porqué y las cuentas están en `docs/COLABORAR.md` §9.

## RELEVO (2026-12-10, 0.165.1)

- **Última publicada: 0.165.1** (`ec668c33`, APK en el Motorola, servidor desplegado y healthy): farmacias de turno del oeste ubicadas con Georef (124 de 134), Bahía Blanca sin conexión e histórico diario «solo hoy» (`server/src/pharmacy/history.ts`; Moreno da HTTP 500). En local, sin subir: PENDIENTES, pedido a Merlo y `tools/mail/read.mjs` (baja en solo lectura los correos de un remitente; lo corre el dueño, como `drafts.mjs`).
- **Tucumán sin conexión** (punto 22, etapa 3, sin publicar): 22 localidades con ciclo propio sacadas del sitio de COFATUC (60 días comprobados); algo más de la mitad ubicadas (Georef no tiene la numeración de Tucumán). Arreglo de paso: las direcciones que empiezan con número («24 de Septiembre 1050») ya no se cortan.
- **Farmacias «solo hoy» con conexión** (punto 22, etapa 4, sin publicar): el servidor arma la lista del día de La Plata, Mar del Plata y Berazategui desde la página que ya guarda el histórico y la sirve en `GET /api/pharmacy/today`; la app la guarda y sin conexión la muestra solo durante su turno. **Al publicar, desplegar el servidor.**
- **Sigue la etapa 5 del punto 22** (capa «Farmacias de turno» en el mapa principal, `MapView`/`MapsPage`; datos: `dutyNow` de todos los calendarios y `loadDutyToday`). Al terminar el lote, correr la e2e completa (las de farmacias ya pasan: `emergency.spec.ts -g "farmacias de turno"`).
- **Farmacias en espera:** filial Morón, Colegio provincial y filial Merlo (2026-12-10, `pedidos-farmacias.md` §7 a §9); CABA por TAD (EX-2026-118636522- -APN-DNPAIP#AAIP, plazo ~2027-01-04). Rosario vence el **2026-12-31**. Hacia el **2027-01-20**, analizar si los grupos del histórico se repiten.
- **Otros pedidos:** SOHMA (Uruguay, 2026-12-07) en espera; sin enviar: Marinha de Brasil (`avisos-marinos-brasil.md`).
- **Servidor:** `gdacs` da timeout en cada reinicio de producción (mirar si el plazo es corto). `cyano-pba` caída en el origen desde el 2026-12-05: se sirve lo del 26/11 y vuelve sola (`FUENTES-DE-DATOS.md`).
- **Guardia pausada:** `.claude/hooks/guardia.pausada` (local); borrarlo la reactiva.
- **Para publicar:** después de la release, `cd app && bash scripts/publish-apk.sh` (el último commit tiene que ser «Versión X»). Antes, sacar `app/test-results/` y `app/e2e-results/` (no tiene que haber archivos sin seguimiento).
- El RELEVO largo anterior (0.158.0 a 0.165.1) está en el histórico, «Sacado de PENDIENTES el 2026-12-10».

## Abiertos (lista numerada para elegir)

Verificados contra el código el 2026-12-02. El detalle está en `docs/PENDIENTES-HISTORICO.md`: buscalo con `grep -n` por el título entre comillas y leé solo esas líneas.

1. **Banda de pulso:** probar con la app cerrada (`HeartLogPlugin`) y una salida real de 20-30 min con la JetBlack.
2. **Alertas biológicas:** el **18/12/2026** revisar FEPAM (RS) y que se renueve la capa del IAT.
3. **Probar en el Motorola lo publicado:** radar (filtro de ecos fijos y lluvia extensa), lluvia estimada con radar, borrar datos del teléfono, restaurar sumando, ficha médica (Deshacer, llamar en bloqueo), a las 00 el cierre del día, y lo de la 0.138.0 (pasos del resumen, cianobacterias, planificador, Plagas, hidroponía, fotos).
4. **Nudos:** stash `stash@{0}`, silla de bombero, ocho de dos gazas, diagonal y frapeo. «PRIMERA TAREA al reiniciarse».
5. **Geología:** falta Chile y enviar los pedidos (`~/vikarg-fishing-work/geologia/pedidos.md`). «Geología fina fuera de Argentina».
6. **Huerta con INTA/ProHuerta:** plagas sin fuente, kcal de 9 cultivos, Res. 204/2024. «Huerta: «Cuánto plantar para comer»».
7. **Nieve de Refugios y Anclajes** con un guía argentino. «Anclajes para el refugio».
8. **Navegación en un celular real:** INA, focos de calor, ríos de Uruguay, push de crecida. «Hay que probar en un celular real».
9. **Datos:** umbrales de animales, caza de Mendoza y Formosa, zonas de Tucumán, fotos de frutos. «Lista de pendientes revisada con el dueño».
10. **Ideas de Navegación:** altura del INA, caudales, marea con viento. «Avance de Navegación».
11. **Reloj por Health Connect:** probar «Traer del reloj» con teléfono y reloj a la vez.
12. **Radio AM/FM:** probar ▶ con la pantalla apagada y «Abrir la radio». SDR solo si lo trae el dueño.
13. **Celular a celular:** espera un segundo teléfono del dueño.
14. **Lo decide el dueño o un tercero:** correos de permiso, copia comercial sin probar, abogado, releases en español. «Riesgos que decidir».
15. **Cobertura por país** (`docs/investigaciones/cobertura-por-pais.md`).
16. **Ozono y UV:** verlo en el celular, crédito de Copernicus, aviso push opcional.
17. **Alertas por waypoint** (etapas 1 a 5): verlas en el celular.
18. **Zonas peligrosas:** etapas 1 a 4 y pedidos (`docs/investigaciones/zonas-peligrosas.md`).
19. **Senderos y pasos de frontera:** verlos en el celular; opcional achicar Perú y pasos fluviales de Paraguay.
21. **Propagación de HF por banda** (sin analizar).
22. **Farmacias de turno:** etapa 3: Tucumán hecho (sin publicar); Mendoza bloqueada (CloudFront, hay que pedirlo), Salta sin calendario de grupos (pedido), Santa Fe solo con OCR mensual (lo decide el dueño). Etapa 4 hecha (sin publicar): La Plata, Mar del Plata y Berazategui con conexión. Sigue la 5 (capa del mapa). Detalle: `farmacias-de-turno.md` §5.
23. **Granja: apicultura** (sin analizar). «Granja: apicultura».
24. **Rutas por calles sin conexión:** factible por provincia (`tools/route-graph/`). «Rutas por calles sin conexión».
25. **«Mañana en casa»:** probar en el Motorola («Probar en 1 minuto», con y sin red). «Resumen del día».
26. **Balanza Xiaomi:** ver la composición con una pesada nueva. «Balanza Xiaomi».
27. **Desnivel con el terreno (C1 a C4):** verlo en el celular. «Etapa C1» a «Etapa C4 hecha».
28. **Línea de tiempo en el mapa:** probar en el Motorola. Al final de «Desnivel con el terreno».
29. **Vehículo en un entrenamiento a pie:** probar con pantalla apagada y en un colectivo real. «Vehículo durante un entrenamiento».

## Cómo mantener este archivo

- Al terminar un pendiente, sacalo de la lista y anotá en el RELEVO una línea con el commit. El detalle largo (archivos, datos, fuentes, decisiones) va **al principio del histórico**, no acá.
- Un pendiente nuevo es **una línea** acá, con su detalle en el histórico.
- El RELEVO es corto: qué se publicó, qué quedó a medias y qué agentes dejaron archivos.
