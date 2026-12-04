# Chile en Fauna: plan por etapas

Punto 15 de `docs/PENDIENTES.md`: Chile como primer país de contenido, empezando por Fauna con el catálogo común (`docs/investigaciones/cobertura-por-pais.md` §3-§5). Plan aprobado por el dueño el 2026-12-04.

**Regla de trabajo:** una etapa por vez. Cada etapa termina con su commit y una línea en el RELEVO de `PENDIENTES.md` antes de abrir la siguiente, para que un corte de sesión no deje trabajos a medias. Al cerrar una etapa, marcala acá con su commit.

## Decisiones del dueño (2026-12-04)

- **2.º nivel de Chile:** provincias (56), con regiones como 1.º nivel. Es el nivel 2 de GADM, el mismo que GBIF asigna a cada registro, así que la presencia se calcula como en Argentina.
- **Especies en la primera pasada:** las compartidas con Argentina, más las cazables y las peligrosas de Chile. El relevamiento completo queda para después.
- **Textos del catálogo:** `habitat_distribucion` y `origen` pasan al paquete de cada país; Argentina queda igual. El resto de los campos se revisa solo en las fichas de especies que están en Chile.

## Etapas

- [ ] **0. Fuentes y licencias** (vikarg-investigador, sin código). Caza: Ley 19.473 y el reglamento del SAG (especies cazables, temporadas, cupos por región, permiso). Amenaza nacional: RCE (MMA). Límites de regiones y provincias, con su licencia. Lista de especies: compartidas, cazables y peligrosas. Salida en `~/vikarg-fishing-work/fauna/chile/`; resumen en `docs/FUENTES-DE-DATOS.md`.
- [ ] **1. Límites:** `limites-CL.json` (regiones y provincias), con vecinos como en Argentina.
- [ ] **2. Generadores por país:** `occurrences.mjs` y los límites reciben el país; `build.mjs` arma el catálogo común con los dos países y escribe `fauna-AR.json` y `fauna-CL.json`. Una foto con un id existente no se pisa (si es distinta, el generador corta).
- [ ] **3. Textos:** `habitat_distribucion` y `origen` al paquete del país (Argentina verificada igual campo por campo); textos de Chile nuevos; revisión de las demás fichas de especies presentes en Chile.
- [ ] **4. App:** `CL` en `FAUNA_COUNTRIES`, mapa por país, caza por región y provincia (`levels`), trampas con la ley del país, textos es y en.
- [ ] **5. Pruebas y documentos:** e2e una vez al final; `FUENTES-DE-DATOS.md` y `PENDIENTES.md`. Sin publicar.

Pesca (Sernapesca), plantas, hongos y fuego de Chile van en sesiones aparte.
