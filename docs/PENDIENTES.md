# Pendientes de VikArg

> **Para arrancar una sesión se lee solo este archivo y `git log --oneline -15`.** No se lee el histórico ni se verifica cada pendiente contra el código: se verifica **solo el que elija el dueño**, cuando se empieza a trabajar en él. Este archivo tiene que quedar **por debajo de ~8 KB** (unos 2.500 tokens). El porqué y las cuentas están en `docs/COLABORAR.md` §9.

## RELEVO (2026-12-03, 0.140.0)

- **Publicada la 0.140.0** (`5a3edb36`, release `v0.140.0` con APK: https://github.com/mazzalaialan/SurvTools/releases/download/v0.140.0/VikArg-0.140.0.apk), **instalada en el Motorola del dueño**. Pruebas: app 1311, servidor 365 (`npm test`, no vitest), e2e 213 (3 saltadas por diseño; dos fallas eran de las pruebas, arregladas en `0d251d01`). El aviso de actualización no se mandó.
- **Producción sana** (2026-12-03): healthy, `sourcesDown` vacío; `/api/fecal` con IMA SC 260, IAT PR 76 y Montevideo 19; `/api/vectors` con 1270 municipios, la corrida de InfoDengue tardó ~20 s (por Mosqlimate; el log no lo nombra).
- **Entró:** bacterias fecales y dengue en «Alertas biológicas», geología de Brasil, leyendas de colores y botón para sumar el detalle a zonas viejas.
- **Sin publicar (2026-12-03):** en pantalla completa, el menú de capas de Mapas se cierra solo al elegir una capa (pedido del dueño); **geología con detalle en Uruguay, Brasil y Perú** (`f762ba66`); **banda de pulso** (`75a2fca5`, «Pulso en vivo», pulso al grabar, resumen con zonas y gráfico, GPX/TCX; después: gráfico siempre visible, pulso 0 = sin contacto, máximo y reposo calculados solos, corazón que late con cada lectura); **radio** (punto 12: abrir la radio del teléfono y ▶ por internet en AR, UY, PY, CL y BR; Brasil con Rio AM 1130 y Recife, `34030212`).
- **Lo próximo:** publicar (la JetBlack ya se probó en el Motorola, también con la pantalla apagada). El detalle de geología nuevo necesita el servidor publicado.
- **Para publicar:** después de la release, `cd app && bash scripts/publish-apk.sh`. No tiene que haber archivos sin seguimiento en `app/`.

## Abiertos (lista numerada para elegir)

Verificados contra el código el 2026-12-02. El detalle de cada uno está en `docs/PENDIENTES-HISTORICO.md`: buscalo con `grep -n` por el título entre comillas y leé solo esas líneas.

1. **Banda de pulso: probar la app cerrada.** Con la pantalla apagada anda (2026-12-03). Con la app cerrada se perdía el pulso: ahora lo guarda el lado nativo (`HeartLogPlugin`, `fcb84c79`). Falta probarlo en el Motorola con la JetBlack y hacer una salida real de 20-30 min. La JetBlack no informa el contacto: sin lectura manda 0.
2. **Cianobacterias.** Montevideo y la capa «Alertas biológicas» del mapa quedaron hechos el 2026-12-02 (sin publicar). Falta:
   - (a) aviso push: HECHO el 2026-12-02 (naranja o rojo a menos de 10 km, una vez por episodio), sin probar en un teléfono;
   - (b) AIC (embalse Ramos Mexía) y comunicados del Ministerio de Ambiente de Uruguay: HECHOS el 2026-12-03 (sin publicar). **Falta FEPAM (Rio Grande do Sul):** se programa cuando salga el primer boletín, el **18/12/2026**, con la página real (detalle en `docs/FUENTES-DE-DATOS.md`).
   - (c) solo enlace o nada:
     - Pedido al OAN redactado, sin enviar (`pedido-oan.md`).
     - CARU dice «Todos los derechos reservados»: queda solo el enlace.
     - INBIOTEC-CONICET (TLS roto): sus datos de Mar Chiquita ya llegan por el CSV de la PBA.
     - Chile, Perú, Bolivia, Paraguay, Córdoba, Santa Fe, Entre Ríos y Mendoza: nada automatizable.
   - (d) marea roja en la capa: el feed de Chubut trae solo títulos de avisos, sin ubicación; no se puede ubicar sin interpretar el texto (dato de salud): queda para cuando haya una fuente con zonas o coordenadas.

   Detalle: «Alertas de cianobacterias».
2b. **Más «Alertas biológicas» en el mapa.** Investigado el 2026-12-03 (`~/vikarg-fishing-work/cianobacterias/README-3-fecales.md` y `~/vikarg-fishing-work/vectores/README.md`).
   - **Bacterias fecales: HECHO el 2026-12-03 (sin publicar):** IMA Santa Catarina, IAT Paraná y la bandera sanitaria de Montevideo, con una caca roja (no apta) o verde (apta) y las subcapas «Cianobacterias» y «Bacterias fecales» que se prenden y apagan. Sin aviso push. Falta:
     - el **18/12**, verificar que la capa del IAT se renueve (hoy trae la temporada pasada sin fecha y no se muestra);
     - el **18/12**, FEPAM (RS): un solo lector del PDF para E. coli y cianobacterias (umbral 50.000 cél/mL), con las coordenadas de los 98 puntos ubicadas con OSM;
     - las subcapas no están en la pantalla completa (solo en el panel de capas);
     - después: Mar del Plata (sin confirmar). CETESB, INEA y Chile: sin acceso.
   - **Enfermedades por mosquitos: HECHO el 2026-12-03 (sin publicar):** InfoDengue (dengue, chikungunya y zika) en RS, SC, PR y MS, mosquito amarillo, naranja o rojo (sin verde), subcapa «Dengue y otras»; testigo cada 6 h y corrida completa solo si cambió el modelo; por Mosqlimate (~19 pedidos) si hay clave. Falta:
     - la clave `MOSQLIMATE_API_KEY` ya está en `~/vikarg/deploy/.env` (2026-12-03): al publicar, verificar en el log que la corrida use Mosqlimate (~19 pedidos);
     - enviar el pedido del Mapa de Favorabilidad al Ministerio de Salud (`~/vikarg-fishing-work/vectores/pedido-msal-favorabilidad.md`, sin destinatario: acceso a la información pública);
     - ver si zika trae datos en temporada (hoy, ninguno de los 1.270);
     - fiebre amarilla y leishmaniasis: no hay capas oficiales.
3. **Pruebas en el celular de la 0.138.0** (APK ya instalada): cianobacterias, planificador, Plagas, recordatorios de hidroponía con la app cerrada, fotos con su paquete.
4. **Nudos:**
   - controlar el stash `stash@{0}` (dinámico, mula, cornamusa);
   - silla de bombero sin el proceso riguroso;
   - ocho de dos gazas sin dibujos de pasos;
   - diagonal y frapeo de las ataduras.

   Detalle: «PRIMERA TAREA al reiniciarse».
5. **Geología:** detalle fino de Uruguay, Brasil y Perú hecho el 2026-12-03 (`f762ba66`, sin publicar). Falta Chile (SERNAGEOMIN solo por hojas sueltas, sin servicio) y enviar los pedidos (`~/vikarg-fishing-work/geologia/pedidos.md`). Detalle: «Geología fina fuera de Argentina».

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
12. **Radio AM/FM** (análisis en `docs/investigaciones/radio-fm.md`). Una app común no puede sintonizar el chip FM. **Hecho el 2026-12-03, sin publicar:** (A) «Abrir la radio del teléfono» (`PhoneRadioPlugin`, solo en la APK, con «sintonizá FM X» debajo; si no hay app de radio, lo explica) y (B) ▶ «Escuchar por internet» dentro de la app (`radioListen.ts`): Argentina, Uruguay, Paraguay, Chile (CC BY-NC) y Brasil (HLS, con hls.js en el escritorio); Perú (derechos reservados) y Bolivia (sin transmisión) no tienen (`docs/FUENTES-DE-DATOS.md`). Falta probar A en un teléfono con app de radio (el edge 30 neo no tiene) y B en la APK, también con la pantalla apagada. **(C) Receptor SDR por USB-OTG: proyecto de investigación para cuando el dueño hable del SDR** (driver aparte por `iqsrc://`, sin GPL en la APK, AM y FM sin red, 30-50 h; detalle en el análisis §4b).
13. **Analizar celular a celular sin señal** (pedido del dueño, 2026-12-03): mandar mensajes y ver en el mapa dónde están los compañeros de ruta. Nearby Connections de Google no usa la red de telefonía: usa Bluetooth y Wi-Fi directo, alcance de decenas de metros (más en campo abierto), solo Android con servicios de Google. Ver alcance real en el monte, reenvío de teléfono en teléfono (malla) para estirarlo, batería, iPhone, y alternativas (radios LoRa tipo Meshtastic por Bluetooth). Solo análisis.
14. **Lo decide el dueño o un tercero:**
    - correos de permiso sin enviar;
    - copia comercial (`VITE_COMMERCIAL=1`) nunca probada;
    - abogado;
    - texto en español de las releases.

    Detalle: «Sin hacer / ideas abiertas», «Riesgos que decidir».

## Cómo mantener este archivo

- Al terminar un pendiente, sacalo de la lista y anotá en el RELEVO una línea con el commit. El detalle largo (archivos, datos, fuentes, decisiones) va **al principio del histórico**, no acá.
- Un pendiente nuevo es **una línea** acá, con su detalle en el histórico.
- El RELEVO es corto: qué se publicó, qué quedó a medias y qué agentes dejaron archivos.
