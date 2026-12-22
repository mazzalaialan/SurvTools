# Pendientes de VikArg

> **Para arrancar una sesión se lee solo este archivo y `git log --oneline -15`.** No se lee el histórico ni se verifica cada pendiente contra el código: se verifica **solo el que elija el dueño**, cuando se empieza a trabajar en él. Este archivo tiene que quedar **por debajo de ~8 KB** (unos 2.500 tokens). El porqué y las cuentas están en `docs/COLABORAR.md` §9.

## RELEVO (2026-12-22, 0.188.0)

- **0.188.0 (2026-12-22):** barrios populares: el mapa ya no se queda sin barrios si la descarga del país termina mientras los lee (era la e2e que fallaba de a ratos). E2e completa 257/257.
- **0.187.0 (2026-12-22):** fichas con un botón al lado (cercanos en el mapa, filas de lista, teléfonos de la obra social): si el botón no entra, baja abajo y el texto ya no queda en una columna angosta. El menú de capas del mapa offline a pantalla completa queda abierto al elegir una capa (el del mapa meteorológico ya lo hacía).
- **0.186.0 (2026-12-21):** Lanari y San Agustín como helipuertos y enlace a los NOTAM de la ANAC en la leyenda de Drones. **Correo a la ANAC enviado el 2026-12-21** (habilitar la IP, ritmo de consulta y uso de los NOTAM): en espera de respuesta; mientras tanto, no se la consulta.
- **0.185.0 (2026-12-21):** entrenamiento bajo techo (bicicleta fija, funcional, pilates, yoga y CrossFit) y zonas restringidas de los otros seis países, con bases de policía de Bolivia y radioayudas; el mapa carga solo las del país activo. Falta mirar las figuras de Brasil a ojo.
- **Error viejo encontrado, sin arreglar:** al cambiar el radio de una zona descargada, `zoneForecast.ts` (guarda el pronóstico en segundo plano) puede pisar el radio nuevo con el anterior: `add` de `maps/store.ts` recién actualiza el estado después de guardar. Raro; hizo fallar una vez la e2e «descargar una zona».
- **Zonas restringidas (punto 32), etapas 1 a 4 publicadas:** capa «Zonas restringidas» con las subcapas Drones (aeródromos controlados, helipuertos, Parques Nacionales y zonas P/R/D de la ENR 5.1), Antenas (RAAC 77) y Militares (OSM, 1 NM), «Helipuertos» en Cercanos y aviso de antenas en la ficha del waypoint. `tools/airspace-data/`. **El 21/01/2027 cambia la ENR 5.1** (AIRAC 1/2027): regenerar con el enlace nuevo.
- **0.183.0** (2026-12-20): release con APK, servidor desplegado y sano (sin instalar en el Motorola). Trae el alcance de los radares en el mapa del clima y Delitos del estado de Rio de Janeiro. Antes, 0.182.0 (2026-12-19): «en subte» y «en tren», avisos que se ocultan, delitos de Montevideo, estaciones en Cercanos. `rails-*.json` y `trails-*.json` dan 404 en el servidor hasta la próxima regeneración de mapas (la app usa su copia). Avisos de actualización de la 0.168.0 en adelante sin mandar.
- **Pruebas que fallan de a ratos:** la de `group/session.test.ts` (trabó el deploy de la 0.183.0) era un error real, arreglado sin publicar: dos copias del mismo paquete recibidas a la vez se avisaban y contaban doble; ahora se reciben de a una. La e2e de barrios populares fallaba por un error real, arreglado en la 0.188.0: si la descarga del país terminaba mientras el mapa leía los barrios, quedaba sin ninguno (`loadPopular`).
- **Radio AM/FM (0.180.0 y 0.181.0):** reproductor nativo (segundo plano, emisoras http, La 100 andando), frecuencia del dial de los registros oficiales (BR, PE, CL, UY, PY) y lista propia (AR, BO), filtro «Con dial». El servidor regenera los catálogos el 3 y el 17 de cada mes (`update-data.sh`, primera vuelta el **2027-01-03**: mirar `deploy/data-packs/update.log`). Pedidos a ENACOM (TAD) y ATT en borrador, sin enviar: `docs/investigaciones/pedidos-emisoras.md`.
- **Barra «Actualizando datos…»:** al abrir una pantalla con una copia más nueva de sus datos, se espera hasta 8 s (`loadDataFile`). Probada en el Motorola.
- **Viajes y celular a celular (punto 13):** publicados en la 0.178.0 y 0.179.0, sin probar en los teléfonos (`celular-a-celular.md` §9 a §14).
- **Pesca, Tucumán:** ríos vedados desde el 16/12 (Res. 573/2026, cargada); Escaba con alerta sanitaria por algas (no está en la app).
- **Farmacias:** Rosario y San Luis vencen el **2026-12-31** (bajar los de 2027).
- **Servidor:** `gdacs`, `glofas`, `openmeteo-air` y `cyano-montevideo` fallan una vez en cada reinicio de producción; `cyano-pba` caída en el origen desde el 2026-12-05.
- **Guardia pausada:** `.claude/hooks/guardia.pausada` (local); borrarlo la reactiva.
- **Para publicar:** después de la release, `cd app && bash scripts/publish-apk.sh`. Antes, sacar los archivos sin seguimiento de `app/test-results/` y `app/e2e-results/`.

## Abiertos (lista numerada para elegir)

Cada punto dice qué es y qué falta. Entre comillas, el título para buscar el detalle en `docs/PENDIENTES-HISTORICO.md` con `grep -n` (leé solo esas líneas).

**Probar en el Motorola** (el código ya está; falta verlo andar en un teléfono real):
1. **Banda de pulso:** que arranque sola, sin abrir la app original (`de327e22`, escaneo antes de reconectar). «Banda de pulso JetBlack: probada».
3. **Varios ya publicados:** que el radar no borre una lluvia grande, la lluvia estimada con radar, «Borrar todos mis datos», restaurar un backup sumando, ficha médica («Deshacer», llamar desde la pantalla de bloqueo) y que a las 00 se cierre el día. De la 0.138.0: pasos en el resumen, cianobacterias, planificador, Plagas, avisos de hidroponía con la app cerrada y fotos.
8. **Navegación:** altura de ríos del INA (Rosario o Corrientes), focos de calor, ríos de Uruguay, aviso de crecida y descarga parcial. «Hay que probar en un celular real».
12. **Radio AM/FM:** que siga sonando con la pantalla apagada, con una llamada y con auriculares Bluetooth, y que «Abrir la radio» abra la app de radio del teléfono.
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
23. **Apicultura en Granja:** hecha y publicada (etapas 1 a 4, pasada de UX). Falta verla en el Motorola y correrle la e2e completa. Afuera por decisión: floración, otros países, lista de acaricidas, cera y propóleos. «Granja: apicultura».
24. **Rutas en auto:** etapas 1 a 5 hechas y publicadas; cámara quieta parado y mirando la calle de la ruta (`2fac9d16`, sin publicar) (las autopistas no cuentan al esquivar barrios, decisión del dueño). Falta probar manejando de verdad (pantalla completa en dos pasos, «Ir al inicio, auto» en montaña) y medir memoria al unir varias provincias; tiempos medidos en «Rutas en auto: velocidad y actualización».
13. **Celular a celular sin señal:** etapas 0 a 4b hechas (detalle y qué probar en `docs/investigaciones/celular-a-celular.md` §7 a §12). **Sigue:** desplegar el servidor (relevo), APK nueva, probar las etapas 3, 4 y 4b, el aviso al llamar a emergencias y la detección de caídas (§13) en los teléfonos (la fila de la malla necesita 3), alcance en campo abierto y la reconexión con la app cerrada. Al terminar, «Olvidar» el Motorola en el Bluetooth del Redmi.
31. **Tren y subte:** etapas 1 y 2 hechas (estaciones en Cercanos; el grupo ve «en subte» y «en tren» con el mensaje transit aparte, las APK viejas ven «vehículo»). Vías solo de AR y CL en la app; los demás y Brasil, con la regeneración del servidor (`countries.sh`/`brazil.sh`, desplegar). **Falta:** probar en el Motorola en el subte y en un tren y ajustar umbrales. «Tren y subte» del histórico.

**Con fecha o esperando a alguien:**
2. **Alertas biológicas:** el **lunes 21/12/2026** revisar que vuelvan las playas de Rio Grande do Sul (FEPAM) y la capa de Paraná (IAT). El 18/12 al mediodía no estaban: el IAT seguía con la temporada 2025-26 y FEPAM no había publicado el boletín. Ojo: el sitio de FEPAM rechaza a curl («Request Rejected»); para leerlo hace falta el navegador automatizado o encontrar el PDF por otro lado.
14. **Lo decidís vos o un tercero:** mandar los correos de permiso de datos, probar alguna vez la copia paga (`VITE_COMMERCIAL=1`), consultar al abogado y escribir en español el texto de las versiones en GitHub. «Riesgos que decidir».
5. **Pedidos de datos de geología:** mandar los borradores de Uruguay, Perú, Brasil y Chile (`~/vikarg-fishing-work/geologia/pedidos.md`, nada enviado).
7. **Refugios y Anclajes en nieve:** que un guía argentino revise los números marcados «sin confirmar».
9. **Caza de Formosa:** sin norma nueva después de la Disp. 28/2012; mandar el pedido (`fauna/faltantes-2026-11-29/pedidos.md` §4; el destinatario no está confirmado).

**Trabajo por hacer en el código o los datos:**
4. **Nudos:** revisar un trabajo guardado a medias (`git stash`: dinámico, mula, cornamusa), rehacer bien la silla de bombero, dibujar los pasos del ocho de dos gazas y las ataduras diagonal y de frapeo. «PRIMERA TAREA al reiniciarse».
18. **Zonas peligrosas:** CABA, homicidios de Argentina (SNIC), Montevideo (publicado en la 0.182.0) y Rio de Janeiro por área de delegacia (0.183.0). Chile: volver a probar el CEAD con navegador automatizado (el 403 fue antes de la decisión del 2026-12-11); la ENUSC del INE es CC BY-SA (decide el dueño). Robos y hurtos fuera de CABA esperan los pedidos (`pedidos-delitos.md`, sin enviar) (`zonas-peligrosas.md`).

32. **Zonas restringidas:** etapas 1 (Drones), 2 (zonas P/R/D de la ENR 5.1), 3 (Antenas) y 4 (Militares) hechas. Aviso de antenas en la ficha del waypoint, SAR 64 Córdoba, áreas provinciales (Río Negro, Aconcagua), Res. 330/2026 (Antenas solo en aeródromos públicos) no controlados en Drones (100.17 a) aviso de drones en el waypoint, reglas generales de drones en la leyenda, Gendarmería/Prefectura/PSA y cárceles del SPF en Militares, SAR 114 y La Luisa, la instalación más cercana en la franja de 1 NM, y **Bolivia, Brasil, Chile, Perú, Paraguay y Uruguay** (normas de cada país, `foreign.mjs`; el mapa carga solo las del país activo), hechos (Chile sin CONAF: solo prensa; Brasil sin instalaciones militares). Informe: `~/vikarg-airspace-work/drones-paises.md`. Bases de policía de Bolivia y radioayudas (1000 m, de OurAirports) hechas. **Sigue:** comparar las radioayudas con la ENR 4.1 cuando la ANAC conteste, confirmar con el detalle del Madhel los 8 dudosos que quedan como aeródromos: HAR, HAZ, HBN, HFG, HGC, HNA, HPB y HST (HAL y HSA corregidos el 2026-12-21; **en espera: desde el 2026-12-20, entre las 17:12 y las 17:54, la ANAC no contesta a la IP del servidor, aunque desde afuera sí; no se esquiva: esperar a que se levante o pedirlo a la ANAC**; el detalle trae `type` y `notam`) y **NOTAM en el servidor** (mientras tanto, la leyenda de Drones enlaza a ais.anac.gob.ar/notam; sin alternativa gratis completa: SkyLink y Notamify son pagos; tarea cada 30-60 min, copia con fecha en la app; antes, investigar la fuente: campo `notam` del Madhel y ais.anac.gob.ar/notam). «Zonas restringidas» del histórico.
33. **Importar mascotas de Mascoteando** (la otra app del dueño, `~/Mascoteando`, todavía sin código): traer la ficha (especie, raza, sexo, nacimiento, peso, castración, chip, grupo, alergias, enfermedades, medicación, vacunas, desparasitación, veterinario y estudios) a la ficha de mascota de VikArg. Falta que Mascoteando defina su formato de exportación.

## Cómo mantener este archivo

- Al terminar un pendiente, sacalo de la lista y anotá en el RELEVO una línea con el commit. El detalle largo (archivos, datos, fuentes, decisiones) va **al principio del histórico**, no acá.
- Un pendiente nuevo es **una línea** acá, con su detalle en el histórico.
- El RELEVO es corto: qué se publicó, qué quedó a medias y qué agentes dejaron archivos.
