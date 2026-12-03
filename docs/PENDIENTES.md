# Pendientes de VikArg

> **Para arrancar una sesión se lee solo este archivo y `git log --oneline -15`.** No se lee el histórico ni se verifica cada pendiente contra el código: se verifica **solo el que elija el dueño**, cuando se empieza a trabajar en él. Este archivo tiene que quedar **por debajo de ~8 KB** (unos 2.500 tokens). El porqué y las cuentas están en `docs/COLABORAR.md` §9.

## RELEVO (2026-12-03, 0.139.0)

- **Publicada la web: 0.139.0** (`3fd65ec6`, release `v0.139.0` con APK: https://github.com/mazzalaialan/SurvTools/releases/download/v0.139.0/VikArg-0.139.0.apk). Pruebas: app 1300, servidor 350, e2e 203 de 206 (3 saltadas por diseño). El aviso de actualización no se mandó.
- **Producción actualizada el 2026-12-03** (el dueño corrió `git pull` y `docker compose up`): contenedor healthy sin reinicios, `ok`, `sourcesDown` vacío; `/api/cyano` con pba 96, montevideo 22, aic 1 y uruguay 1 (Laguna del Sauce en naranja). Falta probar el aviso push de cianobacterias en un teléfono.
- **Entró:**
  - cianobacterias de Montevideo, la AIC (embalse Ramos Mexía) y los comunicados de Uruguay;
  - capa «Alertas biológicas» en el mapa;
  - aviso push;
  - amarillo como precaución.
- **Sin publicar (2026-12-03):** bacterias fecales en el mapa (IMA SC, IAT PR, bandera de Montevideo) con subcapas en «Alertas biológicas», y enfermedades por mosquitos (InfoDengue). Ver 2b.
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
5. **Geología:** hecho el 2026-12-03 (sin publicar): Brasil con Macrostrat 1:5 M; leyenda de colores de geología y ecorregiones (también en pantalla completa); botón para sumar el detalle a una zona vieja. **Falta el detalle fino fuera de Argentina**, investigado el 2026-12-03 (`~/vikarg-fishing-work/geologia/README-fino.md`):
   - Uruguay: servicio vectorial 1:500.000 del MIEM (ArcGIS REST, sin clave) que reemplaza al ráster vectorizado;
   - Brasil: WFS del SGB (1:1 M nacional; 1:250.000 y 1:100.000 por zonas, por el servidor como SEGEMAR);
   - Perú: 1:100.000 de INGEMMET (no comercial; el servidor no manda el certificado intermedio: sumarlo en `ca`);
   - Chile: paquetes 1:100.000/1:250.000 del catálogo de SERNAGEOMIN (sin cobertura nacional);
   - Bolivia y Paraguay: nada fino.
   - Pedidos redactados, sin enviar: `~/vikarg-fishing-work/geologia/pedidos.md` (DINAMIGE, INGEMMET, SGB, SERNAGEOMIN, Datos para Resiliencia).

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
