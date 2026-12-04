# Pendientes de VikArg

> **Para arrancar una sesión se lee solo este archivo y `git log --oneline -15`.** No se lee el histórico ni se verifica cada pendiente contra el código: se verifica **solo el que elija el dueño**, cuando se empieza a trabajar en él. Este archivo tiene que quedar **por debajo de ~8 KB** (unos 2.500 tokens). El porqué y las cuentas están en `docs/COLABORAR.md` §9.

## RELEVO (2026-12-03, 0.142.0)

- **Publicada la 0.142.0** (`4e787d28`, con APK). Pruebas: app 1332, servidor 371 y e2e 206. El aviso de actualización no se mandó. El Motorola tiene una APK de prueba, no la 0.142.0.
- **Producción sana** (2026-12-03). `sourcesDown`: `fecal-iat` (ver el 18/12, punto 2).
- **Sin publicar:** la etapa 0 de celular a celular (`a24ca794`, punto 13). Es una pantalla escondida y no cambia nada visible.
- **Para publicar:** después de la release, `cd app && bash scripts/publish-apk.sh`. No tiene que haber archivos sin seguimiento en `app/`.
- El detalle del RELEVO anterior está en el histórico: «Detalle sacado de PENDIENTES el 2026-12-03».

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
15. **Cobertura por país** (relevado el 2026-12-03, `docs/investigaciones/cobertura-por-pais.md`). **Primero, errores que ya se ven:** en Brasil aparecen claves sin texto; el aviso legal del clima es el del SMN en CL, UY, BO, PE y PY; los botones de llamada de hongos, plantas y fuego tienen números argentinos fijos (los del país ya están en `CALLS`); los push nombran a SMN e INPRES para todos; faltan créditos en Licencias; `update-data.sh` no regenera Brasil. Después: fuego por país, toxicología de BO y PY, serpientes por país, catálogo común de especies con paquetes por país (fotos sin duplicar) y Chile como primer país de contenido.

## Cómo mantener este archivo

- Al terminar un pendiente, sacalo de la lista y anotá en el RELEVO una línea con el commit. El detalle largo (archivos, datos, fuentes, decisiones) va **al principio del histórico**, no acá.
- Un pendiente nuevo es **una línea** acá, con su detalle en el histórico.
- El RELEVO es corto: qué se publicó, qué quedó a medias y qué agentes dejaron archivos.
