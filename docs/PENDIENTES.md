# Pendientes de VikArg

> **Para arrancar una sesión se lee solo este archivo y `git log --oneline -15`.** No se lee el histórico ni se verifica cada pendiente contra el código: se verifica **solo el que elija el dueño**, cuando se empieza a trabajar en él. Este archivo tiene que quedar **por debajo de ~8 KB** (unos 2.500 tokens). El porqué y las cuentas están en `docs/COLABORAR.md` §9.

## RELEVO (2026-12-03, 0.139.0)

- **Publicada la web: 0.139.0** (`3fd65ec6`, release `v0.139.0` con APK: https://github.com/mazzalaialan/SurvTools/releases/download/v0.139.0/VikArg-0.139.0.apk). Pruebas: app 1300, servidor 350, e2e 203 de 206 (3 saltadas por diseño). El aviso de actualización no se mandó.
- **Producción NO actualizada:** el sistema de permisos bloqueó `git pull` y `docker compose up` en `~/vikarg`. Hasta que se haga, el servidor no lee Montevideo, la AIC ni Uruguay, y no manda el aviso push de cianobacterias. Después hay que verificar `/api/health` y `/api/cyano` (claves `pba`, `montevideo`, `aic`, `uruguay`) y los monitores `cyano-*`.
- **Entró:**
  - cianobacterias de Montevideo, la AIC (embalse Ramos Mexía) y los comunicados de Uruguay;
  - capa «Alertas biológicas» en el mapa;
  - aviso push;
  - amarillo como precaución.
- **Para publicar:** después de la release, `cd app && bash scripts/publish-apk.sh`. No tiene que haber archivos sin seguimiento en `app/`.

## Abiertos (lista numerada para elegir)

Verificados contra el código el 2026-12-02. El detalle de cada uno está en `docs/PENDIENTES-HISTORICO.md`: buscalo con `grep -n` por el título entre comillas y leé solo esas líneas.

1. **Pulso en vivo con la banda JetBlack en Entrenamiento.** Sin empezar: falta `@capacitor-community/bluetooth-le`. La duda principal es si sigue con la pantalla apagada, quizás con un plugin nativo chico. En la web, solo con la pantalla prendida. Detalle: «Próxima sesión (pedido del dueño, 2026-12-02)».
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
2b. **Más «Alertas biológicas» en la misma capa del mapa (idea del dueño, 2026-12-03, sin investigar ni implementar):**
   - **Bacterias fecales (balneabilidad):** un ícono de caca del color de su riesgo, agrupado con las cianobacterias. Candidatas ya vistas en la investigación del 2026-12-02 (`README-2.md`):
     - IMA Santa Catarina (CSV y PDF semanal);
     - IAT Paraná (lago de Itaipú, desde el 18/12);
     - FEPAM RS;
     - Montevideo (columnas `coliformes` y `enterococos` del mismo CSV que ya se lee);
     - CETESB SP.
   - **Enfermedades por vectores:** dengue, fiebre amarilla, chikungunya, zika, leishmaniasis y similares, como riesgo por zona (fuentes por investigar: boletines epidemiológicos de cada país).
     - Para analizar para dengue (las pasó el dueño el 2026-12-03, sin revisar): el mapa de riesgo local de brote del Ministerio de Salud y el IGN, https://riesgo.ign.gob.ar/riesgo_dengue.html, y su nota, https://www.argentina.gob.ar/noticias/salud-desarrolla-un-mapa-que-permite-anticipar-el-riesgo-local-de-brote-de-dengue. Ver formato (WMS o GeoJSON), frecuencia, cobertura y licencia.
   - Para decidir con el dueño: umbrales y colores de cada fuente (siempre con el texto del organismo), si van en la capa «Alertas biológicas» o en subcapas, y si el aviso push los incluye.
3. **Pruebas en el celular de la 0.138.0** (APK ya instalada): cianobacterias, planificador, Plagas, recordatorios de hidroponía con la app cerrada, fotos con su paquete.
4. **Nudos:**
   - controlar el stash `stash@{0}` (dinámico, mula, cornamusa);
   - silla de bombero sin el proceso riguroso;
   - ocho de dos gazas sin dibujos de pasos;
   - diagonal y frapeo de las ataduras.

   Detalle: «PRIMERA TAREA al reiniciarse».
5. **Geología:**
   - prender el detalle en una zona vieja;
   - leyenda de colores (hoy hay solo una frase);
   - detalle fino fuera de Argentina;
   - pedidos a DINAMIGE e INGEMMET.

   Detalle: «Capas finas por zona».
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
12. **Lo decide el dueño o un tercero:**
    - correos de permiso sin enviar;
    - copia comercial (`VITE_COMMERCIAL=1`) nunca probada;
    - abogado;
    - texto en español de las releases.

    Detalle: «Sin hacer / ideas abiertas», «Riesgos que decidir».

## Cómo mantener este archivo

- Al terminar un pendiente, sacalo de la lista y anotá en el RELEVO una línea con el commit. El detalle largo (archivos, datos, fuentes, decisiones) va **al principio del histórico**, no acá.
- Un pendiente nuevo es **una línea** acá, con su detalle en el histórico.
- El RELEVO es corto: qué se publicó, qué quedó a medias y qué agentes dejaron archivos.
