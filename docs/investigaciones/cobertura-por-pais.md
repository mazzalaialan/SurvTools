# Qué está hecho solo para Argentina y le falta a los demás países

Relevamiento del 2026-12-03, pedido del dueño. Países de la app: AR, CL, UY, BO, PE, PY y BR (`Country` en `app/src/core/settings/settings.ts`).

**Cómo se hizo:** dos búsquedas por todo el código (módulos, datos, generadores y servidor) más una verificación a mano de los puntos clave. Es solo análisis: no se cambió código.

Complementa `docs/PAISES-E-IDIOMAS.md`. Esa guía dice qué tocar para sumar un país a la infraestructura; esta lista dice **qué contenido** quedó argentino. **No hay números de teléfono inventados**: donde falta uno dice «a verificar».

> Ojo con el nombre de los archivos: en los JSON que van dentro de la app (`fire-AR`, `shelter-AR`, `farm-AR`, `hydro-AR`, `traps-AR`), `-AR` quiere decir «texto en español» (`tools/sourced-data/build.mjs` los junta con `-en` y `-pt`). Igual, su **contenido** es argentino. En cambio, en `app/public/data` (`fauna-AR`, `fish-AR`, `plants-AR`, `fungi-AR`), `-AR` sí es el país.

## 0. Errores que ya ve gente de otros países (arreglar primero)

**Hechos el 2026-12-03** (los puntos 1 a 5):
- las claves de Brasil, con una prueba que controla las claves armadas con el país para los 7 países (`locales.test.ts`);
- el aviso del clima nombra al servicio de cada país con su enlace (`legal.other`);
- los botones y textos de llamada de plantas, hongos, fauna, fuego y cianobacterias usan `countryHelp` (`firstAid/guides/types.ts`), con el componente `PoisonCallButtons` y pruebas en `countryHelp.test.ts`. Si el país no tiene centro toxicológico cargado (BO y PY), queda la ambulancia como botón principal. La voz dice «llamar emergencias», que anda en todos los países;
- los textos push son neutros («el servicio meteorológico de cada país (en Argentina, el SMN)»);
- los créditos de Licencias están completos (DMC, INUMET, INMET, SNAP, MADES, CNUC, CNES, Ministerio del Interior y ASSE, radios públicas).

**Queda del punto 0:** el 6 (`update-data.sh` y Brasil), porque toca la actualización de datos de producción y hay que probarlo con cuidado. Abajo queda el detalle original de cada punto.

1. **En Brasil se ve el nombre de la clave en vez del texto.** Faltan en `es`, `en` y `pt`:
   - `emergency.localNoteBR` (`emergency/ContactsPage.tsx:339`);
   - `radio.park.noRadioBR` (`RadioPage.tsx:544`);
   - `radio.park.sourceOfBR` (`RadioPage.tsx:583`).

   Verificado: no existen. Conviene una prueba que recorra los 7 países por cada clave armada con `${country}`.
2. **Aviso legal del clima argentino en otros países.** `ui/OfficialWeatherNotice.tsx:14-21` muestra `legal.smn` («territorio argentino» y el enlace al SMN) en todo país que no sea Brasil. Faltan:
   - el texto y el enlace de las alertas oficiales de CL (DMC), UY (INUMET), BO y PE (SENAMHI) y PY (DMH);
   - mientras tanto, un texto neutro: «las alertas oficiales son las del servicio meteorológico de tu país».
3. **Botones de llamada con números argentinos fijos.** Los números de cada país **ya están cargados**: `CALLS[country]` y `POISON_NAME` en `firstAid/guides/types.ts:61-87`, y `NATIONAL_NUMBERS` en `emergency/national.ts`. Estos botones no los usan:

   | Dónde | Hoy | Debería |
   |---|---|---|
   | Hongos (`fungi/FungiPages.tsx:130,133,353,356`) | CNI 0800-333-0160 y 107 | toxicología y ambulancia del país |
   | Plantas (`plants/PlantsPages.tsx:306,309`) | ídem | ídem |
   | Fuego, «Incendio: llamá» (`fire/FirePages.tsx:123,126`) | 100 y 911 | bomberos y emergencias del país (CL 132, BR 193, UY 104, PY 132, BO 119, PE 116) |
   | Textos de es.json: `plants.callCni`, `plants.call107`, `plants.notice*`, `plants.poisonCall`, `fungi.emergency.call`, `fungi.notice`, `fungi.dangerCall`, `fauna.noticeHealth`, `fire.call.*` | números argentinos dentro del texto | texto con `{{number}}` |
   | Cianobacterias, `navigation.cyano.guide.symptoms` | «llamá al 107 o al 911», también en puntos de Uruguay | número del país |
   | Voz de primeros auxilios, `guides.voiceAnswer.help` | «llamar 911» | el número del país (en CL, BO, PE y BR la frase hoy no marca) |

4. **Textos de los avisos push con organismos argentinos para todos** (`core/notifications/format.ts:49,52,58,61,69,76`): «del SMN», «sin revisar por el INPRES», «Defensa Civil y Prefectura». El texto se elige por idioma, no por país. El portugués ya es neutro.
5. **Créditos incompletos en Licencias:**
   - `licenses.credit.weather` nombra solo SMN y SENAMHI, aunque se usan DMC, INUMET e INMET;
   - `licenses.credit.parks` no nombra MADES/SINASIP (PY), SNAP (UY) ni CNUC/MMA (BR);
   - faltan las radios públicas de UY, PY, BR y CL, y los datos de salud de BR (CNES) y UY (Ministerio del Interior, ASSE).

   **Es una obligación de las licencias (crédito visible), no un detalle.**
6. **`update-data.sh` no regenera nada de Brasil** (paquetes, parques ni servicios), ni el `emergency-data.json` de AR ni `repeaters-CL.json` (`server/src/data/update-data.sh:66-84`).

## 1. Emergencias, llamadas y mensajes

**Lo que ya está bien:**
- números nacionales de los 7 países, con fuente;
- la tarjeta de emergencia y «Mi ubicación» usan los números del país;
- la licencia de radioaficionado está para los 7.

**Lo que falta por país** (lo marcado «a verificar» hay que investigarlo con vikarg-investigador):

| Tema | Falta |
|---|---|
| **Toxicología en los botones** (`CALLS`) | **BO y PY no tienen `poison`**: el botón no sale, aunque `POISON_NAME` nombra al CIATOX y al CNTox. PY tiene número sin confirmar; BO no tiene número (a verificar). |
| Toxicología infantil y quemados | Solo AR (`poisonKids`, `burns`). Equivalentes en otros países: a verificar. |
| Números nacionales | CL: SENAPRED y rescate de montaña. UY: SINAE. BO: VIDECI y rescate. PE: DICAPI. PY: Prefectura. BR: salvamento de la Marinha. Todos a verificar. |
| Serpientes (`firstAid/guides/types.ts`, `SNAKES` y `ANTIVENOM`) | **Hecho** (`969628cf`): la lista y dónde está el antiveneno, en los siete países. |
| Antiveneno | No hay centros de antivenenos de ningún país (ni INPB/ANLIS en AR ni Butantan en BR). Sería una lista por país en la guía de mordeduras. |
| Fuentes de primeros auxilios | Solo MSAL (AR). Cotejar con los ministerios de los demás para lo que cambia por país (serpientes, alacrán, botiquín). |
| Obras sociales (`insurers.ts`) | **Hecho** (2026-12-18): los siete países. En PY solo IPS, las sanidades y tres prepagas conocidas (no hay un padrón público a mano); se puede escribir cualquier otra. |
| Detección ciudad o agreste (`guides/detect.ts`, `isEmergencyCare`) | **Hecho** (2026-12-18): BR (pronto-socorro, UPA, unidade mista), CL (SAPU, SAR, SUR) y PE (centro de salud con internación); la policlínica ya no cuenta como guardia (en UY y BR es atención primaria). La CESFAM no cuenta (sin guardia). |
| Texto de «Cercanos» sin conexión (`NearbyPage.tsx:279`) | Solo AR (nombra Gendarmería y Prefectura). |
| Altura de calle de la dirección | Solo AR (Georef, `/api/address/ar`). Los demás, solo OSM. |
| Frecuencias de montaña (`RadioPage.tsx:76-88,272`) | Solo AR y CL. BO y PE andinos: a verificar. |
| Repetidoras oficiales | Solo CL (SUBTEL). AR (ENACOM) y los demás: a verificar. La importación (`repeaters.ts:180,192`) reconoce Chile y Uruguay y da todo lo demás por AR. |
| Radio pública por internet | BO (Patria Nueva): sin fuente oficial (revisado el 2026-12-18: patrianueva.bo, radioillimani.bo y comunicacion.gob.bo no responden, redpatrianueva.bo redirige a un casino, Bolivia TV no tiene radio; solo agregadores, que no se usan). PE: decidido que no (derechos reservados). |
| Textos de radio | `radio.mountainNote`, `radio.securityNote` («en Argentina», Gendarmería) y `radio.distress.marine.desc` («la escucha Prefectura Naval»). |
| Parques sin teléfono | BR (CNUC) no tiene ningún teléfono ni radio. BO, PY y UY solo tienen el de la sede central. |

## 2. Fuego (pedido especial del dueño)

**Hoy es todo argentino.** `fire-AR.json` va dentro de la app y no mira el país.

**Lo universal** se queda como está, porque son técnicas del FM 3-05.70 y del CDC:
- el triángulo del fuego, el lugar y los materiales;
- las armas de fogata y los métodos de encendido;
- mantener, guardar y llevar brasas, y apagar;
- los errores comunes y qué no quemar;
- hervir, cocinar, señales, calor y carbón.

**Lo argentino**, que tiene que pasar a depender del país:

| Parte (clave del JSON) | Hoy | Por país |
|---|---|---|
| `law` | Ley 26.815 (Manejo del Fuego) | CL: Ley de Bosques, Código Penal y CONAF; UY: Ley Forestal y Dirección Nacional de Bomberos; BR: Código Florestal, PrevFogo e ICMBio; PY: INFONA; BO: ABT; PE: SERFOR. A verificar. |
| `nationalPhones` | 911, 100, 103 y 107 | Del país (`national.ts`), sin repetirlos en el JSON. |
| `provinces` | 10 provincias con normas y teléfonos (selector de las 24 provincias, `fire.ts:133`) | Selector de regiones o estados por país, con sus normas donde haya fuente. |
| `seasons` | Calendario del SNMF por región argentina | CL: temporada de CONAF por región; BR: período de prohibición por estado; el resto, a verificar. |
| `regions` y `woodRules` | 7 regiones de leña argentinas | Las leñas son por ecorregión, no por país: se pueden **compartir**. El oeste argentino sirve para el centro-sur de Chile, el NEA para Paraguay y el Litoral para Uruguay. Hace falta asignar la región por ecorregión o por latitud, como la huerta, y sumar lo propio (Atlántica, Cerrado y Amazonía en BR; altiplano). |
| `parks` | Reglas de fuego de la APN | Las de CONAF, SERNANP, SERNAP, SNAP, SINASIP e ICMBio. |
| `escaped` y `wildfire` | Revisar | Si nombran organismos argentinos, pasar al número del país. |
| Ubicación (`provinceAt`, `fire.ts:165`) | Descarta lo que no es AR | Que devuelva el país y su región de primer nivel (los contornos ya están en el mapa base). |
| Ajuste `fireProvince` | Provincia argentina | País más región. |

**Orden sugerido:**
1. Botón de llamada con los números del país (punto 0.3).
2. Texto neutro cuando el país no tiene normas cargadas: «consultá la autoridad de tu país», con el organismo nombrado.
3. Leñas por ecorregión.
4. Normas y temporadas de Chile, el país más parecido y con más fuentes (CONAF).
5. Brasil.
6. El resto.

## 3. Módulos de contenido

| Módulo | Hoy | Qué falta |
|---|---|---|
| **Fauna** (caza, fichas, «En mi zona», trampas) | Solo AR: `FAUNA_COUNTRIES = ['AR']` (`fauna.ts:112`), 212 fichas y 24 jurisdicciones. El mapa filtra `country === 'AR'` (`FaunaPages.tsx:143`). | Normas de caza por país (CL: SAG, Ley 19.473; UY: MGAP; BR: IBAMA y estados; a verificar). Límites de 2.º nivel por país. Presencia GBIF por país. Categoría de amenaza nacional (CL: RCE). Las trampas citan la Ley 22.421 («en Argentina»). |
| **Pesca** | Solo AR: `FISH_COUNTRIES = ['AR']`, 78 especies y 689 tramos con el Reglamento Patagónico y el Litoral. Mariscos: reglas de 14 jurisdicciones argentinas. | CL: Sernapesca, Ley 20.256, licencia y vedas por región. UY: DINARA. PY, BO, PE y BR: sus organismos. Ríos de OSM de cada país (`prepare.sh` usa el extracto argentino). Marea roja fuera de Chubut (CL: Seremi de Salud y Sernapesca). |
| **Plantas y hongos** | Solo AR (`PLANTS_COUNTRIES` y `FUNGI_COUNTRIES = ['AR']`). | Presencia por país. El Catálogo del Cono Sur (Darwinion) ya cubre CL, UY, PY y el sur de BR. **Dependen del paquete de fauna**: «En mi zona» usa la geometría de departamentos de `fauna-AR.json` (`PlantsPages.tsx:9-10`, `FungiPages.tsx:9-10`). Hay que sacar esa geometría a un archivo de límites propio de cada país. |
| **Granja** | Solo AR: 41 reglas (RENSPA, SENASA, DT-e, Código Alimentario), aviso al SENASA, Censo Agropecuario 2018 por provincia y calendario por región argentina (`plan.ts:132-142`). Se importa sin mirar el país. | Organismo sanitario de cada país: SAG (CL), MGAP (UY), SENASAG (BO), SENASA (PE), SENACSA (PY), MAPA (BR). Regiones del calendario y censos por país. Mientras tanto, ocultar las reglas argentinas fuera de AR, o avisar que son de Argentina. |
| **Huerta** | Zonas del INTA. UY toma la Pampeana, PY el NEA y CL zonas argentinas por latitud. | `zoneFor` devuelve `null` para BO y PE (`calendar.ts:445`) **aunque ya existen** `vallesBolivia`, `tropicoBolivia` y `sierraPeru`: es una inconsistencia. Calendarios propios: INIA de CL, UY y PE, y Embrapa de BR. Plagas «denuncia al SENASA» (3) e hidroponía (Ley 27.231 y CAA): organismo por país. |
| **Refugios** | Casi universal. Cita la Ley 26.331 (bosque nativo), el acampe de la APN y el CIAV de Bariloche. | Acampe en parques de cada país y centros de avalanchas de CL. |
| **Clima y mapa** | Radar SINARAME solo AR; el doble chequeo de la lluvia con radar, solo AR. | Alertas oficiales de **Paraguay (DMH): no hay**. Volcanes de SERNAGEOMIN de CL completo y BO. Rayos: **BR al este de 45°O queda afuera** (`lightning/glm.ts:21`: Río, Salvador, Recife). Ceniza (SIGMET): el este de BR. |
| **Ríos y mar** | INA (AR) con pronóstico y push; BR con push; BO, PY y UY sin push. | **CL (DGA) y PE (SENAMHI): sin datos de ríos.** Push de crecida de BO, PY y UY. Mareas oficiales solo AR y UY (CL: SHOA; PE: DHN; BR: Marinha). Pronóstico marino de AR, PE y BR. |
| **Alertas biológicas** | Cianobacterias AR y UY; fecales BR y Montevideo; mosquitos BR. | Los demás países (ver el punto 2 de PENDIENTES). |
| **Geología** | Base de los 7 países; detalle fino AR, UY, BR y PE. | CL, BO y PY. |
| **Vegetación fina** | CL (pisos) y el Bosque Andino Patagónico de AR. | El resto. |
| **Sismos y tsunami** | USGS global. | Fuentes nacionales: CSN (CL), IGP (PE), OSC (BO) y aviso de tsunami SHOA (CL) y DHN (PE). A verificar. |

**Sin dependencia de país:** astronomía, recomendaciones, inventario, nudos y entrenamiento. La biblioteca tiene material de Chile, Uruguay y Perú, y nada de Brasil ni Paraguay.

## 4. Especies compartidas entre países: no duplicar fotos ni fichas

**Pregunta del dueño:** si se hace la fauna de Chile, muchos animales son los mismos del oeste argentino (puma, guanaco, cóndor, huemul, zorro culpeo). No tienen que duplicarse las fotos ni las fichas.

**Cómo es hoy:**
- **Fotos:** una carpeta por sección, la misma para todos los países: `app/public/{fauna,fish,plants,fungi}/<id>.webp`. `app/scripts/pack-photos.mjs` mete **toda** la carpeta en un ZIP (fauna: 15,3 MB, 212 fotos) y `pendingPhotos` (`core/storage/packPhotos.ts:50-58`) baja el ZIP la primera vez y después solo lo cambiado.
- **La ficha está pegada al país:** cada `fauna-AR.json` trae la ficha completa (texto en español, fuentes, traducciones), con la presencia (`presence: {Provincia: {Departamento: n}}`) y lo legal de Argentina (zonas de caza, amenaza nacional) **dentro de la misma especie**.
- **Ya hay duplicados:** los 17 mariscos están en `fauna/pancora.webp` y en `fish/shellfish-pancora.webp`.

**Hecho para Argentina (2026-12-04):** las cuatro secciones tienen catálogo común (`fauna-`, `fish-`, `plants-` y `fungi-especies.json`) y paquete del país (`<sección>-AR.json`), con la separación en `tools/lib/species-split.mjs` y la unión en `app/src/modules/species/`. Los límites van en `limites-AR.json` (`app/src/modules/regions/`, también para Plantas, Hongos y Granja). Las fotos se bajan según los paquetes guardados. Los mariscos de Pesca usan la ficha y la foto de Fauna, sin copias. Puntos 1, 2, 3, 5 y 6 hechos. Del 4 (un solo origen de fotos por id) queda que un generador de otro país no pise una foto con el mismo id.

**Propuesta: separar «qué es la especie» de «qué pasa con ella en cada país».**

1. **Catálogo común de especies** por sección (`fauna-especies.json`, `fish-especies.json`, etc.), con el mismo `id` de siempre. Lleva lo que no depende del país:
   - nombre científico;
   - descripción y cómo reconocerla;
   - dieta, peligro y uso en supervivencia;
   - la foto y su crédito;
   - las traducciones;
   - el estado UICN.

   Una sola ficha y una sola foto por especie: el puma es el mismo en Neuquén y en Aysén.
2. **Paquete por país** (`fauna-AR.json`, `fauna-CL.json`), que solo lista lo propio:
   - qué ids están en el país;
   - su presencia por región o departamento;
   - nombres locales (en Chile, «culpeo» y «chilla»; en Argentina, «zorro colorado» y «zorro gris»);
   - la categoría de amenaza nacional;
   - las normas de caza o pesca;
   - las fuentes del país.
3. **Las fotos se bajan por lo que nombra el paquete:** `pendingPhotos` filtra por los ids que lista `fauna-<país>.json`, y no baja el ZIP entero. Quien baja Chile y Argentina comparte las fotos del puma: se bajan una vez. El ZIP entero queda como respaldo, o se parte por región si conviene.
4. **Generadores:** un solo origen de fotos por id. Hoy cada generador hace `copyFileSync` a `public/<dir>/<id>.webp` (`tools/fauna-data/build.mjs:157,173`). Si Chile trajera otra foto con el mismo id, pisaría la argentina. Fauna ya tiene `alias.json`/`canon` para unificar ids: se usa el mismo mecanismo en todos.
5. **Mariscos:** que pesca use las fichas y fotos de fauna (o al revés) y se borre la copia `shellfish-*`.
6. **Límites de 2.º nivel en un archivo aparte por país** (comunas o provincias de CL, departamentos de UY, etc.), que hoy vive dentro de `fauna-AR.json`. Lo usan fauna, plantas, hongos y granja.

**Qué se gana con Chile:** para las especies compartidas solo hay que cargar la presencia en Chile, el nombre local y lo legal (SAG). La ficha y la foto ya están. Lo mismo para plantas: el Catálogo del Cono Sur ya da la presencia por país.

**Cuidado:**
- una ficha escrita «para Argentina» («En Argentina vive en…», «regulado por cada provincia») tiene que pasar ese texto al paquete del país o volverse neutra. Hay que revisarla ficha por ficha al separar (la ficha del antílope negro, por ejemplo, habla de La Pampa);
- **no cambiar los ids**, porque los usan los favoritos, el historial y los enlaces.

## 5. Orden recomendado

1. **Errores visibles (punto 0):** claves de Brasil, aviso del clima, botones y textos de llamada con los números del país, push neutros, créditos y `update-data.sh`. Cerca de 1-2 días.
2. **Fuego que dependa del país** (punto 2, pasos 1-3): llamada, texto neutro y leñas por ecorregión.
3. **Toxicología de BO y PY y serpientes por país:** primero investigar con vikarg-investigador, porque es dato de salud y no se inventa.
4. **Separar catálogo común y paquete por país** en fauna, pesca, plantas y hongos, más límites de 2.º nivel por país y fotos filtradas por paquete. Es la base para todo lo que sigue; conviene hacerlo con Argentina sola y sin cambiar lo que ve la gente.
5. **Chile** como primer país de contenido: fauna (SAG), pesca (Sernapesca), plantas y hongos (Darwinion y GBIF), fuego (CONAF), refugios. Es el que más especies comparte con Argentina y el que más fuentes abiertas tiene.
6. **Uruguay y Paraguay** (comparten mucho con el Litoral y el NEA), **después Brasil sur** y **al final Bolivia y Perú**.
7. **Granja y huerta por país** cuando haya fuentes de cada organismo (SAG, MGAP, INIA, Embrapa…). Mientras tanto, avisar que las reglas son de Argentina.

En cada país hay que investigar primero las fuentes y su licencia con vikarg-investigador, y anotarlas en `docs/FUENTES-DE-DATOS.md` antes de cargar datos.
