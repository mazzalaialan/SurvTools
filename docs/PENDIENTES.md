# Pendientes de VikArg

> **Para arrancar una sesión se lee solo este archivo y `git log --oneline -15`.** No se lee el histórico ni se verifica cada pendiente contra el código: se verifica **solo el que elija el dueño**, cuando se empieza a trabajar en él. Este archivo tiene que quedar **por debajo de ~8 KB** (unos 2.500 tokens). El porqué y las cuentas están en `docs/COLABORAR.md` §9.

## RELEVO (2026-12-02, 0.138.0)

- **Publicada: 0.138.0** (`c8746c94`, release con APK). Pruebas: app 1296, servidor 339, e2e 203. El aviso de actualización no se mandó. APK instalada en el Motorola del dueño (confirmado el 2026-12-02).
- **Para publicar:** después de la release, `cd app && bash scripts/publish-apk.sh`. No tiene que haber archivos sin seguimiento en `app/`.
- **Esta sesión (2026-12-02):** se reordenaron los pendientes para que arrancar cueste menos (`docs/COLABORAR.md` §9). **Cianobacterias (sin publicar):**
  - playas de Montevideo desde el CKAN de la Intendencia (`server/src/cyano/montevideo.ts`, 22 puntos ubicados con OSM);
  - capa «Alertas biológicas» en el mapa de alertas y clima: bacteria amarilla, naranja o roja, prendida por defecto y también con Ríos o Mareas;
  - el amarillo avisa como precaución en Navegación (pedido del dueño) y cada punto dice qué significa su color.

  Detalle en `docs/FUENTES-DE-DATOS.md`. Pruebas: app 1299, servidor 342, e2e del mapa y de Navegación 37 de 37; falta la e2e completa antes de publicar.

## Abiertos (lista numerada para elegir)

Verificados contra el código el 2026-12-02. El detalle de cada uno está en `docs/PENDIENTES-HISTORICO.md`: buscalo con `grep -n` por el título entre comillas y leé solo esas líneas.

1. **Pulso en vivo con la banda JetBlack en Entrenamiento.** Sin empezar: falta `@capacitor-community/bluetooth-le`. La duda principal es si sigue con la pantalla apagada, quizás con un plugin nativo chico. En la web, solo con la pantalla prendida. Detalle: «Próxima sesión (pedido del dueño, 2026-12-02)».
2. **Cianobacterias.** Montevideo y la capa «Alertas biológicas» del mapa quedaron hechos el 2026-12-02 (sin publicar). Falta:
   - (a) aviso push: HECHO el 2026-12-02 (naranja o rojo a menos de 10 km, una vez por episodio), sin probar en un teléfono;
   - (b) fuentes nuevas investigadas el 2026-12-02 (`~/vikarg-fishing-work/cianobacterias/README-2.md`, muestras en `muestras2/`), sin implementar. En orden de utilidad:
     - **AIC:** pronóstico del embalse Ramos Mexía en un PDF de una página con URL predecible (`/sitio/archivos/AAAAMM/DD-MM-AA.pdf`, nivel 0 a 3). Se puede reproducir citando a la AIC y la fecha, sin alterar el contenido. Hace falta leer PDF en el servidor y ubicar el embalse con OSM.
     - **Uruguay:** comunicados del Ministerio de Ambiente por laguna (hoy, Laguna del Sauce), raspando el HTML. No traen coordenadas.
     - **Rio Grande do Sul (FEPAM):** boletín semanal en PDF desde el 18/12/2026, sin coordenadas y con pocos puntos de cianobacterias.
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
