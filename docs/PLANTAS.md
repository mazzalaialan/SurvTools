# Plantas (pedido del dueño, 2026-11-28)

La sección «Huerta» pasa a ser **«Plantas»** (las rutas `/garden/...` y los datos no cambian), con dos grupos:

1. **Huerta** (lo que ya existe): calendario de siembra, canteros, cultivos con foto, avisos de helada y riego.
2. **Plantas silvestres** (nuevo), para identificar:
   - **Venenosas y tóxicas** (silvestres, naturalizadas, de jardín; y las que se confunden con comestibles), con síntomas, qué hacer y el Centro Nacional de Intoxicaciones (0800-333-0160). Nunca dosis ni remedios caseros.
   - **Comestibles silvestres** (nativas y naturalizadas: calafate, chañar, mistol, rosa mosqueta, verdolaga, ortiga…), siempre con «con qué venenosa se confunde» y si es protegida (no recolectar).
   - **Frutales y plantas con frutos comestibles** (higuera, níspero, membrillo, morera, cítricos…).
   - **Plantas en mi zona**: registros de GBIF por departamento (como «Fauna en mi zona»), con el mismo aviso de que no es un mapa exacto.

**Descarga aparte** (como Fauna y Pesca): `app/public/data/plants-AR.json`, con su botón con una hoja en Ajustes → País y la oferta de bajarlo al entrar a la sección. Datos de trabajo en `~/vikarg-fishing-work/plantas/` (`especies-venenosas.json`, `especies-comestibles.json`, fotos en `listas/`). Fuentes: Ministerio de Salud, SIB, Flora Argentina (Darwinion), INTA, universidades; los libros de la biblioteca (`~/vikarg-library/books/`) se usan como referencia y se citan, con texto propio (casi todos con derechos reservados). Fotos CC0, CC BY o CC BY-SA con crédito.

**Más adelante: hongos**, siempre aclarando que NO son fáciles de identificar y que una confusión puede matar (en la biblioteca está «Fungi Austral»).

**Chile (2026-12-05, sin publicar):** `plants-CL.json` con 95 especies (62 compartidas con Argentina y 33 propias), «qué hacer» con el CITUC y Salud Responde, «En mi zona» por provincia (límites de la BCN). Las fichas comunes están en `plants-especies.json`; lo de cada país (qué hacer, hábitat, temporada, regiones o provincias, nombres locales y presencia) va en `plants-<país>.json`. Se arma con `tools/plants-data/prepare-cl.mjs`, `textos-cl.mjs` y `build.mjs`. Plan y dudas en `docs/investigaciones/chile-plantas.md`; fuentes en `FUENTES-DE-DATOS.md`.
