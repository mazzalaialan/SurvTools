# Pendientes de VikArg

> **Para arrancar una sesión se lee solo este archivo y `git log --oneline -15`.** No se lee el histórico ni se verifica cada pendiente contra el código: se verifica **solo el que elija el dueño**, cuando se empieza a trabajar en él. Este archivo tiene que quedar **por debajo de ~8 KB** (unos 2.500 tokens). El porqué y las cuentas están en `docs/COLABORAR.md` §9.

## RELEVO (2026-12-11, 0.168.0)

- **Inicio y Emergencia (2026-12-13, en la 0.170.0):** accesos y tarjetas de emergencia en rojo (`4c5125e5`, `9ce1326b`), «Pedir ayuda» en vez de «Emergencia»/«Mi ubicación» (`8b5ac730`), categorías plegables (`eb302d09`) y botón de borrar el orden siempre visible (`497749f0`). Falta la e2e completa antes de publicar.
- **Punto 9 (2026-12-13, en la 0.170.0):** pavo con aviso de calor desde 32 °C (UMN); el resto de la Granja sigue sin umbral con fuente (`8fc25500`). Caza de Mendoza ajustada a la Res. 1307/2019 y al Decreto 1890/05 (`0fc314a5`). Tucumán vuelve a tener departamentos (`2ce22947`). Fotos de fruto de 17 comestibles elegidas por el dueño (`71051105`, `3f3efc8d`: berro, hinojo y cerraja afuera, no tienen fruto comestible); 36 sin candidata. e2e 235/238 (la de Plantas falló por `index.json` viejo; arreglada y repetida). Después: Mendoza vigente según la página oficial (`3f4dbe54`), 23 fotos de fruto más (`bcb3d39b`), pavo y pato avisan desde 29 °C (decisión del dueño). Del 9 queda solo Formosa.
- **Huerta, plagas: punto 6 cerrado (2026-12-12, sin publicar):** gorgojo de la oca con época y manejo (tesis UMSA 2015) y cultivos sueltos con fuente; quedan «sin confirmar» minador (perejil), oruga cortadora (achicoria, radicheta, cañihua) y vaquitas (berenjena, remolacha). Detalle en el histórico.
- **Última publicada: 0.170.0** (2026-12-13): todo lo de arriba (Inicio y Emergencia, punto 9, plagas, rutas en auto) y servidor desplegado; APK en la release. Avisos de actualización de la 0.168.0 en adelante sin mandar.
- **Antes, 0.169.1** (2026-12-12): arreglo de la APK, que no abría en Android 13 o más viejo desde la 0.154.0 (`1fe4e4f6`, Health Connect en una clase aparte; probado en un Redmi Note 7 con Android 10 y el reloj en el Motorola), y la prueba celular a celular con permisos ya dados (`e7e5da92`). La 0.169.0 trajo la propagación de HF. Avisos de actualización de la 0.168.0 en adelante sin mandar (faltan los textos es/en).
- **Servidor desplegado el 2026-12-11** (`5735aaf7` y después `bc9b8edc`, sin versión nueva): «Avisos recibidos», avisos cifrados y HF. e2e 235/238 (`maps.spec.ts:1092`, barrios de Chile, intermitente: falla 1 de cada 2). La APK de prueba está instalada en el Motorola; la release lleva la APK vieja hasta la próxima versión.
- **Punto 30 hecho** (avisos cifrados de la APK; servidor desplegado, falta publicar la APK con la próxima versión): `7fdc8a07` (servidor, clave por teléfono y `pushNotice` compartido) y `abd2d3ad` (`PushCipherService`). Probado en el Motorola (2026-12-11). Detalle en el histórico.
- **Verificar el 12/12:** que corra la vigilancia de farmacias por correo y la advertencia de pesca de `dgbyf.gob.ar`.
- **Farmacias, siguiente:** Rosario y San Luis vencen el **2026-12-31** (bajar los de 2027); La Mendieta (Jujuy) sin farmacias en la fuente.
- **Farmacias en espera:** Morón, Colegio provincial y Merlo (`pedidos-farmacias.md` §7 a §9); sin enviar: Lanús, Córdoba y 8 provincias (§10 a §12); CABA por TAD (EX-2026-118636522- -APN-DNPAIP#AAIP, plazo ~2027-01-04). Hacia el **2027-01-20**, analizar si los grupos del histórico se repiten.
- **Otros pedidos:** SOHMA (Uruguay, 2026-12-07) en espera; sin enviar: Marinha de Brasil (`avisos-marinos-brasil.md`).
- **Servidor:** `gdacs` da timeout en cada reinicio de producción (mirar si el plazo es corto). `cyano-pba` caída en el origen desde el 2026-12-05 (vuelve sola).
- **HF (punto 21):** publicada en la 0.169.0; el ciclo del día propio aparece desde el 14/12 (3 días de lecturas).
- **Guardia pausada:** `.claude/hooks/guardia.pausada` (local); borrarlo la reactiva.
- **Para publicar:** después de la release, `cd app && bash scripts/publish-apk.sh` (el último commit tiene que ser «Versión X»). Antes, sacar `app/test-results/` y `app/e2e-results/` (no tiene que haber archivos sin seguimiento).

- **Rutas en auto (punto 24), etapas 1 a 4 (2026-12-13, publicadas en la 0.170.0 con el servidor y el paquete AMBA copiado a `deploy/data-packs` y `deploy/osm/routes`):** generador en `tools/route-graph/`, motor en `app/src/modules/maps/routing/`, paquete en las descargas del país y herramienta «En auto» en el mapa (worker; probada en el navegador con AMBA real: 1 s la primera ruta, 0,3 s las siguientes). Después (2026-12-14, sin publicar): rutas alternativas en gris, origen y destino escritos y seguimiento en auto que gira el mapa; paquete versión 2 con nombres de calle, máximas y radares (`75318fc6`; armado en `~/vikarg-routes-work/routes`, falta copiarlo a producción al publicar). Guiado al manejar (sin publicar): voz con nombres de calle (a 600, 150 y 30 m), recálculo al salirte 40 m en 3 lecturas, radares sobre la ruta (a 500 m) y velocidad con la máxima del tramo, con interruptores «Voz» y «Radares» guardados (`carVoice`, `carRadar`); lógica en `routing/guide.ts`, pantalla en `maps/DriveGuide.tsx`. Publicado en la **0.171.0** (con el paquete AMBA v2 en producción; APK instalada en el Motorola para probar manejando). Después (sin publicar): **viajes entre zonas y resto del país**: zonas por provincia y «Red vial del país» (`RED`), el worker une todo lo bajado (`mergeRouteGraphs`, grilla dispersa); Hurlingham → Mendoza con AMBA y la red, 1.043 km por la ruta 7. Las 25 zonas están armadas en `~/vikarg-routes-work/ar-all/routes` (OSM del 06/12): **al publicar, copiar todas (también la AMBA nueva, por la misma fecha de OSM) a `deploy/osm/routes` y `deploy/data-packs`** y desplegar el servidor (lista de zonas nueva). También sin publicar: **velocidades de ruta** (`roadSpeeds` en `graph.ts`, en la app, sin rearmar paquetes: autopista/autovía/primaria/secundaria con máxima de 70 o más al 90 % de ella, y sin máxima en tramos de 1,5 km o más a 110/90/80/70; Hurlingham → Mendoza 11,1 h ahora por la ruta 8, Rosario 2,9 h, Córdoba 6,4 h, Mar del Plata 4,4 h) y **menos «seguí por»** (`sameRoad` en `guide.ts`: mismo número de ruta o misma última palabra, y cambios de nombre de menos de 300 m que vuelven al camino; ese viaje bajó de 86 a 39 maniobras). Publicado en la **0.172.0** (las 25 zonas en producción, servidor desplegado, APK en el Motorola). Etapa 5: e2e del guiado en `maps.spec.ts` (zona de juguete bajada desde Ajustes, voz, radar, recálculo y llegada); arreglado que el recuadro del guiado solo se veía en pantalla completa (`overlayAlways` de `FullscreenStage`: manejando va siempre sobre el mapa). La dirección elegida de origen y destino va en un recuadro con ícono y botón para quitarla (`.chosen-pick`, propuesta de UX). **Sigue:** probar manejando en el Motorola; medir memoria y tiempos de la unión en el teléfono con varias provincias (el worker guarda los grafos sueltos y la unión).

## Abiertos (lista numerada para elegir)

Cada punto dice qué es y qué falta. Entre comillas, el título para buscar el detalle en `docs/PENDIENTES-HISTORICO.md` con `grep -n` (leé solo esas líneas).

**Probar en el Motorola** (el código ya está; falta verlo andar en un teléfono real):
1. **Banda de pulso:** que arranque sola, sin abrir la app original (`de327e22`, escaneo antes de reconectar). «Banda de pulso JetBlack: probada».
3. **Varios ya publicados:** que el radar no borre una lluvia grande, la lluvia estimada con radar, «Borrar todos mis datos», restaurar un backup sumando, ficha médica («Deshacer», llamar desde la pantalla de bloqueo) y que a las 00 se cierre el día. De la 0.138.0: pasos en el resumen, cianobacterias, planificador, Plagas, avisos de hidroponía con la app cerrada y fotos.
8. **Navegación:** altura de ríos del INA (Rosario o Corrientes), focos de calor, ríos de Uruguay, aviso de crecida y descarga parcial. «Hay que probar en un celular real».
12. **Radio AM/FM:** que siga sonando con la pantalla apagada y que «Abrir la radio» abra la app de radio del teléfono.
16. **Ozono y UV:** ver la capa del mapa del clima y revisar cómo queda el crédito de Copernicus. Opcional: aviso cuando el UV esté alto.
17. **Alertas por waypoint:** crecida, aire y humo, y tsunami en el mapa.
19. **Senderos y pasos de frontera:** verlos en el mapa y el buscador. Opcional: achicar los senderos de Perú (8,8 MB).
25. **«Mañana en casa»** en el resumen del día: «Probar en 1 minuto», con y sin internet. «Resumen del día».
26. **Balanza Xiaomi:** pesarse y ver la composición (grasa, músculo). «Balanza Xiaomi».
27. **Desnivel con el terreno:** perfil y altímetro con la altura del suelo. «Etapa C1».
28. **Línea de tiempo en el mapa:** reproducir una salida (vista desde atrás y panorámica 3D). Al final de «Desnivel con el terreno».
29. **Vehículo en una caminata:** que avise si subís a un colectivo, con la pantalla apagada. «Vehículo durante un entrenamiento».
21. **Propagación de HF por banda** (publicada): verla en el Motorola (también en modo rojo) y compararla con lo que se escucha; desde el 14/12 revisar el ciclo medido; confirmar qué reconocimiento piden GIRO e INGV.
22. **Farmacias de turno:** lo relevado está hecho (ver RELEVO); falta verlo en el Motorola. Los meses con OCR los arma solo el servidor (`pharmacy/laPlata.ts`, `zarate.ts`, `santaFe.ts`, `ushuaiaOcr.ts`); a mano solo San Luis (DOCX en enero). Si llega el correo de la vigilancia, revisar esa fuente. **Sin hacer:** Mendoza y Salta esperan un pedido; Escobar afuera (robots.txt).
13. **Celular a celular sin señal:** probado con el Redmi Note 7 (2026-12-12: conecta en 1 s, 6/6 mensajes); falta la distancia máxima al aire libre, con GPS en los dos, sin cable y con la pantalla apagada.

**Con fecha o esperando a alguien:**
2. **Alertas biológicas:** el **18/12/2026** revisar que vuelvan las playas de Rio Grande do Sul (FEPAM) y la capa de Paraná (IAT).
14. **Lo decidís vos o un tercero:** mandar los correos de permiso de datos, probar alguna vez la copia paga (`VITE_COMMERCIAL=1`), consultar al abogado y escribir en español el texto de las versiones en GitHub. «Riesgos que decidir».
5. **Pedidos de datos de geología:** mandar los borradores de Uruguay, Perú, Brasil y Chile (`~/vikarg-fishing-work/geologia/pedidos.md`, nada enviado).
7. **Refugios y Anclajes en nieve:** que un guía argentino revise los números marcados «sin confirmar».

**Trabajo por hacer en el código o los datos:**
4. **Nudos:** revisar un trabajo guardado a medias (`git stash`: dinámico, mula, cornamusa), rehacer bien la silla de bombero, dibujar los pasos del ocho de dos gazas y las ataduras diagonal y de frapeo. «PRIMERA TAREA al reiniciarse».
9. **Datos sueltos:** caza de Formosa (Disp. 28/2012) sin norma nueva ni confirmación (falta el pedido al organismo, `fauna/faltantes-2026-11-29/pedidos.md` §4).
10. **Ideas de Navegación:** pronóstico de altura de ríos del INA, caudales y marea del Río de la Plata con viento.
15. **Otros países:** las serpientes peligrosas y las palabras con que se distingue ciudad de campo siguen pensadas para Argentina; faltan obras sociales de BO, PE, PY y BR y la radio pública de Bolivia (`cobertura-por-pais.md`).
18. **Zonas peligrosas:** CABA está; faltan el resto de Argentina por departamento, Uruguay, Rio de Janeiro y Chile (`zonas-peligrosas.md`).
23. **Apicultura en Granja:** colmenas, revisiones, cosecha de miel y enfermedades (sin analizar). «Granja: apicultura».
24. **Rutas para auto sin internet:** plan en 5 etapas (prueba con AMBA, A* bidireccional, esquivar barrios populares a 200 m elegibles); etapas 1 a 4 hechas (generador, motor con A* bidireccional, paquete «Rutas en auto», herramienta «En auto» del mapa); al esquivar no cuentan las autopistas; sigue la 5 (Motorola y e2e). «Rutas en auto sin conexión: plan».

## Cómo mantener este archivo

- Al terminar un pendiente, sacalo de la lista y anotá en el RELEVO una línea con el commit. El detalle largo (archivos, datos, fuentes, decisiones) va **al principio del histórico**, no acá.
- Un pendiente nuevo es **una línea** acá, con su detalle en el histórico.
- El RELEVO es corto: qué se publicó, qué quedó a medias y qué agentes dejaron archivos.
