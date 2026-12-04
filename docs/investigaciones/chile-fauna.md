# Chile en Fauna: plan por etapas

Punto 15 de `docs/PENDIENTES.md`: Chile como primer país de contenido, empezando por Fauna con el catálogo común (`docs/investigaciones/cobertura-por-pais.md` §3-§5). Plan aprobado por el dueño el 2026-12-04.

**Regla de trabajo:** una etapa por vez. Cada etapa termina con su commit y una línea en el RELEVO de `PENDIENTES.md` antes de abrir la siguiente, para que un corte de sesión no deje trabajos a medias. Al cerrar una etapa, marcala acá con su commit.

## Decisiones del dueño (2026-12-04)

- **2.º nivel de Chile:** provincias (56), con regiones como 1.º nivel. Es el nivel 2 de GADM, el mismo que GBIF asigna a cada registro, así que la presencia se calcula como en Argentina.
- **Especies en la primera pasada:** las compartidas con Argentina, más las cazables y las peligrosas de Chile. El relevamiento completo queda para después.
- **Textos del catálogo:** `habitat_distribucion` y `origen` pasan al paquete de cada país; Argentina queda igual. El resto de los campos se revisa solo en las fichas de especies que están en Chile.

## Etapas

- [x] **0. Fuentes y licencias** (hecho 2026-12-04: 89 compartidas, 31 nuevas, 14 a verificar; reglamento DS 5/1998, RCE, límites de la BCN; ver el final de `FUENTES-DE-DATOS.md`). (vikarg-investigador, sin código). Caza: Ley 19.473 y el reglamento del SAG (especies cazables, temporadas, cupos por región, permiso). Amenaza nacional: RCE (MMA). Límites de regiones y provincias, con su licencia. Lista de especies: compartidas, cazables y peligrosas. Salida en `~/vikarg-fishing-work/fauna/chile/`; resumen en `docs/FUENTES-DE-DATOS.md`.
- [x] **1. Límites:** `limites-CL.json` (regiones y provincias), con vecinos como en Argentina. Hecho 2026-12-04: `tools/fauna-data/limits-cl.mjs` (BCN, 16 regiones, 56 provincias, 312 KB, sin lo antártico al sur de 60°S); lector de shapefile en `tools/lib/shp.mjs` y geometría común en `tools/lib/limits.mjs` (Argentina verificada igual). Chiloé e Isla de Pascua sin vecinos (islas). La app todavía no lo usa (etapa 4).
- [x] **2. Generadores por país** (hecho 2026-12-04, ver notas): `occurrences.mjs` y los límites reciben el país; `build.mjs` arma el catálogo común con los dos países y escribe `fauna-AR.json` y `fauna-CL.json`. Una foto con un id existente no se pisa (si es distinta, el generador corta).
- [x] **3. Textos** (3a, 3b, 3c-1 y 3c-2 hechas, ver notas): `habitat_distribucion` y `origen` al paquete del país (Argentina verificada igual campo por campo); textos de Chile nuevos; revisión de las demás fichas de especies presentes en Chile.
- [ ] **4. App:** `CL` en `FAUNA_COUNTRIES`, mapa por país, caza por región y provincia (`levels`), trampas con la ley del país, textos es y en.
- [ ] **5. Pruebas y documentos:** e2e una vez al final; `FUENTES-DE-DATOS.md` y `PENDIENTES.md`. Sin publicar.

Pesca (Sernapesca), plantas, hongos y fuego de Chile van en sesiones aparte.

## Notas de la etapa 0

- **Límites:** BCN, Mapoteca (uso libre citando a la BCN), Regiones.zip y Provincias_Final.zip en Web Mercator. GADM (lo que usa GBIF) tiene 55 provincias: Iquique y Tamarugal van juntas como «Tarapacá», así que los registros de GBIF de esa unidad se reparten a las dos. GADM no se redistribuye: solo se usan sus nombres.
- **Caza:** las protegidas en Chile (coipo, culpeo, chingue, quique, puma, guanaco) no son cazables aunque en Argentina sí. Sin cupo: conejo, liebre, jabalí, ciervos exóticos, castor, visón, rata almizclera; chilla solo en Tierra del Fuego.
- **Conflicto:** caiquén y canquén figuran cazables en el art. 5, pero la Ley 21.600 prohíbe cazar especies amenazadas. Hasta aclararlo, la app los muestra como no cazables, con la nota.
- **Fotos nuevas:** Commons, muchas CC BY-SA, como las de Argentina (con crédito en la ficha).

## Notas de la etapa 2

- **2a, presencia (hecho 2026-12-04):** `COUNTRY=CL node tools/fauna-data/occurrences.mjs ~/vikarg-fishing-work/fauna/chile` → `chile/gbif/presencia.json` (117 de 120 especies). GBIF ya separa Iquique y Tamarugal, y todos los nombres de GADM encontraron su provincia. Sin coincidencia en GBIF, igual que en Argentina: visón («Neogale vison»), almeja de río (género) y tábano (familia). Con 0 o 1 provincia: chinchilla y mosquito Aedes (registros sin provincia: Isla de Pascua), cuis chico (0 registros: revisar si está en Chile), paloma de alas blancas, chirihue y escorpión chileno (muy pocos registros), y las marinas.
- **2b, paquete (hecho 2026-12-04):** `node tools/fauna-data/build-cl.mjs ~/vikarg-fishing-work/fauna/chile` → `fauna-CL.json` (16 regiones, cada una con una zona: su zona del reglamento, art. 5 con cupo y temporada `MM-DD`, dañinas del art. 6 con sus restricciones; 120 especies con presencia, nombres en Chile, origen y RCE). Excepciones: tórtola solo en Atacama en el norte y 30 en Coquimbo; canquén y juarjual solo en Magallanes en la Zona Austral; chilla solo en Tierra del Fuego; cabra, coatí y zorzal dañinos en Juan Fernández; biguá y jote dañinos en zonas urbanas del norte. Caiquén y canquén, como protegidos (`protectedSpecies`). El «pato criollo» del art. 5 no se carga (lectura dudosa). Ñuble, como Zona Sur, con aviso. El catálogo común (build.mjs) no se tocó: las 31 nuevas no tienen ficha todavía (etapa 3).

## Notas de la etapa 3

- **3a, hábitat y origen al paquete del país (hecho 2026-12-04):** `build.mjs` los pasa a `fauna-AR.json` (las 212 fichas unidas, verificadas iguales). Los 17 mariscos de Pesca los toman ahora de su propio paquete: se agregaron a `fish-AR.json` con los mismos valores (lo mismo que daría `ownAgainst` al regenerar Pesca) y se subió su `generatedAt` para que los teléfonos lo actualicen.
- **3b, fichas nuevas (hecho 2026-12-04):** 31 fichas (20 aves y 11 de otros grupos, vikarg-investigador) en `chile/fichas-nuevas.json`, con foto de Commons en `chile/imagenes/<id>.webp` (720 px) y crédito en `chile/imagenes.json`. `build.mjs` las suma al catálogo común (243 fichas; las 212 de Argentina, iguales) sin meterlas en `fauna-AR.json`, y corta si un id ya existe. `build-cl.mjs` toma de cada ficha el origen, el hábitat en Chile y los otros nombres. Decisiones y avisos:
  - **Ids cambiados** (el catálogo es común y el nombre chileno nombra otra especie en Argentina): `pato-real` → `pato-overo`, `mirlo` → `tordo-renegrido`, `tordo` → `tordo-patagonico`, `coati-juan-fernandez` → `coati` (lo de Juan Fernández es del país). Cambiados en `especies.json`, `amenaza.json` y `presencia.json` (con `.bak`). En la app se ven los nombres chilenos (`nombre.es`).
  - **Paloma de alas blancas:** el reglamento dice *Zenaida asiatica*, pero la de Chile es *Zenaida meloda* (separada después). La ficha y la foto son de *Z. meloda*.
  - **`nombre_gbif`** en las nuevas con nombre viejo en el reglamento (paloma, pato real, pato colorado, jilguero, yal, chirihue): GBIF cuenta aparte los registros cargados con un sinónimo. La presencia pasó de 1 a 38.000 registros en la paloma y de 45 a 84.000 en el jilguero.
  - **Escorpión chileno (decidido por el dueño, 2026-12-04): una sola ficha.** La nueva `escorpion-chileno` (*Brachistosternus ehrenbergii*: solo 2 registros, en Arica, y fuera del RCE; ficha casi sin datos y foto de una lámina) se borró, con su foto (guardada en `chile/descartadas/`). En Chile queda la compartida `escorpion-bothriurus` («escorpión chileno»), que allá vale por la familia Bothriuridae (56 de los 59 escorpiones del país). Su presencia se busca en GBIF por la familia (`nombre_gbif` en la lista del país, que `occurrences.mjs` prefiere al de la ficha argentina): pasó de 2 registros a 236 en 34 provincias. El hábitat en Chile se escribe en la 3c. 119 especies en `fauna-CL.json`, 242 en el catálogo.
  - **Sin confirmar:** que la «laucha» del art. 6 sea solo *Mus musculus* (en Chile también se dice de roedores nativos chicos); que *Mepraia spinolai* transmita Chagas en fuente sanitaria (el MINSAL dio 403); y que el chirihue del reglamento (*Sicalis luteiventris*) sea *S. luteola*.
  - Los textos comunes de algunas aves decían «en Chile» en `celo_y_cria`: revisados en la 3c-1.
- **3c-1, textos neutros (hecho 2026-12-04):** `~/vikarg-fishing-work/fauna/textos-neutros.json` (`{ id: { campo: texto neutro } }`, 85 fichas y 155 campos, redactados por un agente con reglas fijas y revisados): `build.mjs` deja el texto original en `fauna-AR.json` y pone el neutro en el catálogo común. Argentina se ve igual (la ficha unida de las 212 especies, verificada igual); Chile ve la versión sin leyes, teléfonos ni organismos argentinos (la Ley 22.421 pasa a «protegida por ley», el 0800 del Posadas a «el centro de toxicología del país», la caza provincial a «la norma del lugar»). Se mantienen las citas de fuentes argentinas para datos biológicos o médicos («guía del Ministerio de Salud de Argentina, 2012»). Quedaron sin agregar las normas propias de Chile (distancias a mamíferos marinos, orca, toxicología del MINSAL): van con las fuentes nacionales.
- **3c-2, hábitat en Chile (hecho 2026-12-04):** `habitat_distribucion` en Chile de las 89 compartidas, con sus fuentes, en `chile/habitat-compartidas-aves.json` (40, de Aves de Chile + GBIF) y `habitat-compartidas-otras.json` (49; RCE para los mamíferos nativos y las tortugas, SAG, MINSAL/OPS, Subpesca, Wikipedia y GBIF), redactados por dos agentes. `build-cl.mjs` los pasa a `fauna-CL.json` con `fuentes` (`uso: «hábitat en Chile»`) y `mergeFauna` suma esas fuentes a las comunes (`append`). Las 119 especies de Chile tienen hábitat; Argentina, igual. Cada entrada trae `dudas` donde hacía falta. Las más importantes, para revisar antes de publicar:
  - **Fuera de rango en GBIF** (el texto sigue a la bibliografía y lo dice): zorrino (registros en Aysén y Magallanes, probablemente chingue patagónico), chingolo y tero en Magallanes, lechucita vizcachera y pato barcino en Arica, gato andino en el centro, lobo fino de Coquimbo a Los Lagos.
  - **Paloma manchada:** la bibliografía da un solo registro en Chile, pero GBIF tiene más de 2.900 en el norte; quedó «estatus incierto».
  - **Cuis chico:** está en el RCE (Aysén y Magallanes), con 0 registros en GBIF y la presencia actual en Magallanes en discusión.
  - **Chinchilla:** GBIF no tiene registros de la especie en Chile, solo del género.
  - **Ciervo dama:** sin fuente de poblaciones silvestres (solo en cercos). Cabra: GBIF no separa las asilvestradas de las de crianza.
  - **Viuda negra** (*Latrodectus* en Chile, especie discutida) y **araña de los rincones** (límite sur discutido).
  - **Nombres en Chile corregidos** en `especies.json` (pedido del dueño, 2026-12-04, según Aves de Chile): pato picazo, «pato negro» (no «pato rinconero»); cormorán imperial, sin «cormorán antártico» (es otra especie).
  - Datos de conocimiento general sin fuente leída: colonia de pingüino magallánico en Puñihuil (Chiloé) y anidación del albatros de ceja negra en Diego Ramírez e Ildefonso.
