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
    - la Ley 21.600 (SBAP), art. 108 d, prohíbe «cortar o descepar hongos» en áreas protegidas; falta confirmar desde cuándo rige;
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
- [ ] **1. Presencia:** lista de Chile y GBIF por provincia (`COUNTRY=CL`, reino Fungi).
- [ ] **2. Generador por país:** `fungi-CL.json`; lo argentino del catálogo común, al paquete del país.
- [ ] **3. Textos y fichas nuevas de Chile:** temas generales y «qué hacer» con el CITUC; fichas nuevas con foto libre.
- [ ] **4. App:** `CL` en `FUNGI_COUNTRIES`, «En mi zona» por provincia, textos es, en y pt.
- [ ] **5. Pruebas y documentos:** e2e una vez al final; `FUENTES-DE-DATOS.md` y `PENDIENTES.md`.
