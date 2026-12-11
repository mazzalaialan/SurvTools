# Farmacias de turno: investigación (pendiente 22)

Consulta: 2026-12-06 (agente `vikarg-investigador`, dos corridas: Argentina y el resto de los países; cruce con OSM medido en la sesión principal). Sin código. Ningún dato se copió al repositorio.

## Resumen

- **No hay ninguna fuente nacional de turnos** en los siete países de la app. En Argentina cada Colegio de Farmacéuticos (o el Ministerio de Salud provincial, en Mendoza) publica lo suyo, en formatos muy distintos. En Chile hay un dato oficial y nacional (MINSAL, CC BY), pero Cloudflare lo bloquea desde el servidor. En Uruguay, Paraguay, Bolivia, Perú y Brasil no apareció ninguna lista oficial reutilizable.
- **No apareció el sistema «por letra».** Donde se pudo leer, el turno va por **número o grupo** con ciclo fijo: Rosario 26, Santa Fe 12, Santo Tomé 9, Salta 15 y Mar del Plata 16 (sin confirmar). Puede haber ciudades con letras (Córdoba no se encontró), pero ninguna fuente leída las usa. A efectos de la app es lo mismo: grupo del día + lista de farmacias de cada grupo.
- **Sin conexión se puede en pocos lugares.** Rosario es el caso ideal: un PDF anual con texto y un ciclo continuo de 26 días que el teléfono calcula con una fórmula. Mendoza (PDF mensual con una fila por día) y Santa Fe (afiche mensual en imagen, con OCR) son posibles con más trabajo. En el resto la fuente muestra solo el día de hoy, en línea.
- **OSM no alcanza para ubicar las farmacias del turnero.** En Rosario el turnero tiene unas 491 farmacias y OSM, 210. Solo el 22 % se cruza: 90 por nombre y 16 por dirección. Hay que **geocodificar la dirección** del turnero, no buscarla en OSM.
- **Licencias:** ningún Colegio declara licencia ni términos. Por la política de `CLAUDE.md` se tratan como CC BY, con crédito visible al Colegio, enlace y fecha. Los agregadores privados (Busco Farmacia, TurnoHoy, etc.) **no se usan**: Busco Farmacia declara el contenido como propio.

## 1. Argentina

### Turnos

| Ciudad | Publica | URL leída | Sistema | Formato | Cambia | Sin conexión | Confianza |
|---|---|---|---|---|---|---|---|
| **Rosario** | Colegio de Farmacéuticos de Santa Fe, 2.ª Circ. (Depto. de Inspección de Farmacia) | https://www.cfsf2.org.ar/wp-content/uploads/2026/05/Turnero-2026.pdf | 26 turnos de 8 a 8: tabla «mes × turno» y 26 listas de unas 19 farmacias cada una, por sección, con nombre y dirección (sin teléfono ni coordenadas) | PDF con texto (`pdftotext -layout`) | Anual (publicado en mayo; el de 2027, a ver cuándo) | **Sí.** Ciclo continuo verificado en la tabla: turno(d) = (día del año mod 26) + 1 (1/1 = turno 2, 31/12 = turno 2). Falta ver si el 2027 sigue la cuenta | Oficial |
| Santa Fe y Santo Tomé | Colegio de Farmacéuticos de Santa Fe, 1.ª Circ. | https://colfarsfe.org.ar/wp-content/uploads/2026/12/Afiche-de-Turnos-Diciembre-2026.pdf | 12 turnos (Santa Fe) y 9 (Santo Tomé), con fechas, dirección y teléfono; excepciones por farmacia | PDF **solo imagen** (OCR o carga a mano) | Mensual | Parcial: un afiche por mes | Oficial |
| Mendoza | Ministerio de Salud, Depto. de Farmacia (Decreto 355/09, Ley 7303) | `mendoza.gov.ar/wp-content/uploads/sites/7/AAAA/MM/DEPARTAMENTO.pdf` (feb 2023 leído; los de 2025-09 dan 500; el índice da 403) | Lista diaria por departamento: una fila por día y las fijas «día y noche». **Solo nombres**, sin dirección | PDF con texto | Mensual | Sí, si se ubica la URL vigente; el cruce sería por nombre | Oficial (formato de 2023) |
| Tucumán | Colegio de Farmacéuticos (COFATUC) | https://cofatuc.org.ar/farmacias-de-turno-2/ | «Turno N» por localidad, con nombre, dirección y teléfono; de 8 a 8 | HTML + `admin-ajax.php` de WordPress, con selector de fecha | Programado | Solo si el AJAX devuelve días futuros (sin probar) | Oficial |
| Salta | Colegio de Farmacéuticos (COFASAL) | https://www.cofasal.org.ar/panel/assets/pdf/ciudadanos/Farmacias_de_turno.pdf | 15 grupos con nombre y dirección; de 8:30 a 8:30. **No trae qué grupo toca cada día** | PDF con texto | Anual | Falta el calendario de grupos (pedírselo al Colegio) | Oficial (lista) |
| La Plata | Colegio de Farmacéuticos de La Plata | https://www.colfarmalp.org.ar/turnos-la-plata/ | Lista del día: nombre, dirección, teléfono y coordenadas en el enlace del mapa | HTML | Diario | No (solo hoy) | Oficial |
| Mar del Plata y Batán | Colegio de Farmacéuticos de Gral. Pueyrredon | http://www.colfarmamdp.com.ar/ajax/buscaturno2.php | Lista del día de 9 a 9 (12 farmacias hoy) | Fragmento HTML | Diario | No (solo hoy) | Oficial |
| CABA | GCBA (Res. 1793/2014: turnos rotativos de 24 h) | https://buenosaires.gob.ar/areas/salud/servicios/farmacias/ | Buscador por CGP | HTML (en mantenimiento el 2026-12-06) | Diario | No (no hay calendario bajable) | Sin confirmar |

**No encontrado:** Córdoba (no apareció el sitio del Colegio, solo agregadores), Bahía Blanca, Neuquén, Río Negro y Jujuy (solo listas de diarios), Chubut, Santa Cruz, Tierra del Fuego, Corrientes, Misiones, Entre Ríos, San Juan, San Luis, Santiago del Estero, Catamarca, La Rioja, Chaco y Formosa. Se buscó en la web y se probaron unos 40 dominios. En La Pampa, Santa Rosa tiene una capa de farmacias con «grupo» (`geonodeide.santarosa.gob.ar`, licencia «especificada» sin decir cuál). No se bajó.

Según el agregador Busco Farmacia, solo hay «calendario público» en La Plata, Mar del Plata, La Pampa, Oberá, Bariloche, Viedma, Santa Fe y Tucumán. Es una sola fuente, pero coincide con lo encontrado.

### Relevamiento del conurbano, La Plata, Mar del Plata y Bahía Blanca (2026-12-10)

Informe del agente investigador, sin modificar nada.

- **Bahía Blanca, ciclo sin conexión:** el Colegio publica el calendario en JSON sin clave (https://api.colfarmabb.org.ar/api.php?endpoint=public_turnos, del 2026-09-29 al 2027-01-05).
  - Son 12 grupos de 4 a 6 farmacias, más Del Ángel SCS, que es de 24 h. El turno va de 8:30 a 8:30.
  - El grupo 0 rige el 2026-09-29. El ciclo coincide en 96 de 99 días; los otros 3 son el 3, 4 y 5 de diciembre, días especiales con 9 a 11 farmacias.
  - La lista de farmacias (https://colfarmabb.org.ar/farmacias) trae dirección, teléfono y coordenadas de las 134 y se cruza con el calendario por id.
  - El `robots.txt` solo cierra `/admin/` y `/matriculados/`. Las demás rutas de la API piden clave (401) y no se tocan.
- **Merlo, ciclo parcial:** el municipio publica (https://www.merlo.gob.ar/project/farmaciasdeturno/) solo del 1 al 15 de diciembre, en 8 zonas y sin teléfono.
  - Seis zonas repiten cada 9 a 12 días; Merlo Norte y Pontevedra no repiten en esos 15 días.
  - Falta pedirle el calendario a la filial.
- **La Plata:** hoy solo con el servidor (lista del día).
  - En capturas de Wayback, el 24/8 y el 27/10 comparten 16 de 21 farmacias: podría haber un ciclo de unos 16 días, pero es una hipótesis débil.
  - Para confirmarlo hay que juntar 16 a 32 días seguidos de la lista o pedirle el calendario al Colegio.
- **Mar del Plata y Berazategui:** hoy solo con el servidor. Mar del Plata tiene el selector de fecha desactivado.
- **Moreno:** el municipio tiene un servicio por fecha (POST a http://moreno.gob.ar/services/farmacias-turno/get-farmacias-turno.php), que dio HTTP 500. Hay que reintentarlo.
- **Malvinas Argentinas:** imagen mensual por localidad, no es un ciclo fijo.
- **Sin calendario publicado o que no se pudo leer:**
  - Quilmes (municipio desactualizado desde 2018).
  - Tigre y Avellaneda: certificado inválido. San Miguel: el dominio no resuelve. Florencio Varela: no responde.
  - Lanús, Lomas de Zamora y Vicente López: los dominios de sus filiales no resuelven.
  - La Matanza: la filial solo tiene Facebook.
  - Almirante Brown, Esteban Echeverría, Ezeiza, San Martín, José C. Paz, San Isidro, San Fernando y Tres de Febrero: sin calendario publicado.
  - Para estos queda el pedido al Colegio provincial (`pedidos-farmacias.md` §8).

### Histórico de las listas «solo hoy» (2026-12-10, sin publicar)

El servidor (`server/src/pharmacy/history.ts`) guarda una vez por día, después del cambio de turno, la página de cada fuente que solo publica «de turno hoy»: La Plata, Mar del Plata, Berazategui, la filial Morón (para seguir contrastando los ciclos de la zona oeste), Merlo y Moreno (hoy da HTTP 500 y se reintenta cada 3 horas). La guarda entera y comprimida, en `<DATA_DIR>/pharmacy-history/<fuente>/<AAAA-MM-DD>.html.gz` (en producción, el volumen `vikarg-data`), unos 50 KB por día en total. Se guarda la página y no lo que se lee de ella, para que sirva aunque el sitio cambie de formato. Con 4 a 8 semanas seguidas se analiza si los grupos se repiten (La Plata: ¿ciclo de 16 días?), y si es así la ciudad se suma sin conexión.

### Zona oeste del GBA: Hurlingham, Morón e Ituzaingó (consulta 2026-12-06)

- **Quién:** la filial «Morón, Hurlingham e Ituzaingó» del Colegio de Farmacéuticos de la Provincia de Buenos Aires (sede en Morón; https://colfarma.org.ar/contacto-filiales/). El Colegio provincial no publica turnos.
- **Hurlingham:** el municipio publica el calendario del mes en https://www.hurlingham.gob.ar/farmacias-de-turno/ (HTML; última modificación 2026-07-07). Son 8 grupos de 3 o 4 farmacias con nombre y dirección, sin teléfono, que rotan de a uno por día, de 8:30 a 8:30. Referencia: el grupo 0 es el lunes 2026-07-06. El 2026-12-06 da el grupo 1, el mismo que lista hoy el Colegio. **Sirve sin conexión como Rosario**, con la reserva de que el ciclo se infiere de julio y se contrastó un solo día. **Hecho el 2026-12-06** (`tools/pharmacy-duty`, con el aviso de confirmar por teléfono).
- **Morón e Ituzaingó:** solo la lista del día del Colegio, https://www.colfarmamoron.org.ar/FarmaciaSearch.aspx?a=2&l=0&t=1 (HTML ASP.NET, sin parámetro de fecha), con nombre, dirección, teléfono y WhatsApp por localidad. Sin calendario: solo con conexión (etapa 4). El `robots.txt` del Colegio dice `use=reference, ai-train=no`, así que van pocas consultas, una por día. La web de Ituzaingó no manda bien el certificado y no se leyó.
- **Revisión del 2026-12-10 (todo el partido de la filial):** cada localidad rota grupos fijos, uno por día, de 8:30 a 8:30: Castelar 18 grupos (A-R, más NIJUL 24 h en todos), Haedo-El Palomar 9 (A-I), Hurlingham 8 (A-H), Ituzaingó 15 (A-O), Morón 10 (A-J, incluye Morón Sur) y Villa Tesei 11 (A-K). Villa Sarmiento tiene una farmacia en la lista del Colegio y no aparece en el calendario. Lo encontré en https://www.ituzaingo-digital.com.ar/farmacias/ (medio privado, sin licencia declarada), que publica diciembre de 2026 y enero de 2027 con las farmacias de cada grupo (nombre, dirección, teléfono). El ciclo sigue sin cortes del 31/12 al 1/1 en las seis. El 2026-12-10, los grupos que da coinciden farmacia por farmacia con la lista del día del Colegio en las seis localidades (Haedo: el calendario suma Alfa Farma, que el Colegio no lista). Hurlingham (grupo F, Amoroso, Battaglia y Brussolo) coincide también con el ciclo que ya tiene la app (`refDate` 2026-07-06), pero en la app vence el 2026-12-31 (`validTo`): desde el 1/1 deja de mostrarse, aunque el ciclo sigue.
- **Hecho el 2026-12-10, sin publicar:** `tools/pharmacy-duty/build.mjs` (`OESTE`, `buildOeste`) suma Castelar, Haedo y El Palomar, Morón, Ituzaingó y Villa Tesei desde esa página: comprueba el ciclo contra los 62 días de diciembre y enero (y que el día 1 de cada mes caiga en su columna: el título del segundo mes dice «Enero 2026» por error), pasa a «24 horas» la farmacia que está en todos los grupos (NIJUL en Castelar; 24 Hs. y Nuevo Puente en Ituzaingó; Día y Noche en Villa Tesei) y toma el teléfono del calendario. Ubicación: Georef y, si no ubica o no responde, Nominatim (solo si da la casa) y por último el nombre en OSM. Georef estaba caído (HTTP 522) al armarlo: Ituzaingó y Villa Tesei quedaron con pocas ubicadas, hay que volver a correrlo con Georef. Hurlingham y las cinco nuevas valen hasta el 2027-06-30 (`validTo`); Rosario vence el 2026-12-31 hasta que salga el turnero 2027. En Buscar cercanos, la app junta las de turno de todos los calendarios que cubren el lugar (`schemesAt`), con la localidad de cada una. Pedido a la filial por el calendario oficial: `pedidos-farmacias.md` §7.
- **Licencia:** no declarada (CC BY, con crédito al Colegio y al municipio). **Pedido sugerido:** el calendario de rotación de los tres partidos y su conformidad, a la filial (tel. 011-7092-2340; verificar el correo al enviar).

### CABA (consulta 2026-12-06)

- **Norma:** Res. 1793/2014 del Ministerio de Salud de la **Nación** (no del GCBA): https://e-legis-ar.msal.gov.ar/htdocs/legisalud/migration/pdf/23686.pdf. Turno de 24 h cada 12 días, de 8 a 8, por zonas que son las jurisdicciones policiales. La fija la Dirección Nacional de Registro, Fiscalización y Sanidad de Fronteras. El Colegio (COFyBCF), ASOFAR y la CAF solo la difunden.
- **Lo que falta:** la «Planilla de Turnos Obligatorios», con la zona y el turno (1 a 12) de cada farmacia, y qué turno toca en una fecha de referencia. No está publicada en ningún lado que se haya podido abrir. Se modifica por disposiciones nacionales, por ejemplo la Disp. 758/2024. El Boletín Oficial respondió «Acceso automatizado no permitido» y no se salteó: alguien tiene que abrirlo desde un navegador. El dueño abrió el 2026-12-06 las Disp. 758/2024 y 1088/2024: cada una es la baja de una farmacia y solo ordena «eliminar de la planilla de turno obligatorio» su domicilio. **No traen la planilla.** Esos avisos sirven para mantenerla al día, pero no para armarla.
- **Otras fuentes:** el CSV de farmacias del GCBA (CC BY 2.5 AR) no trae turno ni zona. El buscador del GCBA estaba en mantenimiento. El sitio del COFyBCF no publica turnos.
- **Conclusión:** hoy **no se puede sin conexión**. Un ciclo de 12 días sin la planilla mostraría farmacias equivocadas.
- **Pedido sugerido:**
  - Pedirle la planilla vigente a la Dirección Nacional, por acceso a la información pública (Ley 27.275, en argentina.gob.ar).
  - O pedírsela al COFyBCF, por el WhatsApp o el correo de su página de inicio.

### Directorios de farmacias (para ubicar y cruzar)

| Dato | Fuente | Licencia | Contenido |
|---|---|---|---|
| Farmacias de CABA | https://cdn.buenosaires.gob.ar/datosabiertos/datasets/ministerio-de-salud/farmacias/farmacias.csv (modificado 2026-12-02) | CC BY 2.5 AR | 1.240; 100 % con lat/lon, 84 % con teléfono |
| Farmacias PAMI | https://datos.pami.org.ar/dataset/farmacias (agosto 2026) | CC BY 4.0 | 15.243 en todo el país; nombre y domicilio en texto, **sin coordenadas** |
| REFAR / REFES (Ministerio de Salud) | https://datos.gob.ar/dataset/listado-de-establecimientos-de-farmacias (XLSX 2024-12-27) | CC BY (según la API; una página vieja decía «no especificada») | No se pudo bajar: el servidor manda mal la cadena TLS y no se salteó la verificación. Falta ver si trae coordenadas |
| OSM (lo que ya usamos) | `pharmacy-XX.json` | ODbL | AR 8.235 farmacias (87 % con nombre, 58 % con dirección). El índice del servidor guarda el id y las etiquetas: de 25.487 farmacias, 2.552 tienen `opening_hours` y 306 son `24/7` |

## 2. Chile, Uruguay y el resto

| País | Fuente | Licencia | Estado |
|---|---|---|---|
| **Chile** | MINSAL/Farmanet: `https://midas.minsal.cl/farmacia_v2/WS/getLocalesTurnos.php` (turnos) y `getLocales.php` (todas), en https://datos.gob.cl/dataset/farmacias-en-chile («actualizado diariamente») | **CC BY declarada** | Los dos endpoints y `minsal.cl/farmacias-de-turno/` dan **403 de Cloudflare** desde el servidor, y no se saltea. No se vieron los campos (se sabe que hay comuna y dirección; lat/lon sin confirmar). Sistema: turno nocturno (23 a 8) por comuna, asignación semestral (DS 466). **Hay que pedir acceso a MINSAL** |
| Uruguay | Decretos 230/987 (Montevideo) y 82/987 (interior): turnos semanales de sábado a sábado, que proponen los Centros de Farmacias | — | Sin lista oficial publicada. Hay farmacias 24 h en Montevideo (Farmashop y otras), según una sola fuente sin licencia |
| Paraguay | DINAVISA (registro de establecimientos, 404) | — | Nada encontrado |
| Bolivia | SEDES y colegios | — | Hay indicios de un «turno farmacéutico», sin calendario público |
| Perú | DIGEMID (SI-DIGEMID: 92.263 establecimientos en PDF, sin coordenadas) | — | No hay sistema de turnos visible; cadenas 24 h |
| Brasil | «Plantão» municipal (Lei 5.991/1973, art. 56) | — | Sin fuente nacional; listas sueltas en diarios locales. El CNES (OpenDataSUS, CC BY-ND 3.0, se puede usar con crédito) trae coordenadas, pero no se confirmó que incluya farmacias privadas |

La búsqueda en Paraguay, Bolivia y Perú rindió poco (el buscador devolvía sobre todo Argentina y España). Que no apareciera nada no prueba que no exista.

## 3. Sin conexión: cómo sería

- **Ciclo fijo (Rosario):** se guardan las listas de cada turno (unos 26 × 19 registros, pocos KB) y la fecha de referencia. El teléfono calcula el turno del día sin red. Hay que tener en cuenta el corte de las 8 de la mañana: entre las 0 y las 8 sigue el turno del día anterior. Se renueva una vez por año.
- **Calendario mensual (Mendoza, Santa Fe):** el servidor baja el PDF del mes, lo convierte en una lista día → farmacias y el teléfono la guarda. Si el mes vence sin renovar, se avisa «calendario vencido».
- **Solo el día (La Plata, Mar del Plata, Tucumán, Chile si se consigue acceso):** con conexión se muestra la lista de hoy y sin conexión, la última con su fecha. No sirve para planificar.
- El turno puede cambiar a último momento. Siempre va como **informativo**, con la fuente, la fecha del calendario y «llamá antes de ir».

## 4. Cruce con OSM

- El turnero trae nombre y dirección, sin coordenadas, y OSM está muy incompleto: en Rosario solo se cruza el 22 %. La propuesta es **geocodificar en el servidor**, al armar el paquete:
  1. con el directorio oficial cuando exista (CABA tiene coordenadas; PAMI sirve para normalizar nombre y domicilio);
  2. con la API Georef de direcciones (`POST /direcciones`, datos abiertos), que interpola alturas sobre cuadras y ya se usa en `server/src/address/georef.ts`;
  3. por último, el cruce con OSM (nombre normalizado y misma calle y altura a menos de 150 m) para tomar el id, el teléfono y el horario.
- Lo que no se ubique se muestra igual en la lista, con su dirección y sin punto en el mapa.
- `pharmacy-XX.json` no guarda el id de OSM. Si hace falta, se agrega en `tools/osm-index` (el índice ya lo tiene).

## 5. Propuesta de etapas

| Etapa | Qué | Estimado |
|---|---|---|
| **0. Pedidos** (sin código) | Mail a MINSAL por el acceso a `getLocalesTurnos` (Cloudflare). Mail a COFASAL por el calendario de grupos y al Colegio de Rosario por permiso y aviso del turnero 2027. Ubicar el índice vigente de Mendoza | ~1 h |
| **1. Rosario sin conexión** | `tools/` arma `pharmacy-duty-AR-rosario.json` desde el PDF (turnos, ciclo y fecha de referencia) y geocodifica con Georef. En **Buscar cercanos → Farmacia** aparece una sección «De turno hoy» arriba, solo si estás cerca de una ciudad con calendario: las de turno, ordenadas por distancia, con el crédito al Colegio, la fecha del calendario, el horario (8 a 8) y «llamá antes de ir». En el mapa de cercanos se marcan con otro color | 8-12 h |
| **2. Farmacias 24 h de OSM** (todos los países) | Sumar `opening_hours` (o solo `24/7`) a `pharmacy-XX.json` y marcar «abierta las 24 h» en la lista. Cubre algo en todos lados, también Uruguay y Perú | 3-5 h |
| **3. Más ciudades con calendario** | Mendoza (PDF mensual, cruce por nombre), Santa Fe y Santo Tomé (afiche con OCR o carga a mano), Salta (si llega el calendario), Tucumán (si el AJAX da días futuros). Cada una es un lector propio y se renueva en `update-data.sh` | 4-8 h por ciudad |
| **4. «Solo hoy» con conexión** | La Plata, Mar del Plata y Chile (si MINSAL da acceso): el servidor lo consulta una vez por día y lo sirve; el teléfono guarda la última lista con su fecha | 6-10 h |
| 5. Capa del mapa | Capa «Farmacias de turno» en el mapa principal, si las etapas anteriores dan cobertura suficiente | 3-4 h |

**Estado (2026-12-06):** el dueño eligió las etapas 0, 1 y 2, y están hechas. Pedidos en `pedidos-farmacias.md` (sin enviar). Rosario: `tools/pharmacy-duty/build.mjs` → `pharmacy-duty-AR.json` (45 KB; 503 farmacias, 475 ubicadas con Georef filtrando por la localidad censal de Rosario; 27 con teléfono de OSM). Farmacias 24 h de OSM: `h24` en `pharmacy-XX.json` (AR 99, BR sudeste 289, UY 36…).

**Etapa 3 (2026-12-10):**
- **Tucumán, hecho:** el sitio de COFATUC da las de turno de cualquier fecha (`admin-ajax.php?action=fdt_dia&fecha=…`), también futuras. Con 60 días bajados (10/12/2026 a 7/2/2027) cada localidad sigue un ciclo fijo: 22 días (San Miguel, Yerba Buena, Tafí Viejo, Concepción y alrededores), 15 (Aguilares, Lules, Monteros), 10 (Bella Vista), 8 (Famaillá, Alberdi, Simoca) y 4 (La Cocha). Son 22 localidades (`TUCUMAN` en `tools/pharmacy-duty/build.mjs`). Georef no tiene la numeración de las calles de Tucumán: con Nominatim y el nombre en OSM se ubica algo más de la mitad (San Miguel 110 de 191); las otras salen en la lista sin distancia. Vale hasta el 2027-06-30 (`inferred`, «confirmá por teléfono»); para renovar, volver a correrlo.
- **Mendoza:** el sitio de Salud (`informacionoficial.mendoza.gob.ar`) da 403 desde CloudFront y el patrón viejo de los PDF ya no existe (2026-12 da 404). No se saltea: hay que pedir el calendario al Ministerio.
- **Salta:** el PDF del Colegio trae los 15 grupos, pero no qué grupo toca cada día; ni el sitio ni el PDF lo dicen. Sigue el pedido a COFASAL (`pedidos-farmacias.md`).
- **Santa Fe y Santo Tomé:** el afiche del mes es una imagen (2,7 MB): haría falta OCR o carga a mano todos los meses. Sin hacer; lo decide el dueño.

**Etapa 4 (2026-12-10), hecha:** La Plata, Mar del Plata y Berazategui con conexión (`server/src/pharmacy/today.ts`, `GET /api/pharmacy/today`; app: `loadDutyToday` en `pharmacyDuty.ts`). El servidor reusa la página que guarda el histórico (una consulta por fuente y por día) y la sirve como un calendario de un solo día: la app no necesita lógica nueva y nunca muestra una lista vieja. Merlo (solo una quincena por zona) y Moreno (HTTP 500) no entran; Chile sigue sin acceso a MINSAL.

**Recomendación original:** empezar por la 0 y la 1 (Rosario), que define el formato y la interfaz. Sumar la 2, que es barata y cubre todos los países. Ir a la 3 ciudad por ciudad, según lo que pida el dueño. Para las ciudades sin dato, Buscar cercanos no muestra la sección «De turno hoy» (no se inventan turnos). Como mucho, se pone el enlace al Colegio de la provincia.
