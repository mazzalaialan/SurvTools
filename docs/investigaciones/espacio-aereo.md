# Espacio aéreo / Zonas restringidas (Argentina): informe de investigación

Consultado el 2026-12-20. Descargas en `~/vikarg-airspace-work/` (no tocan el repositorio). Todo es orientativo: la AIP y la ANAC piden usar el material oficial para volar, y GEN 0.1 exige que las publicaciones de terceros indiquen su carácter no oficial.

Niveles: **oficial** = leído en la fuente oficial con fecha; **confirmado** = 2 fuentes independientes; **sin confirmar** = una fuente no oficial; **no verificado** = no pude leerlo en la fuente original.

---------------------------------------------------------------------
## 1. Norma de drones vigente

### Cuerpo normativo y vigencia (oficial)
| Norma | Fecha | Enlace |
|---|---|---|
| Res. ANAC 550/2025 (aprueba RAAC 100 2.ª ed., 101 Abierta y 102 Específica; deroga Res. 880/2019, 885/2019, 319/2025, 334/2025) | Dictada 07/08/2025, BO 08/08/2025 (aviso 329510) | https://www.boletinoficial.gob.ar/detalleAviso/primera/329510/20250808 |
| Res. ANAC 312/2026 (enmienda N° 1 a la RAAC 100: Definiciones, 100.03, 100.04, 100.17) | Dictada 21/05/2026, BO 22/05/2026 (aviso 342275), vigente desde el 23/05/2026 (art. 3) | https://www.boletinoficial.gob.ar/detalleAviso/primera/342275/20260522 |
| Res. ANAC 651/2025 (licencias, Parte 61, incluye piloto de RPAS; no trae reglas de distancia) | BO 19/09/2025 | https://www.boletinoficial.gob.ar/detalleAviso/primera/331607/20250919 |

Notas de acceso:
- Los anexos de la Res. 550/2025 **no se publican en el Boletín Oficial** («pueden ser consultados en la página oficial de la ANAC»). No encontré en el sitio de la ANAC el PDF oficial de la RAAC 100 consolidada. El texto original (Anexo I, IF-2025-88440090-APN-UPYCG#ANAC, 08/08/2025) lo leí en una copia de APADA (gremio): https://apada.org.ar/wp-content/uploads/2026/02/RAAC-PARTE-100.pdf. Confianza: **sin confirmar** como copia, pero el texto de 100.17 coincide palabra por palabra con lo que el anexo oficial de la Res. 312 repite (las partes no modificadas), así que es fiable.
- El anexo de la Res. 312/2026 (IF-2026-51019763-APN-DNSO#ANAC, 3 páginas) lo bajé del BO con el mismo botón de descarga de la página (POST a `/pdf/download_anexo`, seccion=primera, nroAnexo=1, idAnexo=7660496, fecha=20260522): **oficial**. Copia local: `ea/anx312.pdf` y `ea/anx312.txt`.
- La norma se divide en «secciones» (100.xx), no en artículos.
- Lo que la Res. 312 NO toca (por lo tanto queda como en la 550): 100.15 (VLOS, 400 ft, 43 m / 5 km), 100.16, 100.18 (zona libre de RPA). No encontré otra modificación posterior de estas secciones (no verificado que no exista una más nueva en la web de la ANAC).

### Reglas con distancia o zona: texto vigente (Parte 100 con la enmienda 1)

**Sección 100.17 Limitaciones de operación (texto de la Res. 312/2026, oficial).** Los RPA/RPAS no deben operar:
| Inciso | Regla | Dato necesario para dibujarla |
|---|---|---|
| (a) | En la **superficie de aproximación o de ascenso en el despegue de cualquier pista de un aeródromo**, salvo autorización del proveedor ANS (aeródromo con servicio ATS) o coordinación con jefe de aeródromo / propietario / explotador (sin ATS). Aplica a **cualquier aeródromo** (controlado o no, público o privado; el texto dice «cualquier pista de un aeródromo»). | Umbral y rumbo de pista (AIP AD 2.12; Madhel solo trae punto de referencia). Las dimensiones de la superficie salen de RAAC 154 (no verificado en este informe). |
| (b) | A menos de **1/2 NM del límite lateral de un corredor VFR**, salvo coordinación con el ANS. | ENR 6.9 / 6.10 (cartas VFR por debajo de TMA Córdoba y Baires): solo en cartas PDF, sin coordenadas en texto (no verificado el contenido). |
| (c) | **Helipuertos**: dentro de **1 NM del HRP** (punto de referencia del helipuerto) prohibido; entre 1 y 2 NM, no por encima de **150 ft** sobre la elevación del helipuerto (salvo coordinación). | Punto del helipuerto (CSV transporte: 127 helipuertos; Madhel: lista completa de 711 con helipuertos). Se dibuja como 2 círculos. |
| (d) | En corredores visuales y helicorredores de las publicaciones aeronáuticas, salvo coordinación. | ENR 6.9-6.12, solo cartas. |
| (e) | En **zonas prohibidas, restringidas y/o peligrosas** de las publicaciones aeronáuticas. | AIP ENR 5.1 (sección 2). |
| (f) | En espacios temporalmente restringidos por autoridad competente (emergencias, SAR, etc.). | NOTAM; no es dato offline. |
| (g) | **Sobre instalaciones o establecimientos de las FF.AA., de seguridad y servicios penitenciarios**, ni zonas de operaciones o despliegues temporales, **ni a menos de 1 NM lateral** de lo enunciado, salvo operador autorizado por la fuerza. | Ubicación de esas instalaciones (ver subcapa Militares). |
| (h) | Sobre **objetivos estratégicos de seguridad, destilerías, depósitos de inflamables, centrales energéticas/atómicas/hidroeléctricas, industrias petroquímicas/químicas, suministro/depósito de combustibles, plantas de agua/gas/electricidad, usinas**, etc., **sin autorización previa de su propietario o explotador** (sin distancia lateral; es «sobre»). | OSM (power=plant, man_made=petroleum_well/storage_tank, etc.): parcial. |
| (i) | Sobre edificios públicos e infraestructuras de seguridad pública, Casa Rosada, Quinta de Olivos, sedes de embajadas/representaciones de otros Estados, salvo operador del poder público/autorizado. | OSM parcial (amenity=embassy, police, etc.). |
| (j) | **Líneas/estructuras/transformadores de alta tensión: no a menos de 25 m de altura sobre su vertical ni a menos de 25 m lateral**, salvo autorización del operador. | OSM power=line/tower (muy completo en líneas de alta tensión, no verificado). |

**Eliminado por la enmienda (ya no rige desde el 23/05/2026):** el inciso (j) original «sobre parques nacionales, reservas naturales o áreas protegidas», el (n) «sobre rutas nacionales, autopistas, avenidas, Metrobús, vías de ferrocarril, puentes» (50 m vertical / 25 m lateral), y las limitaciones de vuelo nocturno, IMC y desde vehículo en movimiento (l, m). La considerandos de la Res. 312 lo dice expresamente («restricciones ajenas al ámbito de competencia de la Autoridad Aeronáutica, tales como las referidas a áreas naturales y a rutas e infraestructura vial»). Ojo: la guía de preguntas de la ANAC (https://www.argentina.gob.ar/anac/nuevo-marco-normativo-para-la-operacion-de-drones, de antes de la enmienda) todavía lista «parques nacionales» entre los espacios prohibidos, remitiendo a la AIP; si el parque es zona P/R/D de la AIP sigue prohibido por 100.17(e). Por su cuenta, la APN puede tener reglas propias (no investigado).

**Sección 100.04 Categorías (Res. 312/2026, oficial):** categoría Abierta sin autorización previa; «Aquellos explotadores que deseen operar dentro de **espacios aéreos restringidos y/o prohibidos, por encima de los 100 pies de altura dentro de los límites de un TMA** y/o **dentro de los límites de un ATZ**, deberá requerir la autorización respectiva ante el prestador de servicios de navegación (o la autoridad del espacio)». Es decir: **100 ft sobre el terreno dentro de TMA** sin autorización; **ATZ: cualquier vuelo requiere autorización**. El texto original de la 550 decía otra cosa: categoría Abierta con excepción de zonas P/R y de las **CTR de aeródromos controlados y no controlados**; la guía de la ANAC (pre-enmienda) dice «En zonas de control (CTR), tanto en aeródromos controlados como no controlados» no se puede operar en categoría Abierta. La enmienda **ya no menciona CTR** en 100.04 (los considerandos dicen que «precisa los umbrales aplicables a CTR, TMA y ATZ»; el texto operativo solo nombra TMA y ATZ). Contradicción a resolver con la ANAC: no queda claro si en una CTR sin ATZ rige 100 ft, 43 m o autorización. Para la app: tratar CTR como «autorización/coordinación previa» (lo más prudente).

**Sección 100.15 (g)-(h) (texto original de la 550, no modificado por la 312):** «en espacio aéreo controlado, y dentro de un radio de **5 km medidos desde los umbrales de pista**, los RPA/RPAS no deberán operar a una altura superior a **43 m con respecto al plano de cota del umbral más cercano**, quedando expresamente prohibida su operación dentro de las superficies de aproximación y ascenso en el despegue»; para exceder, autorización del proveedor ANS (aeródromo con ATS) o del Jefe de Aeródromo (sin ATS). Sí distingue **umbral de pista** (no el punto de referencia del aeródromo ARP) y **solo se aplica en espacio aéreo controlado**. Hay conflicto aparente con la nueva 100.04 (100 ft = 30,5 m en TMA); en un aeródromo controlado se aplica la más estricta: 43 m en 5 km de umbrales, y 100 ft más lejos dentro del TMA. Esto es una interpretación mía, **no verificado con la ANAC**.
- «Altura máxima 400 ft AGL» (100.15 (b)(2) y (e)): «en espacios aéreos no controlados». La ANAC la presenta como 122 m.
- 100.15 (c): no sobre «multitud o aglomeración de personas».
- 100.18 «Zona libre de RPA/RPAS (NO DRONE ZONE)»: la autoridad aeronáutica puede fijar zonas de prohibición total; no encontré ninguna lista publicada (no encontrado: busqué en AIP ENR 5.1/5.3 y en el sitio de la ANAC).
- 100.03: excluidos los RPA de menos de 250 g y los que operan en recintos totalmente cerrados.

**¿Aplica a aeródromos privados/agroaéreos?** 100.17 (a) dice «cualquier pista de un aeródromo» sin distinguir; para pistas privadas sin ATS corresponde coordinar con el propietario/explotador. 100.15 (g) aplica solo en **espacio aéreo controlado**, que lo definen los aeródromos controlados (CTR/TMA); los aeródromos privados casi nunca tienen CTR. Las pistas rurales no controladas están protegidas por 100.17(a) (superficies de aproximación/despegue) y por la regla de «zona rural» (el explotador debe evitar aeronaves tripuladas). Dato: **sin confirmar** el criterio aplicado en la práctica por la ANAC.

### Qué se puede dibujar con datos abiertos (Drones)
| Regla | Geometría | Datos y estado |
|---|---|---|
| Zonas P/R/D (100.17 e) | Polígonos y círculos con coordenadas en texto | AIP ENR 5.1: **oficial**, se necesita parsear PDF (ver sección 2). Se puede dibujar. |
| 1 NM de instalaciones FF.AA./seguridad/penitenciarias (g) | Círculo de 1852 m alrededor de punto (o buffer de polígono) | Sin lista oficial abierta; OSM parcial. Dibujable con aclaración «sin confirmar». |
| 43 m en 5 km de umbrales (controlados) | Círculo/capsula de 5 km alrededor de cada umbral | Necesita umbrales (AIP AD 2.12, 51 aeródromos con ficha AD 2.0; el resto solo tiene punto de referencia). Aproximación: círculo de 5 km (+ largo de pista) alrededor del punto de referencia del aeródromo para los que son controlados. Es una aproximación, decirlo. |
| CTR/ATZ: autorización | Círculo (ej. CTR Rosario: «círculo de 10 MN de radio con centro en VOR/DME ROS 325418S-0604653W», FL 35/GND) | AIP AD 2.17 de cada aeródromo con ATS (PDF por aeródromo). 51 fichas AD 2.0. |
| TMA: 100 ft | Polígono/arco con centro VOR (ej. TMA Rosario: arco de 30 NM centrado en VOR/DME ROS, 2000 ft AGL/AMSL a FL195) | AIP ENR 2.1: 44 TMA, 3 CTA. **Ojo**: el piso de muchos TMA es 2000 ft AGL: la regla de 100 ft «dentro de los límites de un TMA» no parece depender del piso; verificar con la ANAC. |
| Helipuertos 1 y 2 NM | 2 círculos | CSV transporte (127 helipuertos) o Madhel. Se puede dibujar. |
| Cono/superficies de aproximación y despegue | Trapecio por pista | Necesita umbrales y rumbos (AD 2.12) + dimensiones RAAC 154: **faltan datos abiertos estructurados**. |
| Corredores VFR, helicorredores | Líneas con ancho | Solo cartas PDF: **faltan datos**. |
| Alta tensión 25 m | Buffer de líneas | OSM: dato aparte, volumen enorme; mejor como aviso. |
| Estructuras estratégicas (h), edificios públicos (i) | Puntos/polígonos | OSM parcial: aviso. |
| NO DRONE ZONE, NOTAM, emergencias | — | **No hay datos abiertos**: solo aviso «consultá NOTAM». |

---------------------------------------------------------------------
## 2. AIP de la ANAC

Índice en HTML dinámico (la página `/aip` carga por AJAX `/aip/gen`, `/aip/enr`, `/aip/ad`; hay que pedir esas URL con `X-Requested-With: XMLHttpRequest`). Los PDF salen por `https://ais.anac.gob.ar/descarga/aip-<id>`. Consulta del índice: 2026-12-20. Sin login, sin clave, sin captcha. El índice muestra la versión vigente y la **ya publicada para la próxima enmienda** (AIRAC 1/2027, vigente 21-ene-2027).

| Parte | Vigente (AMDT AIRAC 1/2026, 11-jun-2026) | Próxima (AIRAC 1/2027, 21-ene-2027) |
|---|---|---|
| **ENR 5.1** Zonas prohibidas, restringidas y peligrosas (34 págs.) | https://ais.anac.gob.ar/descarga/aip-69e0f3e44be60 | https://ais.anac.gob.ar/descarga/aip-6b0d962f8444b |
| ENR 2.1 FIR, UIR, TMA y CTA (20 págs.) | https://ais.anac.gob.ar/descarga/aip-69e11f6302403 | https://ais.anac.gob.ar/descarga/aip-6b0d8da41e753 |
| ENR 2.2 Otros espacios regulados | 03/22: «EN DESARROLLO» (vacío) | — |
| ENR 5.2 Maniobras militares, zonas de instrucción y ADIZ (5 págs.) | https://ais.anac.gob.ar/descarga/aip-69e774f8af851 | — |
| ENR 5.3 Otras actividades peligrosas (AMDT 2/2024) | https://ais.anac.gob.ar/descarga/aip-670047588da18 | — |
| ENR 5.4 Obstáculos (≥100 m AGL; 01/26; 1 pág.: parque eólico La Rinconada, 205 m) | https://ais.anac.gob.ar/descarga/aip-69e0f4435a0eb | — |
| ENR 5.6 Aves migratorias y fauna sensible (16 págs.) | https://ais.anac.gob.ar/descarga/aip-69e6491266acc | — |
| AD 2.0 por aeródromo (51 fichas con AD 2.12 umbrales y AD 2.17 CTR/ATZ), ej. SAAR | https://ais.anac.gob.ar/descarga/aip-69e105dba2f99 | — |

(El nombre «AMDT AIRAC 1/2026» con fecha 11-jun-2026 y «1/2027» del 21-ene-2027 es el que figura en los PDF; no tengo explicación de la numeración irregular.)

### ENR 5.1: contenido y formato (oficial, leído)
- **79 zonas** vigentes: 18 prohibidas (SAP), 60 restringidas (SAR), 1 peligrosa (SAD 60). En la próxima enmienda: 18 P, 66 R, 1 D (nuevas SAR 67, 69, 70, 201, 202, 203; no verificado el detalle).
- Formato: **PDF con texto extraíble** (`pdftotext -layout` funciona), bilingüe, tabla de 3 columnas: identificación/nombre/límites laterales; límites vertical (superior/inferior); observaciones (horario, tipo de restricción, riesgo).
- Coordenadas **en texto**, formato OACI `DDMMSS[.ss]S-DDDMMSS[.ss]W`, p. ej. `410759S-0705404W`. Tipos de geometría: polígono «Desde A, B, C hasta A» y **círculo/circunferencia de N metros de radio con centro en...** (unas 39 de 79 mencionan círculo o arco). Algunas zonas se definen siguiendo **accidentes del terreno** («siguiendo la costa del Río de la Plata», «Avenida General Paz», «vías del F.N.G.B.M.», «límite internacional con Uruguay»): esas requieren digitalización manual o límites de OSM. El PDF no trae columna «tipo de geometría»: hay que parsear y revisar a mano.
- Verticales: `3000 FT GND`, `FL 95 / GND`, `UNL`, `GND/MSL` (pies AGL o MSL, ver 3.4 de la parte). Ej. SAP 03 Bariloche (planta de uranio) 3000 FT GND; SAR 01 Capital Federal-Avellaneda: FL 95 a GND, «zona densamente poblada, H24, restricción permanente», con prohibición de monomotores, planeadores y aeróstatos.
- Horarios: texto libre en observaciones (H24, permanente, o por activación; en espacio superior las SAR están «desactivadas hasta su activación» con aviso por NOTAM ≥ 2 h antes). Zonas activables por NOTAM no se pueden mostrar como activas offline.
- Lógica útil para la app: 3.6 prohíbe sobrevolar instalaciones militares permanentes y transitorias «excepto cuando se vuele sin referencia visual con el terreno» (regla general sin geometría); 3.7 idem sobre destilerías, depósitos de inflamables, usinas e instalaciones con material radiactivo.
- Es en su mayoría espacio aéreo **para aeronaves tripuladas**; muchas SAR son polígonos de entrenamiento militar/tiro. Vale para drones por 100.17 (e).
- **No hay versión en datos** (KML, AIXM, shapefile, GeoJSON) en ais.anac.gob.ar: no encontré ninguna en el índice AIP, Madhel ni en datos.anac.gob.ar (solo la API del Madhel, ver abajo). Sobre EANA: **no consulté** (no verificado si publica AIXM u otros datos).
- ENR 5.2: ADIZ «Operativo Fronteras» (desde el paralelo 29 hacia el Norte y límites internacionales con Chile, Bolivia, Paraguay y Brasil) exige plan de vuelo o FIIV para aeronaves sin ADS-B; es para aeronaves tripuladas. No dibujar como zona de drones.

### ENR 2.1 y los espacios controlados (oficial, leído)
- **ENR 2.1 no trae las CTR**: trae FIR, UIR, **44 TMA** y 3 CTA (más 1 CTR, Monte Agradable/Mount Pleasant, y 1 ATZ, Escuela de Aviación Militar). Los TMA vienen con coordenadas en texto o arcos «de 30 NM con centro en VOR/DME ROS»: dibujables con parseo.
- **Las CTR y ATZ están en AD 2.17 de cada ficha AD 2.0** (ej. CTR Rosario: círculo de 10 MN de radio con centro en VOR/DME ROS (325418S-0604653W), FL 35 a GND, clase C). Solo hay fichas AD 2.0 para 51 aeródromos: son los que tienen servicio ATS (los demás de la AIP no tienen CTR).
- La regla de «5 km desde los umbrales de pista en espacio aéreo controlado» necesita las coordenadas de umbral: están en **AD 2.12** de cada ficha (ej. SAAR: umbral 02 en 325500.36S 0604715.61W). Los datos de Madhel (API) traen solo el punto de referencia del aeródromo y, para los de ficha corta, la pista como texto («01/19 746x30 M - Tierra»); los controlados traen `thr`, `rwy` vacíos y remiten a la AIP.

### Madhel (datos de aeródromos de la ANAC)
- URL: https://ais.anac.gob.ar/madhel/ (aplicación Angular). **El Madhel trae una clave de Google Maps incrustada en la página: no se usa** (no la copié ni la usé). La app consume una **API propia pública, sin clave**: `https://datos.anac.gob.ar/madhel/api/v2/airports/` (lista de **711** aeródromos y helipuertos con punto GeoJSON, `updated_at`, identificador, nombre con condición «PÚBLICO/PRIVADO CONTROLADO/NO CONTROLADO», marcas de «USO AGROAÉREO», «AD CERRADO», «INHABILITADO») y `.../airports/<LOCAL>/` (con barra final; ficha con coordenadas, elevación, FIR, región, `control` CONTROLLED/NON-CONTROLLED, `ansp`, `condition`, `sna`, pistas en texto, `atz`, combustible, teléfonos). Además `.../api/v2/info/legal/disclaimer/web-app` con el aviso legal. La lista bajada: `ea/mad_list.json` (373 KB, 711 filas, 100% con coordenadas). Fechas `updated_at` de las fichas: de 2024 a jun-2026. Confianza: **oficial**. Nada de esto pide login ni clave. No hice descarga masiva de las 711 fichas (solo 2 de ejemplo).
- Aviso legal de la API (textual): «herramienta para la planificación de su vuelo... Los datos pudieran haber sido modificados temporalmente... no reemplaza la información obtenida previa al vuelo en la oficina ARO-AIS». Sin licencia declarada ni «derechos reservados» sobre los datos.
- Es **más actual y completo que el CSV de transporte**: 711 vs 693 aeródromos, actualización 2026 vs 2022, y tiene `control` explícito.

---------------------------------------------------------------------
## 3. Antenas y estructuras

### Norma que corresponde: RAAC Parte 77 (no la 154)
- **RAAC Parte 77 «Objetos, implantaciones y actividades que pueden afectar negativamente la seguridad o la regularidad de las operaciones aéreas», 1.ª edición**, aprobada por **Res. ANAC 54/2026** (sanción 23/01/2026, BO 26/01/2026, n.º 35838, pág. 39). Resumen oficial: https://www.argentina.gob.ar/normativa/nacional/norma-422569. Texto (anexo IF-2026-01506576-APN-DGIYSA#ANAC, 80 págs., dic. 2025): https://servicios.infoleg.gob.ar/infolegInternet/anexos/420000-424999/422569/res54.pdf (leído completo). Deja sin efecto la Disposición 80/2008 del Comando de Regiones Aéreas (RAAC texto ordenado 2008, según el resumen).
- Modificada por **Res. ANAC 330/2026** (29/05/2026; enmienda de cruces con la Parte 154 y gráficos: 77.001, 77.101, 77.130, 77.205, 77.215, 77.310, Cap. E Nota y 77.401, 77.501, Apéndice A 2 y D). Anexo IF-2026-48453778: **no lo leí** (el anexo no está en la página; no verificado si cambia umbrales de 77.105/77.405). https://www.argentina.gob.ar/normativa/nacional/norma-426226/texto
- Las superficies limitadoras de obstáculos (OLS) están definidas en **RAAC 154 (Diseño de aeródromos) Capítulo D**; la **4.ª edición** de la 154 se aprobó con la Res. ANAC 264/2026 (BO ~04/05/2026): https://servicios.infoleg.gob.ar/infolegInternet/anexos/425000-429999/425393/res264.pdf (no leído en detalle). Para helipuertos, RAAC 155. Antes de la 77, la RAAC 153.105 fijaba una «zona de influencia» de 10 km desde cada umbral (la tomo de un proyecto de la 153, **sin confirmar**; la Parte 77 vigente no la repite con esa cifra en 77.105; en 77.105 dice «según se define de acuerdo a los planos de zona de protección»).

### Cuándo hay que pedir autorización a la ANAC (oficial, texto de la Parte 77 original)
Artículo exacto: **77.105 (a)**: «Deben ser sometidos a la autorización de la AAC nuevos objetos o extensiones de objetos de cualquier naturaleza, temporal o permanente, fijo o móvil: (1) dentro del área de influencia de aeródromo/helipuerto...; o (2) los que se encuentran fuera de los límites del área de influencia, y tengan una altura **igual o superior a 45 metros sobre el terreno**». Los umbrales concretos están en **77.405** (aeródromos), **77.410** (ayudas a la navegación) y **77.415** (helipuertos); trámite en **77.401** (solicitud ante la ANAC; plazos y datos «según lo establecido por la AAC»). Para antenas, torres y tendidos, «configuración poco visible a distancia» (77.405 a.1.vi): se exige autorización con solo estar **a 3000 m del borde interior** de la superficie de aproximación/despegue (250 m en helipuertos, 77.415 a.1.iv).

77.405 (aeródromos), resumen de los criterios que fijan «autorización necesaria»:
- Dentro de la superficie de aproximación: 1.ª sección o única, <1000 m del borde interior: cualquier objeto cuya cima supere la elevación del borde interior; >1000 m: +20 m; 2.ª sección: +60 m; sección horizontal: +140 m.
- Superficie de despegue: <1000 m: cualquier altura positiva; 1000-3000 m: +20 m; >3000 m: +60 m.
- Superficie de transición: cualquier objeto dentro de sus límites laterales.
- Superficie horizontal interna: más de 40 m sobre la elevación del aeródromo y más de 8 m sobre el suelo.
- Superficie cónica: más de 45 m sobre la elevación del aeródromo y más de 19 m sobre el suelo.
- Superficie de protección del vuelo visual: más de 55 m y más de 30 m.
- Fuera de las OLS: ≥150 m sobre el terreno (y 77.120 (b) los considera obstáculos si llegan a 150 m).
- **Ayudas a la navegación (VOR, ILS, radares ATS incluidos, 77.110 g)**: autorización si el objeto está a **menos de 1000 m** de la ayuda aunque no exceda sus límites verticales; a cualquier distancia si pasa los límites verticales de su superficie; y a cualquier distancia para líneas de alta tensión, parques eólicos, **estructuras con superficies metálicas de más de 500 m²** y puentes/viaductos de más de 40 m. Los criterios de las superficies por tipo de ayuda están en el Apéndice A de la Parte 77 (no extraje las cifras: **no verificado**).
- **Aplica a aeródromos «abiertos al uso público o privados»** (77.001 b.4) y no aplica a FF.AA./Defensa.
- Señalización/iluminación (77.301-325): luces de obstáculo; estructuras <45 m pueden eximirse con estudio (Nota de Apéndice D). ENR 5.4 de la AIP lista obstáculos ≥ 100 m.
- Las restricciones también obligan a municipios (77.001 b.3): las municipalidades deben consultar a la ANAC.

### Mapas o datos publicados
- **No encontré** datos abiertos de las superficies limitadoras de obstáculos ni de los «Planos de Zona de Protección» (los hace el explotador de cada aeródromo y los aprueba la ANAC, 77.105 b): son planos por aeródromo, sin publicación en datos. Tampoco encontré un mapa de «antena/obstáculo» consultable en la web de la ANAC. No encontrado: busqué en ais.anac.gob.ar (AIP/Madhel), datos.transporte.gob.ar y la web de la ANAC.
- ENR 5.4 (obstáculos ≥ 100 m AGL) existe pero casi vacía (1 parque eólico). AD 2.10/2.11 por aeródromo (obstáculos de aproximación) no leídos.
- **Cómo usarlo en VikArg:** las superficies reales no se pueden dibujar con precisión sin umbrales + RAAC 154. Lo viable y honesto: (a) **aviso por distancia** en la ficha del waypoint: «A X km de un aeródromo [nombre]: si la estructura tiene más de 45 m sobre el terreno o está dentro del área de influencia, requiere autorización de la ANAC (RAAC 77.105)»; (b) **círculos orientativos** alrededor de cada aeródromo (por ejemplo 3 km por la regla de antenas «poco visibles» a 3000 m del borde interior, y 10 km como zona de influencia heredada de la 153, marcadas «aproximado») y alrededor de las radioayudas (1000 m, 77.110). Los VOR/NDB/ILS: ENR 4.1 (radioayudas en ruta, 01/26: https://ais.anac.gob.ar/descarga/aip-69e11fd524c5e) y fichas AD; **no verifiqué** el formato (tablas PDF con coordenadas en texto, igual que 5.1).
- Radares: no hay lista abierta de ubicación de radares de la fuerza aérea/EANA (no encontrado). Los «sistemas de vigilancia ATS» cuentan como ayudas.

---------------------------------------------------------------------
## 4. Licencia

### ais.anac.gob.ar / AIP / Madhel
- **No declaran licencia** ni «derechos reservados» sobre los datos en ninguna página que leí: GEN 0.1 (Prefacio, https://ais.anac.gob.ar/descarga/aip-68dfb486ac1bd) solo dice que el uso del material cartográfico y de información aeronáutica editado o autorizado por la autoridad es obligatorio y que las publicaciones de terceros **deben indicar de forma visible su carácter no oficial** («la omisión... dará lugar a medidas administrativas o judiciales»). El pie de página de ais.anac.gob.ar no trae términos de uso. La API del Madhel trae un disclaimer de planificación (arriba), sin licencia.
- Según la política del proyecto: sin licencia declarada = se usa con crédito (ANAC, AIP Argentina, AMDT AIRAC y fecha) y con la leyenda «no oficial» que exige GEN 0.1. No hay prohibición de descarga masiva declarada; la API pública no tiene límites documentados (usar a ritmo bajo).
- Las normas (RAAC, resoluciones) son texto oficial; el sitio argentina.gob.ar licencia sus contenidos CC BY 4.0 (pie de página de https://www.argentina.gob.ar/node/476120).

### datos.transporte.gob.ar
- Conjunto «lista-aeropuertos»: licencia **CC BY 4.0** (`license_id: CC-BY-4.0`, API CKAN), organización Administración General de Puertos S.E. (en el catálogo; el dato es del Ministerio de Transporte), ficha creada 2022-04-05, `metadata_modified` 2023-04-12, recurso `aeropuertos_detalle.csv` modificado **2022-06-15**. Descarga directa sin clave. https://datos.transporte.gob.ar/dataset/lista-aeropuertos
- «aeropuertosargentina»: licencia `other-open`; recursos GeoJSON (2018-01-30), KML (2017-08-04) y ZIP (2022-06-15). «predios-aeropuertos»: `other-open`, polígonos de predios relevados por ORSNA, **actualización abril 2018** (según la ficha), vía WFS de ide.transporte.gob.ar: **el servidor no respondió desde acá (1 intento, sin respuesta)**. No sirve como dato de espacio aéreo (son predios, no zonas de vuelo).

### OpenAIP
- Licencia declarada en https://www.openaip.net (pie): «OpenAIP data, unless otherwise stated, is licensed under a Creative Commons Attribution-NonCommercial 4.0 International License» (CC BY-NC 4.0), ©2026 Garrecht Avionik GmbH. Una página vieja (wp.openaip.net/legal) decía CC BY-NC-SA y que se podía vender o usar en un producto comercial con atribución mínima; la portada actual dice que terceros pueden incluir los datos en aplicaciones comerciales siempre que no se vendan los datos en exclusiva. Hay contradicción entre páginas (el legal actual https://www.openaip.net/legal y /docs son JS y no pude leerlos desde el servidor): **sin confirmar**. Según la política del proyecto (no comercial: se usa mientras la app sea gratuita y sin publicidad, con interruptor para apagarla en copia paga) es utilizable con atribución.
- Formato de descarga: página «Data Exports» (https://www.openaip.net/data-exports) con archivos por país y tipo (Airports, Airspaces, Special Rules Areas, Navaids, Obstacles, Hang Gliding Sites, Hotspots, RC Airfields) en **GeoJSON, NDGeoJSON, JSON, openAIP v1 XML, OpenAIR, SeeYou CUP/CUPX**. La tabla se arma por JavaScript y los enlaces de descarga no estaban en el HTML: **no pude bajar el archivo de Argentina ni confirmar si hace falta cuenta o clave**. Terceros indican una API con client ID/clave (registro) y un bucket de Google (requester-pays en mi prueba a una URL adivinada, que no sirvió). Por eso **no verificado**: si pide registro, no se usa por la regla del proyecto (nada de logins). Tampoco pude comparar su cobertura de Argentina contra ENR 5.1.

---------------------------------------------------------------------
## 5. CSV lista-aeropuertos (datos.transporte.gob.ar), verificado

Archivo: `ea/aer.csv` (136 007 bytes, UTF-8 **con BOM**, separador **`;`**, textos entre comillas dobles, coma no; 693 filas de datos + cabecera, 23 columnas).
Columnas: `local;oaci;iata;tipo;denominacion;coordenadas;latitud;longitud;elev;uom_elev;ref;distancia_ref;direccion_ref;condicion;control;region;fir;uso;trafico;sna;concesionado;provincia;inhab`.
- **Columnas invertidas: confirmado.** `latitud` trae la longitud (ej. -60.57066 para Coronel Bogado) y `longitud` trae la latitud (-33.27226). La columna de texto `coordenadas` ("33°16'20"S 60°34'14"W") coincide con eso. Hay que leer lat = `longitud` y lng = `latitud`. 693/693 filas tienen coordenadas.
- `tipo`: Aeródromo 566, Helipuerto 127.
- `condicion`: PRIVADO 402, PUBLICO 291.
- `control`: NOCONTROL 601, **AERADIO 40** (servicio de radio, sin control de tránsito), **CONTROL 52**.
- `uso`: CIVIL 357, AEROAPP (aeroaplicación/agroaéreo) 98, JOINT 5, MIL 7, ULM 3, vacío 223.
- `trafico`: Nacional 670, Internacional 23. `sna` (Sistema Nacional de Aeropuertos) SI 56. `concesionado` SI 39. `inhab` NO en las 693 (no marca cerrados). `elev` en metros salvo 2 en pies. `oaci` presente en 124, `iata` parcial.
- **Fecha de actualización real:** recurso modificado 2022-06-15 (metadata del paquete 2023-04-12): **desactualizado 4 años** frente al Madhel (711 aeródromos, `updated_at` hasta 2026-06). Los campos «controlado/no controlado» y «público/privado» sirven; «helipuertos» sirve (campo `tipo`); AERADIO no equivale a CTR (en esos hay servicio de información, sin CTR).
- Recomendación: usar **Madhel API** como fuente principal de puntos (más actual, tiene `control`, `condition`, marcas AGROAÉREO/CERRADO) y el CSV de transporte solo como respaldo con licencia CC BY 4.0 explícita.

---------------------------------------------------------------------
## Subcapas pedidas: Drones, Antenas, Militares

### DRONES
- **Fuente / formato / licencia:** AIP ENR 5.1 (PDF, texto con coordenadas OACI; sin licencia declarada, crédito ANAC + leyenda no oficial), AIP ENR 2.1 (TMA) y AD 2.0 (CTR/ATZ/umbrales), Madhel API (JSON, sin clave) o CSV transporte (CC BY 4.0) para puntos de aeródromo y helipuerto.
- **Se dibuja:** polígonos/círculos de zonas P/R/D (79; unas 40 son círculos fáciles; algunas requieren digitalización por referencias a costa/avenidas); CTR (círculos con centro en VOR/ARP) y TMA (44) donde hay ficha; círculos de 1 NM y 2 NM de helipuertos; círculos de 5 km por aeródromo controlado (aproximación, con aclaración de que la regla real es desde el umbral y solo en espacio controlado).
- **Solo aviso:** altura 43 m / 100 ft / 400 ft, corredores VFR, superficies de aproximación, NOTAM, zonas temporales, NO DRONE ZONE, alta tensión, instalaciones estratégicas y edificios públicos, parques nacionales (ya no es regla de la ANAC desde 23/05/2026).
- **Pendiente de aclarar con la ANAC:** qué regla manda en una CTR/TMA tras la enmienda (100.04 vs 100.15 g); texto oficial consolidado de la Parte 100 y 101 (la web de la ANAC no lo publicó donde miré).

### ANTENAS
- **Fuente / formato / licencia:** RAAC 77 (Res. ANAC 54/2026 y 330/2026, texto oficial; norma de dominio público), RAAC 154 4.ª ed. (Res. 264/2026), puntos de aeródromos de Madhel/CSV, radioayudas en AIP ENR 4.1 y fichas AD.
- **Se dibuja (como orientativo):** círculos de aviso alrededor de aeródromos públicos y privados (por ejemplo 3 km, y un radio mayor marcado «aproximado»), y círculos de 1000 m alrededor de radioayudas/radares.
- **Solo aviso en el waypoint:** «dentro de X km de [aeródromo/radioayuda]; estructuras ≥ 45 m sobre el terreno, ≥ 150 m fuera de las OLS, o poco visibles (antenas) a 3000 m del borde interior de la superficie de aproximación/despegue requieren autorización de la ANAC (RAAC 77.105/77.405/77.410)». Superficies reales y planos de zona de protección: no son datos abiertos.

### MILITARES
- **No hay lista oficial abierta con ubicación** de instalaciones de FF.AA., fuerzas de seguridad ni servicios penitenciarios (busqué en ENR 5.1/5.2, Madhel y datos.transporte; el Madhel solo marca aeródromos «MIL»: 7 en el CSV de transporte). Lo oficial son las zonas **ENR 5.1** (79; la mayoría mencionan uso militar: instalaciones, tiro, polígonos), ENR 5.2 (ADIZ, ejercicios) y la regla general 3.6.
- **OpenStreetMap** (© OpenStreetMap contributors, ODbL), conteo en Argentina por Overpass el 2026-12-20 (área de ID 3600286393):
  | Etiqueta | Objetos |
  |---|---|
  | `landuse=military` | 417 (51 nodos, 332 vías, 34 relaciones) |
  | `military=*` (barracks, airfield, etc.) | 510 (143 nodos, 358 vías, 9 relaciones) |
  | `military=barracks` | 111 |
  | `amenity=prison` | 200 (25 nodos, 168 vías, 7 relaciones) |
  | `amenity=police` | 5026 (3396 nodos, 1611 vías, 19 relaciones) |
  Completitud: **sin confirmar**, no contrasté con una lista oficial. 200 cárceles me parece incompleto o razonable para un país con cientos de unidades penitenciarias federales y provinciales, y 417 predios militares es poco para el despliegue real de las tres fuerzas: tomalo como «parcial». Muchas comisarías (5026) están como nodo; la regla 100.17 (g) menciona «fuerzas de seguridad», y no está claro si una comisaría cuenta como «instalación o establecimiento»: no incluirlas por defecto.
- **Se dibuja:** buffer de 1 NM (1852 m) alrededor de polígonos y puntos `landuse=military`, `military=*` y `amenity=prison`, etiquetado «orientativo: la lista oficial no es pública»; más los polígonos de ENR 5.1 (P/R de uso militar).
- **Solo aviso:** instalaciones no mapeadas y despliegues temporales.
- Para el volumen país indicar `tools/country-data/build.mjs` en vez de pedir a Overpass a mano.

---------------------------------------------------------------------
## No encontrado / no verificado
- PDF oficial consolidado de la RAAC Parte 100 y 101 en el sitio de la ANAC (leí la copia APADA y el anexo del BO de la enmienda).
- Anexo de la Res. 330/2026 (cambios a la Parte 77), Apéndice A de la Parte 77 (superficies de radioayudas), RAAC 154 4.ª ed.
- KML/AIXM/shapefile de ZPRD o CTR/TMA de ANAC o EANA (no hay en el índice AIP ni Madhel; EANA no consultada).
- Descarga y cobertura de OpenAIP para Argentina (JS, probable registro) y su texto legal actual.
- Lista de «zonas libres de RPA» (100.18) y mapa de obstáculos/planos de protección.
- WFS predios-aeropuertos (ide.transporte.gob.ar) no respondió desde este servidor (1 intento).

## Contradicciones entre fuentes
- Reglas de CTR/TMA/ATZ: la Res. 550 original (CTR sin autorización no permitida en categoría Abierta; 43 m en 5 km de umbral en espacio controlado) vs. la enmienda 312/2026 (100 ft en TMA, ATZ con autorización, sin mencionar CTR). Ambas son oficiales; la segunda es posterior (22/05/2026) y no deroga 100.15.
- Parques nacionales y rutas: prohibidos en la 550 (100.17 j, n) y eliminados por la 312; la guía de la ANAC aún los cita.
- Aeródromos: CSV de transporte (693, 2022) vs. Madhel (711, 2026).
- OpenAIP: CC BY-NC 4.0 (portada) vs. CC BY-NC-SA (página legal antigua en subdominio).
- Un resumen de internet citaba «43 m/5 km» como 100.15 y algunos blogs, como «200 ft fuera de 3 NM»: fuentes de blogs, no consultadas como válidas.

## Archivos descargados (no copiados al repositorio)
En `~/vikarg-airspace-work/`: `aer.csv`, `mad_list.json`, `mad_ros.json`, `enr_5_1.pdf/.txt` (vigente), `enr_5_1n.pdf/.txt` (AIRAC 1/2027), `enr_2_1.pdf/.txt`, `enr_5_2.*`, `enr_5_4.*`, `enr_5_6.*`, `saar.pdf/.txt`, `anx312.pdf/.txt`, `raac100.pdf/.txt`, `p77.pdf/.txt`, `gen01.pdf/.txt`.

## Decisión del dueño (2026-12-20): áreas protegidas en la subcapa Drones

- La ANAC ya no prohíbe volar sobre parques y áreas protegidas (Res. 312/2026), pero eso no lo permite: depende de quien administra el área.
- **Se consulta** la normativa de Parques Nacionales (APN) y la de cada parque o área.
- **Sin normativa encontrada:** el área va en **amarillo, «a consultar»**, con un aviso de que hay que consultar el reglamento del área antes de volar.
- **Con prohibición confirmada** (de la APN o del parque mismo): el área va en **rojo, «prohibido»**, citando la norma (número, fecha y enlace).
- Si un área cae dentro de una zona P/R/D de la ENR 5.1, manda la AIP (prohibida o restringida por la ANAC, 100.17 e).
- Lo que sume a Cercanos va dentro de categorías que ya existan, como opciones, sin sumar categorías nuevas (por ejemplo, Transporte → Aeropuertos y una opción «Helipuertos»).
