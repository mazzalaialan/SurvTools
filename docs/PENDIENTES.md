# Pendientes de VikArg

> **Para arrancar una sesión se lee solo este archivo y `git log --oneline -15`.** No se lee el histórico ni se verifica cada pendiente contra el código: se verifica **solo el que elija el dueño**, cuando se empieza a trabajar en él. Este archivo tiene que quedar **por debajo de ~8 KB** (unos 2.500 tokens). El porqué y las cuentas están en `docs/COLABORAR.md` §9.

## RELEVO (2026-12-03, 0.142.0)

- **Publicada la 0.142.0** (`4e787d28`, release `v0.142.0` con APK: https://github.com/mazzalaialan/SurvTools/releases/download/v0.142.0/VikArg-0.142.0.apk, subida con `publish-apk.sh`). Pruebas: app 1332, servidor 371 (`npm test`), e2e 206 (3 saltadas por diseño). El aviso de actualización no se mandó. **No está instalada en el Motorola** (tiene una APK de prueba de la radio).
- **Entró:** gráficos de altura y pulso que se tocan, zonas de pulso con nombre y **radio** (punto 12). Antes, la **0.141.0** (`6331a46d`) había llevado capas en pantalla completa, geología fina de UY, BR y PE, banda de pulso, alertas biológicas (fecales y dengue) y AIC/Uruguay; esa release quedó **sin APK** (solo el zip).
- **Producción sana** (2026-12-03, después del deploy): healthy; `sourcesDown` con `fecal-iat` (2 fallas desde las 17:30 UTC, antes del deploy: ver el 18/12, punto 2b).
- **Lo próximo:** celular a celular (punto 13): la etapa 0 está programada y espera un segundo teléfono. Probar en el Motorola la radio (▶ con la pantalla apagada y un lugar de Brasil).
- **Para publicar:** después de la release, `cd app && bash scripts/publish-apk.sh`. No tiene que haber archivos sin seguimiento en `app/` (las capturas viejas de `app/test-results/` se movieron fuera del repo).

## Abiertos (lista numerada para elegir)

Verificados contra el código el 2026-12-02. El detalle de cada uno está en `docs/PENDIENTES-HISTORICO.md`: buscalo con `grep -n` por el título entre comillas y leé solo esas líneas.

1. **Banda de pulso: probar la app cerrada.** Con la pantalla apagada anda (2026-12-03). Con la app cerrada se perdía el pulso: ahora lo guarda el lado nativo (`HeartLogPlugin`, `fcb84c79`). Falta probarlo en el Motorola con la JetBlack y hacer una salida real de 20-30 min. La JetBlack no informa el contacto: sin lectura manda 0.
2. **Cianobacterias.** Montevideo y la capa «Alertas biológicas» del mapa: publicados en la 0.141.0. Falta:
   - (a) aviso push: HECHO el 2026-12-02 (naranja o rojo a menos de 10 km, una vez por episodio), sin probar en un teléfono;
   - (b) AIC (embalse Ramos Mexía) y comunicados del Ministerio de Ambiente de Uruguay: HECHOS (0.141.0). **Falta FEPAM (Rio Grande do Sul):** se programa cuando salga el primer boletín, el **18/12/2026**, con la página real (detalle en `docs/FUENTES-DE-DATOS.md`).
   - (c) y (d), fuentes que quedan solo como enlace o sin hacer (OAN, CARU, INBIOTEC, marea roja de Chubut): en el histórico, «Cianobacterias: fuentes sin automatizar».

   Detalle: «Alertas de cianobacterias».
2b. **Más «Alertas biológicas» en el mapa.** Investigado el 2026-12-03 (`~/vikarg-fishing-work/cianobacterias/README-3-fecales.md` y `~/vikarg-fishing-work/vectores/README.md`).
   - **Bacterias fecales: publicado (0.141.0):** IMA Santa Catarina, IAT Paraná y la bandera sanitaria de Montevideo, con una caca roja (no apta) o verde (apta) y las subcapas «Cianobacterias» y «Bacterias fecales» que se prenden y apagan. Sin aviso push. Falta:
     - el **18/12**, verificar que la capa del IAT se renueve (hoy trae la temporada pasada sin fecha y no se muestra);
     - el **18/12**, FEPAM (RS): un solo lector del PDF para E. coli y cianobacterias (umbral 50.000 cél/mL), con las coordenadas de los 98 puntos ubicadas con OSM;
     - las subcapas no están en la pantalla completa (solo en el panel de capas);
     - después: Mar del Plata (sin confirmar). CETESB, INEA y Chile: sin acceso.
   - **Enfermedades por mosquitos: publicado (0.141.0):** InfoDengue (dengue, chikungunya y zika) en RS, SC, PR y MS, mosquito amarillo, naranja o rojo (sin verde), subcapa «Dengue y otras»; testigo cada 6 h y corrida completa solo si cambió el modelo; por Mosqlimate (~19 pedidos) si hay clave. Falta:
     - la clave `MOSQLIMATE_API_KEY` ya está en `~/vikarg/deploy/.env` (2026-12-03): verificar que la corrida use Mosqlimate (~19 pedidos): el log no lo nombra y el 2026-12-03 no se vio ninguna línea; hay que agregar un log o mirar el contador;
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
5. **Geología:** detalle fino de Uruguay, Brasil y Perú publicado en la 0.141.0 (`f762ba66`). Falta Chile (SERNAGEOMIN solo por hojas sueltas, sin servicio) y enviar los pedidos (`~/vikarg-fishing-work/geologia/pedidos.md`). Detalle: «Geología fina fuera de Argentina».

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
12. **Radio AM/FM: publicada en la 0.142.0** (análisis en `docs/investigaciones/radio-fm.md`, fuentes en `docs/FUENTES-DE-DATOS.md`). «Abrir la radio del teléfono» (APK) y ▶ por internet en AR, UY, PY, CL y BR; Perú (derechos reservados) y Bolivia (sin transmisión), no. Falta probar ▶ en la APK con la pantalla apagada y en un lugar de Brasil (HLS), y «Abrir la radio» en un teléfono con app de radio (el edge 30 neo no tiene). **(C) Receptor SDR por USB-OTG: proyecto para cuando el dueño hable del SDR** (análisis §4b).
13. **Celular a celular sin señal: analizado** (2026-12-03, `docs/investigaciones/celular-a-celular.md`). Nearby Connections (Google Play, P2P_CLUSTER, solo Android) sirve para mensajes, avisos y compañeros en el mapa, con un plugin propio y malla nuestra (saltos, duplicados, guardar y reenviar), cifrado con una clave de grupo por QR. Alcance: «~100 m» de diseño, sin mediciones en el monte. Con la app cerrada o la pantalla apagada hace falta un servicio en primer plano y no está garantizado. Para kilómetros o iPhone: LoRa (Meshtastic GPL-3.0 o MeshCore MIT; decisión de licencia). **Etapa 0 programada** (`a24ca794`, APK `0.142.0+254`, sin instalar): Ajustes → 7 toques en la versión → «Prueba celular a celular (Nearby)»; registro CSV con resumen. **Espera a que el dueño tenga un segundo teléfono** (él avisa). Después, etapas 1-4 (~80-110 h).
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
