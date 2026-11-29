# Hongos (pedido del dueño, 2026-11-28)

Sección nueva dentro de Plantas, con su propio grupo en el inicio: **Hongos** (lista y ficha) y **Hongos en mi zona** (registros de GBIF por departamento). Argentina primero.

## Regla de la sección

**Los hongos no son fáciles de identificar y no se comen por una foto.** Está en el aviso fijo arriba de cada pantalla (corto, con «Por qué no alcanza con una foto» en un desplegable), en la etiqueta de los comestibles («Comestible (se confunde)») y en el orden de cada ficha. Después de la revisión de UX (2026-11-29, `vikarg-ux`):

- **«¿Alguien comió un hongo?»** (`FungiEmergency`): cuatro pasos cortos y los botones para llamar al Centro Nacional de Intoxicaciones (0800-333-0160) y al 107, en la lista, la zona y las fichas de comestibles. **No depende del paquete**: anda aunque no se haya bajado nada.
- **Mortales y tóxicos:** recuadro rojo (sección con título) con qué hacer y los botones para llamar; primero «Qué hacer», «Cuándo aparecen los síntomas» (resaltado: los más graves tardan horas y la persona se siente bien) y los síntomas, y después cómo reconocerlo.
- **Comestibles:** **«Con qué se confunde» antes que cualquier otro dato** (y antes que la foto), resaltado.
- Los datos de consulta (dónde crece, zonas, temporada, normas, animales, supervivencia) van plegados al final de la ficha.
- «Antes de juntar hongos»: generalidades con fuente (no hay trucos caseros, la cocción no quita las toxinas mortales, qué llevar a la guardia).
- Los mortales van primero y abiertos; los comestibles, al final.

## Datos

- **Paquete:** `fungi-AR.json`, un archivo aparte que se baja **junto con las plantas silvestres** (mismo botón de la hoja en Ajustes → País, que ahora dice «Plantas y hongos»; `plantsFiles` en `emergency/countryDownload.ts`). Comparten zona, fuente y avisos, y así no se duplica la maquinaria de descarga.
- **Generador:** `node tools/fungi-data/build.mjs ~/vikarg-fishing-work/hongos` (fichas `especies-*.json`, créditos `imagenes-*.json`, fotos `listas/<id>.webp` de 720×480, `generalidades.json`). Las fotos van a `app/public/fungi/`.
- **Zona:** `node tools/fauna-data/occurrences.mjs ~/vikarg-fishing-work/hongos Fungi` (cantidades de registros de GBIF por departamento desde 1990; mapa de registros, no de distribución).
- **Fuentes:** Ministerio de Salud, Centro Nacional de Intoxicaciones, CIEFAP, INTA, CONICET y universidades, con organismo, enlace, fecha y licencia por dato (`docs/FUENTES-DE-DATOS.md`); fotos de Wikimedia Commons o iNaturalist (CC0, dominio público, CC BY o CC BY-SA) con autor y licencia.
- **Código:** `app/src/modules/fungi/` (`fungi.ts`, `FungiPages.tsx`), ícono propio `app/src/ui/icons/Mushroom.ts`.

## Falta

- De la revisión de UX quedaron sin hacer (baja prioridad): etiquetas de grupo más grandes, títulos de grupo más visibles y una etiqueta visible en el buscador.

- Validación de alguien que sepa de micología (las fichas son de fuentes leídas, no de un experto).
- Otros países.
