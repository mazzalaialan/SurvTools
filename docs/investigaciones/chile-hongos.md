# Chile en Hongos: plan por etapas

Punto 15 de `docs/PENDIENTES.md`: Chile en Hongos (mortales, tóxicos y comestibles), con el catálogo común (`fungi-especies.json`) y un paquete por país (`fungi-CL.json`), como se hizo con Plantas (`docs/investigaciones/chile-plantas.md`). Pedido del dueño del 2026-12-05.

**Regla de trabajo:** una etapa por vez. Cada etapa termina con su commit y una línea en el RELEVO de `PENDIENTES.md`.

## Cómo está Argentina (2026-12-05)

- 31 fichas en `fungi-especies.json` (2 mortales, 13 tóxicos, 16 comestibles), armadas por `tools/fungi-data/build.mjs` desde `~/vikarg-fishing-work/hongos/`.
- `fungi-AR.json`: origen y presencia de GBIF por departamento de cada especie, más 13 temas generales («Qué hacer y a quién llamar», normas de recolección…) con datos argentinos (CNI 0800-333-0160).
- Viaja en el mismo paquete que las plantas (`countryDownload.ts`, `plantsFiles`); «En mi zona» usa los límites del país (`limites-CL.json` ya existe).
- **A revisar en la etapa 2:** qué textos del catálogo común son argentinos (como `que_hacer`, hábitat y temporada en Plantas) y tienen que pasar al paquete del país.

## Etapas

- [x] **0. Fuentes, licencias y especies** (hecha el 2026-12-05). Salida en `~/vikarg-fishing-work/hongos/chile/`: `notas.md`, `especies.json`, `normas.json` y las respuestas crudas en `raw/`. Resumen:
  - **Compartidas:** 26 de las 31 están en Chile. Dudosas: *Chlorophyllum molybdites*, *Tricholoma equestre* y *Psilocybe cubensis*. No están: *Lepiota brunneoincarnata* y *Amanita pantherina*. *A. phalloides* sí está (introducida; muertes en 1999, 2024 y 2025). En Chile, *A. gemmata* aparece casi siempre como *A. toxica* (177 registros de GBIF contra 4). Los nombres comunes chilenos están en `especies.json` (digüeñe, changle, callampa de pino, loyo…).
  - **Candidatas (11):**
    - **confirmadas:** loyo (*Butyriboletus loyo*, fuente oficial INFOR/FAO; En Peligro según el MMA) y pique (*Armillaria montagnei*);
    - **con fuentes que discrepan:** *Gyromitra antarctica*;
    - **con poca fuente:** hongo liebre, bistec del pobre, *Agaricus arvensis*, *Macrolepiota bonaerensis* y *Xerocomus chrysenteron*;
    - **descartadas:** *Lepista nuda* (va como aviso, no como ficha), *Amanita rubescens* (riesgo alto) y *Lepiota locaniensis* (probablemente extinta).
    - Sin fuente chilena: *Cortinarius* tóxicos, *Galerina*, *Inocybe* y *Clitocybe*.
  - **Intoxicación:**
    - teléfonos: CITUC +56 2 2635 3800 (24 h, verificado en cituc.uc.cl el 2026-12-05) y Salud Responde 600 360 7777;
    - consejo con fuente chilena: urgencia inmediata, guardar una muestra, cocinar no destruye las toxinas, síntomas entre 6 y 12 h;
    - «no provocar el vómito» no tiene fuente chilena;
    - estadística: 124 hospitalizaciones entre 2001 y 2024, con 8 muertes (ARS Medica 2026, CC BY-SA 4.0).
  - **Normas:**
    - la Ley 21.600 (SBAP), art. 108 d, prohíbe «cortar o descepar ejemplares de plantas, algas, hongos o líquenes» en áreas protegidas; rige desde el 6-9-2023 (el artículo no tiene vigencia diferida; lo gradual es el traspaso desde CONAF; resuelto el 2026-12-05, lectura del texto);
    - la Ley 20.283 cuenta los hongos como productos no madereros del bosque nativo, sin veda ni permiso;
    - fuera de las áreas protegidas no se encontró veda, temporada ni permiso, ni norma del SAG o del DS 977.
  - **Licencias:**
    - Boletín Micológico: CC BY 3.0;
    - lista CIBIO: CC BY 4.0;
    - ARS Medica: CC BY-SA 4.0;
    - INFOR/FAO: CC BY-NC-SA 3.0 IGO;
    - Fundación Fungi, CITUC y Rewilding: sin licencia declarada, se tratan como CC BY;
    - Furci (*Fungi Austral*): derechos reservados, solo se cita como referencia.
    - Faltan fotos libres de *Armillaria*, *Bondarzewia*, *Gyromitra antarctica* y *M. bonaerensis* (Commons cortó con 429).
  - **No leído:**
    - Lazo, «Hongos venenosos en Chile» (repositorio de la U. de Chile con anti-bot; no se salteó);
    - el manual de recolección de INFOR;
    - Garrido 1985;
    - MINSAL (403) e ISP (sin respuesta).
  - **Decisiones del dueño** (pendientes, detalle en `notas.md`):
    1. primera pasada con las 26 compartidas;
    2. una sola ficha para *A. gemmata*/*A. toxica*;
    3. fichas nuevas (propuesta: loyo, pique, hongo liebre y *Gyromitra* como tóxica);
    4. ARS Medica e INFOR/FAO: citar datos sin copiar textos;
    5. si se mantiene «no provocar el vómito»;
    6. pedido a CONAF/SBAP;
    7. pedidos al CITUC y al Dr. Palfner.
- [x] **1. Presencia** (2026-12-05): `tools/fungi-data/prepare-cl.mjs` arma `chile/especies.json` (26 compartidas y 4 nuevas: `butyriboletus-loyo`, `armillaria-montagnei`, `cortinarius-lebre` y `gyromitra-antarctica`, esta como tóxica). La investigación de la etapa 0 pasó a `chile/investigacion.json`. GBIF por provincia con `COUNTRY=CL node tools/fauna-data/occurrences.mjs ~/vikarg-fishing-work/hongos/chile Fungi` → `chile/gbif/presencia.json` (30 especies, todas las provincias emparejadas). *A. gemmata* se busca como *Amanita toxica* (177 registros); morillas y digüeñes, por género. *Macrolepiota procera* da 0 registros desde 1990 (el único es de 1963): queda, con «sin registros». El pique tiene solo 2.
- [x] **2. Generador por país** (2026-12-05): `build.mjs` arma el catálogo común (Argentina más las fichas nuevas de `chile/especies-*.json`) y escribe `fungi-AR.json` y `fungi-CL.json`. `que_hacer`, `distribucion`, `temporada` y `normas`, sus traducciones, la del origen y la fuente del centro de toxicología van al paquete del país; lo de Chile de cada compartida sale de `chile/textos.json` (también `nombre` y `cientifico`, para *A. toxica*), y los temas generales, de `chile/generalidades.json`. La app (`mergeFungi`) suma los campos del país en su lugar (`FIELD_ORDER`) y descarta la traducción de un campo que el país reemplaza sin traducir. Argentina da lo mismo que antes (comparado ficha por ficha con los archivos anteriores). `fungi-CL.json` ya sale con las 26 compartidas, sin textos de Chile; las 4 nuevas entran con su ficha (etapa 3).
- [x] **3. Textos y fichas nuevas de Chile** (2026-12-05, dos agentes vikarg-investigador más revisión):
  - `chile/textos.json`, con las 26 compartidas:
    - `distribucion` por región (GBIF más la literatura chilena) y `temporada` (Valenzuela, INFOR/FAO, Lazo; sin dato chileno dice «en Argentina: …» y los meses de GBIF «sin confirmar»);
    - `normas` (Ley 21.600, art. 108 d), otros nombres y origen;
    - `que_hacer` en las 10 tóxicas, con el CITUC y Salud Responde, sin «no provocar el vómito»;
    - `precaucion` propia en 9 (sin el Código Alimentario Argentino) y `donde_crece` propio en 9;
    - *A. gemmata* se muestra como «Amanita tóxica», *Amanita toxica* (Lazo) Garrido & Bresinsky.
  - `chile/generalidades.json`: 14 temas (qué hacer y a quién llamar, latencia, cifras de Chile, casos recientes, callampa morada como aviso, dónde está prohibido recolectar, loyo En Peligro…).
  - 4 fichas nuevas (`chile/especies-*.json`), con foto libre: loyo (CC0, Commons), hongo liebre (CC BY-SA 3.0), pique y chicharrón de monte (CC BY 4.0, iNaturalist). La discrepancia sobre el chicharrón (Furci: tóxico; Valenzuela: se come) va en «Precauciones».
  - `chile/pedidos.md`: 4 borradores sin enviar (CONAF/SBAP, CITUC, Dr. Palfner, acceso a Lazo).
  - `fungi-CL.json`: 30 hongos y 14 temas, sin teléfonos argentinos; Argentina igual que antes.
  - **Dudas para el dueño (antes de publicar):**
    - SAMU 131 sin fuente oficial leída (solo en los temas generales, «sin confirmar»);
    - Salud Responde, solo por la Seremi de Ñuble vía prensa;
    - se sacó de `que_hacer` la posición de costado para quien está agitado o dormido (solo tenía respaldo argentino);
    - la foto del pique es una *Armillaria* sin especie identificada (en Chile ninguna lo está);
    - «chicharrón de monte»: Valenzuela dice «chicharrón de campo» y para otra especie (*G.* cf. *esculenta*, en suelo quemado);
    - los nombres en inglés y portugués de las nuevas son los científicos;
    - contradicciones de temporada: morillas (INFOR, septiembre a noviembre; Valenzuela, abril a junio) y lengua de buey;
    - *Ramaria flava*: introducida según Lazo, nativa según INFOR;
    - fichas débiles: *Lepiota cristata*, *Paxillus*, *Hypholoma*, *Macrolepiota procera* y *Calvatia*;
    - los campos comunes (cómo se come, con qué se confunde) mencionan el Código Alimentario Argentino y casos de Buenos Aires: se leen bien porque dicen que son argentinos, pero se podrían reescribir para Chile;
    - si se suma la alerta de la OPS del 2026-11-17 (El Niño en el sur de Chile).
  - **Dudas resueltas** (2026-12-05, el dueño aceptó las recomendaciones):
    - el SAMU 131 sigue «sin confirmar» en Hongos (la sección de emergencias ya lo muestra);
    - la posición de costado volvió a `que_hacer` de *A. muscaria*, como primeros auxilios generales;
    - el autor «(Lazo) Garrido & Bresinsky» está confirmado («Nuevos casos de amanitismo en Chile», revistaschilenas.uchile.cl);
    - *Gyromitra antarctica* se muestra como «Falsa morilla», con «chicharrón de monte» como otro nombre sin confirmar;
    - la alerta de la OPS por El Niño queda afuera; las menciones al Código Alimentario Argentino quedan, porque dicen que son argentinas;
    - lo demás (temporadas que se contradicen, *Ramaria flava*, fichas débiles, nombres en inglés y portugués) queda como está, con sus fuentes a la vista;
    - foto del pique: ver la búsqueda de fotos en el RELEVO.
- [x] **4. App** (2026-12-05, antes que la 3 porque no depende de los textos): `CL` en `FUNGI_COUNTRIES` (el paquete de plantas de Chile ya baja `fungi-CL.json` y los límites). «En mi zona» por provincia con `limites-CL.json` (ya estaba en `LIMITS_COUNTRIES`). Textos con contexto de país (`_CL`) en es, en y pt: nota y «sin registros» por provincia, «fuera de Chile», y el recuadro de emergencia y el aviso de cada ficha **sin «No provoques el vómito»** (decisión 5 del dueño). Prueba nueva de `plantsFiles('CL')`.
- [x] **5. Pruebas y documentos** (2026-12-05): e2e completa (208 pasan, 3 saltadas por diseño), 1384 de la app y tipos; Chile en `FUENTES-DE-DATOS.md` y `HONGOS.md`. Las fuentes CC BY-NC (INFOR/FAO) quedan marcadas `nonCommercial` (GBIF no: solo cantidades); RELEVO.

## Decisiones del dueño (2026-12-05: «sí a todo»)

1. Primera pasada: las 26 compartidas que están en Chile; las 3 dudosas, afuera.
2. Una sola ficha para *A. gemmata*/*A. toxica*, que en Chile se muestra como *Amanita toxica*.
3. Fichas nuevas: loyo (con aviso de En Peligro), pique (solo cocido), hongo liebre («sin confirmar») y chicharrón de monte (tóxico). La callampa morada (*Lepista nuda*) va como aviso en «Qué hacer»; *Amanita rubescens* y *Lepiota locaniensis*, afuera.
4. ARS Medica (CC BY-SA) e INFOR/FAO (CC BY-NC-SA): se citan datos con crédito, sin copiar textos; INFOR/FAO va marcado no comercial.
5. «Qué hacer» en Chile: solo lo confirmado allá (urgencia inmediata o CITUC, guardar una muestra, cocinar no destruye las toxinas); sin «no provocar el vómito».
6. y 7. Pedidos a CONAF/SBAP, al CITUC y al Dr. Palfner: borradores sin enviar; los manda el dueño desde contacto.vikarg@gmail.com.
