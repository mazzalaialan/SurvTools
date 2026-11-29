# Hongos (pedido del dueño, 2026-11-28)

Sección nueva dentro de Plantas, con su propio grupo en el inicio: **Hongos** (lista y ficha) y **Hongos en mi zona** (registros de GBIF por departamento). Argentina primero.

## Regla de la sección

**Los hongos no son fáciles de identificar y no se comen por una foto.** Está en el aviso fijo arriba de cada pantalla, en la etiqueta de los comestibles («Comestible (se confunde)») y en el orden de cada ficha:

- **Mortales y tóxicos:** recuadro rojo con qué hacer y los botones para llamar al Centro Nacional de Intoxicaciones (0800-333-0160) y al 107; «Cuándo aparecen los síntomas» resaltado (los más graves tardan horas: la persona se siente bien y no consulta).
- **Comestibles:** el aviso general primero y **«Con qué se confunde» antes que cualquier otro dato**, resaltado.
- «Antes de juntar hongos»: generalidades con fuente (no hay trucos caseros, la cocción no quita las toxinas mortales, qué llevar a la guardia).
- Los mortales van primero y abiertos; los comestibles, al final.

## Datos

- **Paquete:** `fungi-AR.json`, un archivo aparte que se baja **junto con las plantas silvestres** (mismo botón de la hoja en Ajustes → País, que ahora dice «Plantas y hongos»; `plantsFiles` en `emergency/countryDownload.ts`). Comparten zona, fuente y avisos, y así no se duplica la maquinaria de descarga.
- **Generador:** `node tools/fungi-data/build.mjs ~/vikarg-fishing-work/hongos` (fichas `especies-*.json`, créditos `imagenes-*.json`, fotos `listas/<id>.webp` de 720×480, `generalidades.json`). Las fotos van a `app/public/fungi/`.
- **Zona:** `node tools/fauna-data/occurrences.mjs ~/vikarg-fishing-work/hongos Fungi` (cantidades de registros de GBIF por departamento desde 1990; mapa de registros, no de distribución).
- **Fuentes:** Ministerio de Salud, Centro Nacional de Intoxicaciones, CIEFAP, INTA, CONICET y universidades, con organismo, enlace, fecha y licencia por dato (`docs/FUENTES-DE-DATOS.md`); fotos de Wikimedia Commons o iNaturalist (CC0, dominio público, CC BY o CC BY-SA) con autor y licencia.
- **Código:** `app/src/modules/fungi/` (`fungi.ts`, `FungiPages.tsx`), ícono propio `app/src/ui/icons/Mushroom.ts`.

## Falta

- Validación de alguien que sepa de micología (las fichas son de fuentes leídas, no de un experto).
- Otros países.
