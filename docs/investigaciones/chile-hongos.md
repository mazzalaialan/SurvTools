# Chile en Hongos: plan por etapas

Punto 15 de `docs/PENDIENTES.md`: Chile en Hongos (mortales, tóxicos y comestibles), con el catálogo común (`fungi-especies.json`) y un paquete por país (`fungi-CL.json`), como se hizo con Plantas (`docs/investigaciones/chile-plantas.md`). Pedido del dueño del 2026-12-05.

**Regla de trabajo:** una etapa por vez. Cada etapa termina con su commit y una línea en el RELEVO de `PENDIENTES.md`.

## Cómo está Argentina (2026-12-05)

- 31 fichas en `fungi-especies.json` (2 mortales, 13 tóxicos, 16 comestibles), armadas por `tools/fungi-data/build.mjs` desde `~/vikarg-fishing-work/hongos/`.
- `fungi-AR.json`: origen y presencia de GBIF por departamento de cada especie, más 13 temas generales («Qué hacer y a quién llamar», normas de recolección…) con datos argentinos (CNI 0800-333-0160).
- Viaja en el mismo paquete que las plantas (`countryDownload.ts`, `plantsFiles`); «En mi zona» usa los límites del país (`limites-CL.json` ya existe).
- **A revisar en la etapa 2:** qué textos del catálogo común son argentinos (como `que_hacer`, hábitat y temporada en Plantas) y tienen que pasar al paquete del país.

## Etapas

- [ ] **0. Fuentes, licencias y especies** (investigación, sin código): cuáles de las 31 están en Chile, candidatas chilenas con fuente (toxicidad o uso), centro toxicológico y consejo ante un micetismo (CITUC), normas de recolección (CONAF, SAG, parques), fuentes y licencias. Salida en `~/vikarg-fishing-work/hongos/chile/`.
- [ ] **1. Presencia:** lista de Chile y GBIF por provincia (`COUNTRY=CL`, reino Fungi).
- [ ] **2. Generador por país:** `fungi-CL.json`; lo argentino del catálogo común, al paquete del país.
- [ ] **3. Textos y fichas nuevas de Chile:** temas generales y «qué hacer» con el CITUC; fichas nuevas con foto libre.
- [ ] **4. App:** `CL` en `FUNGI_COUNTRIES`, «En mi zona» por provincia, textos es, en y pt.
- [ ] **5. Pruebas y documentos:** e2e una vez al final; `FUENTES-DE-DATOS.md` y `PENDIENTES.md`.
