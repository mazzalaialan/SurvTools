# Pendientes de VikArg

> **Para arrancar una sesión se lee solo este archivo y `git log --oneline -15`.** No se lee el histórico ni se verifica cada pendiente contra el código: se verifica **solo el que elija el dueño**, cuando se empieza a trabajar en él. Este archivo tiene que quedar **por debajo de ~8 KB** (unos 2.500 tokens). El porqué y las cuentas están en `docs/COLABORAR.md` §9.

## RELEVO (2026-12-05, 0.146.0)

- **Publicada la 0.146.0** (`fe361320`), con APK: https://github.com/mazzalaialan/SurvTools/releases/download/v0.146.0/VikArg-0.146.0.apk. Pruebas: app 1379, e2e 208. Producción sana. Sin aviso. **Guardia pausada** (pedido del dueño): `.claude/hooks/guardia.pausada` (local); borrarlo la reactiva.
- **Entró en la 0.145.0:** Chile en Fauna completo (etapas 1 a 5, plan en `docs/investigaciones/chile-fauna.md`), salud, fuego y datos del servidor por país, especies compartidas y el arreglo del IAT. **Falta, de esos:** lo sin confirmar de Chile anotado en el plan (MINSAL, veda 2026, caiquén/canquén, Ñuble), temporadas de fuego de Brasil, SERFOR/SERNANP, el teléfono de RETOXBOL, los nombres bolivianos de las serpientes y la fuente del CNTox.
- **Pasos en el resumen de la sesión** (`80201062`, publicado en la 0.146.0; pedido del dueño tras una caminata): al terminar un entrenamiento ahora se ven los pasos, la cadencia media y el largo del paso. Instalada en el Motorola como APK 0.145.0+1. **Falta:** que el dueño lo confirme con una caminata; el podómetro no anda en iPhone ni en la web.
- **Investigación del ozono y de alertas nuevas** (2026-12-04, sin código): `docs/investigaciones/ozono.md` y `alertas-nuevas.md`. **Sigue la etapa 2 del ozono (implementación)** después de que el dueño elija la fuente (puntos 16 y 17).
- **Chile en Pesca y Plantas completos** (2026-12-04/05, publicados en la 0.146.0; planes en `docs/investigaciones/chile-pesca.md` y `chile-plantas.md`). Pesca: `fish-CL.json` con 213 tramos de agua dulce, 15 de mar, 19 mariscos; la zona del mapa sale del lugar (a menos de 50 km; si no, todas). Plantas: `plants-CL.json` con 95 especies, CITUC, 33 fichas nuevas, «En mi zona» por provincia. Pruebas: app 1379, e2e 208. **Falta:** Pesca, 21 aguas sin ubicar, costa y AMERB en el mapa; Plantas, las dudas de la etapa 3 del plan (antes de publicar); pedidos en borrador. **Hongos de Chile:** etapa 0 hecha (plan en `docs/investigaciones/chile-hongos.md`); decisiones tomadas («sí a todo»); **completo, sin publicar** (30 hongos, 14 temas con el CITUC; e2e 208, app 1384). **Falta:** las dudas de la etapa 3 del plan (antes de publicar) y los pedidos en borrador (`~/vikarg-fishing-work/hongos/chile/pedidos.md`).
- **Para publicar:** después de la release, `cd app && bash scripts/publish-apk.sh` (exige que el último commit sea «Versión X»: no commitear encima mientras se publica). Las capturas que deja la e2e en `app/test-results/` hay que sacarlas antes.

## Abiertos (lista numerada para elegir)

Verificados contra el código el 2026-12-02. El detalle de cada uno está en `docs/PENDIENTES-HISTORICO.md`: buscalo con `grep -n` por el título entre comillas y leé solo esas líneas.

1. **Banda de pulso: probar la app cerrada.** Con la pantalla apagada anda (2026-12-03). Con la app cerrada se perdía el pulso: ahora lo guarda el lado nativo (`HeartLogPlugin`, `fcb84c79`). Falta probarlo en el Motorola con la JetBlack y hacer una salida real de 20-30 min. La JetBlack no informa el contacto: sin lectura manda 0.
2. **Alertas biológicas** (cianobacterias, bacterias fecales y dengue, publicadas en la 0.141.0). Falta:
   - el **18/12/2026**: FEPAM (RS), con un solo lector del PDF para E. coli y cianobacterias, y verificar que se renueve la capa del IAT;
   - verificar que InfoDengue use Mosqlimate (la clave ya está; falta un log);
   - las subcapas en la pantalla completa;
   - el pedido al Ministerio de Salud;
   - probar los avisos push en un teléfono.

   Detalle: histórico, «Puntos 2 y 2b».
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
12. **Radio AM/FM (0.142.0):** falta probar ▶ en la APK con la pantalla apagada y en Brasil, y «Abrir la radio» en un teléfono con app de radio. SDR: solo cuando el dueño lo traiga. Detalle: `docs/investigaciones/radio-fm.md`.
13. **Celular a celular sin señal:** análisis hecho (`docs/investigaciones/celular-a-celular.md`). La **etapa 0** (prueba de campo de Nearby, `a24ca794`) **espera a que el dueño tenga un segundo teléfono** (él avisa). Está en Ajustes → 7 toques en la versión. Después vienen las etapas 1-4 (~80-110 h) y la decisión de licencia de LoRa.
14. **Lo decide el dueño o un tercero:**
    - correos de permiso sin enviar;
    - copia comercial (`VITE_COMMERCIAL=1`) nunca probada;
    - abogado;
    - texto en español de las releases.

    Detalle: «Sin hacer / ideas abiertas», «Riesgos que decidir».
15. **Cobertura por país** (`docs/investigaciones/cobertura-por-pais.md`). Hecho y publicado en la 0.145.0: Brasil en `update-data.sh`, fuego por país, catálogo común de especies y Chile en Fauna. **Falta:** lo anotado en el RELEVO (dudas de Chile, temporadas de Brasil, SERFOR/SERNANP, RETOXBOL, CNTox) (Chile en Pesca, Plantas y Hongos hechos; Hongos sin publicar).
16. **Capa de ozono e índice UV en el mapa del clima** (`docs/investigaciones/ozono.md`). **El dueño eligió CAMS** (2026-12-04). La cuenta y el token andan: `CAMS_ADS_KEY` en `deploy/.env`; falta copiarlo a producción al publicar. Una prueba real tardó 92 s en la cola y dio 163 KB por hora para el Cono Sur. **Sigue la etapa 2 (implementación).**
17. **Alertas nuevas para revisar con el dueño** (`docs/investigaciones/alertas-nuevas.md`, 2026-12-04):
    - tsunami de PTWC;
    - clima espacial de SWPC;
    - humo del HMS (NOAA);
    - crecida con Open-Meteo Flood;
    - peligro de incendio FWI de GWIS;
    - sismos del IGP Perú;
    - calidad del aire de Open-Meteo;
    - alertas de ANMAT;
    - verificar que el calor extremo de la CAP del SMN se vea bien;
    - pedidos formales: VAAC y peligro de incendio al SMN, SNMF, SENAPRED, SHOA.
18. **Mapa de zonas peligrosas: seguridad urbana** (pedido del dueño, 2026-12-05; sin investigar): delitos por zona con datos oficiales abiertos y agregados (por ejemplo, el mapa del delito de BA Data y el SNIC en Argentina, el CEAD en Chile), con fuente, licencia y fecha. Decidir si va como mapa propio o como capa en Orientación. Nada de reportes de usuarios ni puntos que señalen a personas o domicilios.

## Cómo mantener este archivo

- Al terminar un pendiente, sacalo de la lista y anotá en el RELEVO una línea con el commit. El detalle largo (archivos, datos, fuentes, decisiones) va **al principio del histórico**, no acá.
- Un pendiente nuevo es **una línea** acá, con su detalle en el histórico.
- El RELEVO es corto: qué se publicó, qué quedó a medias y qué agentes dejaron archivos.
