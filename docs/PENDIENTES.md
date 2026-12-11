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

## Abiertos (lista numerada para elegir)

Cada punto dice qué es y qué falta. Entre comillas, el título para buscar el detalle en `docs/PENDIENTES-HISTORICO.md` con `grep -n` (leé solo esas líneas).

**Probar en el Motorola** (el código ya está; falta verlo andar en un teléfono real):
1. **Banda de pulso (JetBlack):** grabar un entrenamiento, cerrar la app y ver que el pulso se siga guardando; después, una salida real de 20-30 min. Si no hace contacto, la banda manda 0.
3. **Varios ya publicados:** que el radar no borre una lluvia grande, la lluvia estimada con radar, «Borrar todos mis datos», restaurar un backup sumando, ficha médica («Deshacer», llamar desde la pantalla de bloqueo) y que a las 00 se cierre el día. De la 0.138.0: pasos en el resumen, cianobacterias, planificador, Plagas, avisos de hidroponía con la app cerrada y fotos.
8. **Navegación:** altura de ríos del INA (Rosario o Corrientes), focos de calor, ríos de Uruguay, aviso de crecida y descarga parcial. «Hay que probar en un celular real».
11. **Reloj (Health Connect):** grabar una salida con teléfono y reloj a la vez y probar «Traer del reloj».
12. **Radio AM/FM:** que siga sonando con la pantalla apagada y que «Abrir la radio» abra la app de radio del teléfono.
16. **Ozono y UV:** ver la capa del mapa del clima y revisar cómo queda el crédito de Copernicus. Opcional: aviso cuando el UV esté alto.
17. **Alertas por waypoint:** crecida, aire y humo, y tsunami en el mapa.
19. **Senderos y pasos de frontera:** verlos en el mapa y el buscador. Opcional: achicar los senderos de Perú (8,8 MB).
25. **«Mañana en casa»** en el resumen del día: «Probar en 1 minuto», con y sin internet. «Resumen del día».
26. **Balanza Xiaomi:** pesarse y ver la composición (grasa, músculo). «Balanza Xiaomi».
27. **Desnivel con el terreno:** perfil y altímetro con la altura del suelo. «Etapa C1».
28. **Línea de tiempo en el mapa:** reproducir una salida (vista desde atrás y panorámica 3D). Al final de «Desnivel con el terreno».
29. **Vehículo en una caminata:** que avise si subís a un colectivo, con la pantalla apagada. «Vehículo durante un entrenamiento».

**Con fecha o esperando a alguien:**
2. **Alertas biológicas:** el **18/12/2026** revisar que vuelvan las playas de Rio Grande do Sul (FEPAM) y la capa de Paraná (IAT).
13. **Celular a celular sin señal:** espera que consigas un segundo teléfono para probar.
14. **Lo decidís vos o un tercero:** mandar los correos de permiso de datos, probar alguna vez la copia paga (`VITE_COMMERCIAL=1`), consultar al abogado y escribir en español el texto de las versiones en GitHub. «Riesgos que decidir».

**Trabajo por hacer en el código o los datos:**
4. **Nudos:** revisar un trabajo guardado a medias (`git stash`: dinámico, mula, cornamusa), rehacer bien la silla de bombero, dibujar los pasos del ocho de dos gazas y las ataduras diagonal y de frapeo. «PRIMERA TAREA al reiniciarse».
5. **Geología de Chile:** etapa 1 hecha (sin publicar): la base es ahora el 1:1.000.000 oficial de SERNAGEOMIN (con nombre de unidad, edad y tipo de roca). Etapa 2 (pedida): las 103 hojas 1:100.000/1:250.000 ya bajadas en `~/vikarg-fishing-work/geologia/cl-hojas/` (4,1 GB; 96 en `.gdb`, 6 shp+`.mdb`): falta GDAL para leerlas. Falta mandar los pedidos de datos de los otros países (`~/vikarg-fishing-work/geologia/pedidos.md`).
6. **Huerta:** confirmar con INTA/ProHuerta datos sin fuente (36 plagas, polilla de la papa, calorías de 9 cultivos, norma de la langosta).
7. **Refugios y Anclajes en nieve:** que un guía argentino revise los números marcados «sin confirmar».
9. **Datos sueltos:** temperaturas límite de burro, mula, pato, ganso, pavo, llama y alpaca; caza de Mendoza y Formosa; zonas de Tucumán sin ubicar; fotos de frutos comestibles.
10. **Ideas de Navegación:** pronóstico de altura de ríos del INA, caudales y marea del Río de la Plata con viento.
15. **Otros países:** las serpientes peligrosas y las palabras con que se distingue ciudad de campo siguen pensadas para Argentina; faltan obras sociales de BO, PE, PY y BR y la radio pública de Bolivia (`cobertura-por-pais.md`).
18. **Zonas peligrosas:** CABA está; faltan el resto de Argentina por departamento, Uruguay, Rio de Janeiro y Chile (`zonas-peligrosas.md`).
21. **Propagación de HF por banda** en Radio: qué bandas andan a cada hora (sin analizar).
22. **Farmacias de turno:** falta la capa en el mapa principal (etapa 5). Mendoza y Salta esperan un pedido; Santa Fe necesitaría leer una imagen todos los meses (decidís vos).
23. **Apicultura en Granja:** colmenas, revisiones, cosecha de miel y enfermedades (sin analizar). «Granja: apicultura».
24. **Rutas para auto sin internet:** se puede hacer por provincia (`tools/route-graph/`). «Rutas por calles sin conexión».

## Cómo mantener este archivo

- Al terminar un pendiente, sacalo de la lista y anotá en el RELEVO una línea con el commit. El detalle largo (archivos, datos, fuentes, decisiones) va **al principio del histórico**, no acá.
- Un pendiente nuevo es **una línea** acá, con su detalle en el histórico.
- El RELEVO es corto: qué se publicó, qué quedó a medias y qué agentes dejaron archivos.
