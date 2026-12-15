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

- **Publicada antes: 0.175.0** (2026-12-14; la última es la 0.176.0, del 2026-12-15): release con la APK y servidor desplegado; trae cómo llegar en un solo botón, radares y semáforos en el mapa, ruta violeta, pantalla completa en dos pasos, buscador más rápido, lista de zonas que se renueva y polígonos de tiro en Cercanos. APK instalada en el Motorola. Avisos de actualización de la 0.168.0 en adelante sin mandar.
- **Cercanos, «Caza, pesca y tiro» (2026-12-14):** armerías (`shop=weapons`), casas de caza y de pesca (`shop=hunting`, `shop=fishing`) y polígonos de tiro (`leisure=shooting_ground`, `sport=shooting`; en la 0.175.0); paquetes `hunting-<PAÍS>.json` por Overpass (AR 200, de ellos 71 polígonos; CL 46, PE 26, PY 26, BO 16, UY 13). **Brasil y la base del servidor** (`around.sqlite`) los traen recién con el armado mensual (filtros ya en `countries.sh`, `brazil.sh` y `build.sh`); hasta entonces Brasil no pide el archivo.
- **Rutas en auto (punto 24):** publicadas hasta la 0.172.0 (historia completa en el histórico, «Rutas en auto: RELEVO hasta el 2026-12-14»). Publicado en la 0.174.0 (2026-12-14): rotondas, bifurcaciones con el cartel y carriles de OSM en voz y en el recuadro (`02be68b9`); recuadro rediseñado con UX (flecha de 64 px, distancia / maniobra corta / calle o cartel más chico; sin zoom ni herramientas al manejar; Voz y Radares abajo, rellenos si están prendidos; velocidad más grande con «▲ +N» al pasarte; ícono de rotonda nuevo; aviso para lector de pantalla; fondo oscuro también en el tema claro) y **un auto en vez del punto** al manejar (`carImage` en `MapView.tsx`). Después: **radar y semáforo en pantalla** (cartel de máxima y semáforo con la distancia; semáforos `highway=traffic_signals` en el paquete como entradas `\x02`, se apagan aparte con «Semáforos», `carLights`) e **«Ir en auto»** en Cercanos (ventana del lugar y mapa), waypoints (lista y ficha) y rutas (al inicio), si hay una zona bajada (`carRouteUrl`, `?auto=lat,lon&nombre=`). Después: **cómo llegar en un solo botón** en Waypoints y Rutas, como en Cercanos (Ver aquí, mapa o brújula; «Ir aquí, auto»; Google Maps; otra app; `GoButton` en `emergency/parts.tsx`), el mapa de «Ir a…» se ve sin ubicación (en una PC) y en una ruta «Ir al inicio, auto» llega a la calle más cercana al primer punto (hasta 20 km) y avisa el tramo a pie. Las 25 zonas rearmadas con rotondas, carriles y semáforos en `~/vikarg-routes-work/ar-all/routes` (OSM del 06/12): ya copiadas y desplegadas. **Simulado en el Motorola (2026-12-14, GPS falso por adb):** ruta violeta bien; los semáforos tomaban la otra mano y las calles que cruzan (9 de Julio): arreglado en `0652229b` (a 1 m de la línea); radares de la otra mano en `fad1cda8` (sobre la línea, o el suelto si su calle más cercana es de la ruta). APK de prueba con los dos instalada en el Motorola; sin publicar. **Sigue:** probar manejando de verdad (pantalla completa en dos pasos e «Ir al inicio, auto» en montaña sin ver); medir memoria y tiempos de la unión con varias provincias.

- **País y almacenamiento (2026-12-15, para la 0.176.0):** opcionales de cada país en dos grupos; pesos de los paquetes en Almacenamiento; barra de cada continente con íconos para bajar y eliminar paquetes y opcionales por separado; lista de opcionales desplegada revisada con UX (ocultar al pie, «N de M bajadas», «Bajada», ayuda plegada). **Rutas en auto:** la lista de zonas guardada no se renovaba si la nueva era del mismo día (se veía solo AMBA; `5492c49b`) y texto de ayuda al día. **Ahorro de batería** (`d41316a3`): GPS nativo cada 5 s al grabar (en vehículo no), banda en Bluetooth de bajo consumo y pulso cada 10 s, celular a celular solo BLE; falta probarlo en el Motorola.
- **Rutas en auto (2026-12-15, después de la 0.176.0, sin publicar):** la mejor ruta sale primero y las alternativas después (`9f37934a`); destino fuera de las zonas bajadas llega hasta lo más cercano (`8d164a73`); tocar un tramo gris hace pasar la ruta por ahí, uniendo por otras calles si hace falta (`fba6ff0d`); grabar en vehículo pregunta conducción libre o con ruta (`c4c87d17`). Todo probado en el Motorola; falta la e2e completa antes de publicar.
- **Diseño con Impeccable (2026-12-15):** detector corrido una vez (código y 31 pantallas como celular, 3 temas); arreglados títulos, buscadores, escala del mapa, contrastes y botones (sin publicar, falta la e2e). Se decidió no instalarlo. Queda a decidir: el tema rojo da 3,9–4,1:1 a propósito.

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
24. **Rutas en auto:** etapas 1 a 5 hechas (e2e del guiado en `maps.spec.ts`; las autopistas no cuentan al esquivar barrios por decisión del dueño). Falta probar manejando de verdad en el Motorola (pantalla completa en dos pasos, «Ir al inicio, auto» en montaña) y medir memoria al unir varias provincias; Hurlingham → Mendoza en el Motorola: la mejor ruta sale en ~4,5 s (~14,5 s recién abierta la app, por la unión de ~6 s) y las alternativas ~10 s después (2026-12-15; antes, todo junto ~12 y ~23 s). «Rutas en auto: RELEVO hasta el 2026-12-14».

## Cómo mantener este archivo

- Al terminar un pendiente, sacalo de la lista y anotá en el RELEVO una línea con el commit. El detalle largo (archivos, datos, fuentes, decisiones) va **al principio del histórico**, no acá.
- Un pendiente nuevo es **una línea** acá, con su detalle en el histórico.
- El RELEVO es corto: qué se publicó, qué quedó a medias y qué agentes dejaron archivos.
