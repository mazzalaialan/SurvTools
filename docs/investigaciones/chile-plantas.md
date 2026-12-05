# Chile en Plantas: plan por etapas

Punto 15 de `docs/PENDIENTES.md`: Chile en Plantas (venenosas, comestibles silvestres y frutales), con el catálogo común (`plants-especies.json`) y un paquete por país (`plants-CL.json`), como se hizo en Fauna (`chile-fauna.md`) y Pesca (`chile-pesca.md`). Pedido del dueño del 2026-12-05 («luego de esto inicia con plantas de chile»).

**Regla de trabajo:** una etapa por vez. Cada etapa termina con su commit y una línea en el RELEVO de `PENDIENTES.md`.

## Cómo está Argentina (2026-12-05)

- 120 fichas en `plants-especies.json` (47 venenosas, 53 comestibles, 20 frutales), armadas por `tools/plants-data/build.mjs` desde `~/vikarg-fishing-work/plantas/`.
- `plants-AR.json`: nombres locales (`aka`), origen, presencia de GBIF por departamento y, en un campo aparte no comercial, las provincias del Catálogo del Cono Sur (Darwinion, CC BY-NC-SA 4.0).
- **Lo que es argentino dentro del catálogo común:** `que_hacer` (teléfono del CNI), `habitat_distribucion` y `temporada`. Para Chile hay que pasarlos al paquete del país (como `habitat_distribucion` y `origen` en Fauna), con Argentina igual campo por campo.

## Etapas

- [x] **0. Fuentes, licencias y especies** (2026-12-05, dos agentes vikarg-investigador, sin código). Salida en `~/vikarg-fishing-work/plantas/chile/` (`venenosas.json`, `notas-venenosas.md`, `comestibles.json`, `notas-comestibles.md`). Resumen y decisiones pendientes abajo.
- [x] **1. Límites y presencia** (2026-12-05): `tools/plants-data/prepare-cl.mjs` arma `chile/especies.json` (62 compartidas: 29 venenosas y 33 comestibles; 33 nuevas: 13 venenosas y 20 comestibles) y `chile/distribucion-cono-sur.json` (regiones del Catálogo en 85, campo no comercial). GBIF por provincia con `COUNTRY=CL node tools/fauna-data/occurrences.mjs ~/vikarg-fishing-work/plantas/chile Plantae` → `chile/gbif/presencia.json` (95 especies, todas las provincias emparejadas). Arreglos: el litre se busca como *Lithraea caustica* (con «Lithrea» GBIF daba 31 registros en vez de 4.660); narciso y azalea, por género.
  - **Nuevas que entran:** venenosas litre, matarratones, latúe, tupa, colliguay, oreja de zorro, quilmay, hierba loca, hued-hued, lechetrezna, pimpinela, adormidera y aro; comestibles nalca, boldo, luma, chequén, chupón, copao, quisco, palma chilena, peumo, lleuque, coguil, copihue, murtilla de Magallanes, chilco, culén, poleo, chaura de hoja chica, murta blanca, daudapo y queule.
  - **Afuera (la fuente no dice que sea tóxica o que se coma):** huévil, mayú, quillay, taique, pichi romero, huayo y quebracho (solo «posibles» en prensa); algarrobo chileno, chagual, calafatillo y miñe-miñe.
- [x] **2. Generador por país** (2026-12-05): `build.mjs` arma el catálogo común (Argentina más las fichas nuevas de `chile/especies-*.json`) y escribe `plants-AR.json` y `plants-CL.json`. `que_hacer`, `habitat_distribucion`, `temporada` y `provincias` van al paquete del país, con sus fuentes (CNI/Posadas, Darwinion); lo de Chile de cada compartida sale de `chile/textos.json`. La app (`mergePlants`) suma campos y fuentes del país y los ordena (`FIELD_ORDER`); si el catálogo guardado es viejo, el campo del paquete reemplaza al del catálogo. Argentina da lo mismo que antes (verificado contra los archivos anteriores). `plants-CL.json` ya sale con las 62 compartidas (sin textos de Chile todavía); las 33 nuevas entran cuando tengan ficha (etapa 3).
- [ ] **3. Textos y fichas nuevas de Chile:** `que_hacer` con el CITUC, hábitat y temporada de Chile; fichas nuevas con foto libre.
- [ ] **4. App:** `CL` en `PLANTS_COUNTRIES`, «En mi zona» con `limites-CL.json`, textos es, en y pt.
- [ ] **5. Pruebas y documentos:** e2e una vez al final; `FUENTES-DE-DATOS.md`, `PLANTAS.md` y `PENDIENTES.md`.

## Notas de la etapa 0

- **Compartidas con Argentina:** venenosas 29 sí, 10 dudosas (sobre todo ornamentales: el Catálogo del Cono Sur no las cubre) y 8 no. Comestibles y frutales 33 sí (calafate, michay, maqui, murta, chaura, frutilla chilena, chañar, pehuén, avellano, arrayán y malezas como mosqueta, zarzamora, saúco y llantén), 4 dudosas, 25 solo cultivadas y 11 no. Criterio: GBIF (CL, con coordenadas, 1990-2026) y regiones del Catálogo del Cono Sur (API pública del buscador, sin anti-bot).
- **Candidatas a ficha nueva:** venenosas, 20 (litre, matarratones o deu, latúe, tupa, huévil, colliguay, mayú, oreja de zorro, quilmay, hierba loca y otras); varias sin síntomas en fuente leída. Comestibles, 24 (nalca, boldo, luma, chequén, chupón, copao, quisco, palma chilena, peumo, lleuque, coguil, copihue y otras); los usos y temporadas son casi todos de una sola fuente no oficial (Wikipedia). Algas (cochayuyo) y digüeñe: solo mencionar (el digüeñe va en Hongos).
- **Salud:** CITUC +56 2 2635 3800, gratis y 24 h (cituc.uc.cl, confirmado); Salud Responde 600 360 7777, 24 h (ChileAtiende, confirmado). «No provocar el vómito y llevar la planta» solo está en una fuente secundaria que remite al CITUC; el ISP dice «atención médica lo antes posible» y que cocinar no destruye las toxinas.
- **Protegidas:** copihue (DS 129/1971: no arrancar ni cortar la planta), palma chilena (corte con permiso), queule y araucaria (Monumento Natural; el DS 43/1990 no se pudo leer; no se halló norma sobre el piñón caído para consumo propio: preguntar a CONAF); recolectar en parques nacionales, prohibido según prensa, sin el artículo ubicado.
- **Licencias:** Catálogo del Cono Sur CC BY-NC-SA 4.0 (campo aparte no comercial, ya aceptado); GBIF por registro; Wikipedia CC BY-SA; Díaz et al. 2025 (MDPI *Plants*) CC BY 4.0; listado de plantas tóxicas del ISP (2021) sin licencia declarada (CC BY por la regla); tesis Caro Moreira 2025 (U. de Chile) CC BY-NC-ND, con anti-bot en el PDF (no se salteó); HerbarioDigital.cl CC BY-NC-ND; **Chileflora.com: «All Rights Reserved», no se usa**.
- **No se pudo (sin saltear protecciones):** minsal.cl y saludresponde (403 de Cloudflare), ispch.gob.cl (certificado incompleto), florachilena.cl y chilebosque.cl (certificado vencido), FAO y PDF del SAG (403). Falta leer INFOR (productos forestales no madereros) y Hoffmann, que darían una segunda fuente para los usos.

## Decisiones del dueño (2026-12-05)

1. **Especies de la primera pasada:** las compartidas que están en Chile (29 venenosas y 33 comestibles) más las candidatas chilenas con fuente de toxicidad o de uso. Las dudosas y las que no tienen fuente quedan afuera.
2. **Usos de una sola fuente no oficial:** se cargan con la marca «dato sin confirmar» en la ficha; la segunda fuente (INFOR, Hoffmann) se busca después.
3. **Qué hacer ante una intoxicación en Chile:** el mismo consejo que en Argentina (no provocar el vómito, llevar la planta o una foto) con el CITUC (+56 2 2635 3800, 24 h) y Salud Responde (600 360 7777), citando el CITUC por fuente secundaria.
4. **Pedidos formales:** borradores en `~/vikarg-fishing-work/plantas/chile/pedidos.md` (tesis de la U. de Chile, listado del ISP, consulta a CONAF), sin enviar; los manda el dueño desde contacto.vikarg@gmail.com.
