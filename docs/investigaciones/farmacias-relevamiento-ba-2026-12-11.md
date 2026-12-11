# Farmacias de turno: relevamiento de la provincia de Buenos Aires (2026-12-11)

Consulta: 2026-12-11 (agente investigador). Complementa «Relevamiento del conurbano…» de `farmacias-de-turno.md` (2026-12-10). Todo es lectura de páginas públicas, con `User-Agent: VikArg-Prepping-Tools/1.0`, pocas consultas por sitio, sin saltear certificados, claves ni protecciones. Nada se copió al repositorio. Los archivos de trabajo quedaron en `/tmp/claude-1000/s/418897104782/scratchpad/ba/` (no hace falta conservarlos).

Criterio de licencia (CLAUDE.md): sin licencia declarada = CC BY (crédito al Colegio o al municipio, enlace y fecha). Dos fuentes declaran «todos los derechos reservados» o prohíben el acceso automático en `robots.txt`: están marcadas y quedan **fuera** hasta que el dueño decida.

## Resumen priorizado

Se puede sumar ya, con ciclo o calendario sin conexión:

| # | Ciudad | Quién publica | Qué da | Ciclo | Esfuerzo |
|---|---|---|---|---|---|
| 1 | **San Fernando** (Victoria, Virreyes) | Colegio de Farmacéuticos de San Fernando | HTML, diciembre 2026 + 1 a 5/1/2027, nombre y dirección | **17 días**, verificado (cada día = el de 17 días después, 36 días) | Bajo (HTML limpio) |
| 2 | **La Plata** (mejora) | Colegio de Farmacéuticos de La Plata | PDF mensual con texto, 16 grupos (A a P) | **16 días**, confirmado en el PDF de diciembre | Medio (solo direcciones de esquina, sin nombre) |
| 3 | **Zárate** y Lima | Colegio de Farmacéuticos de Zárate | PDF mensual, 3 farmacias por día, nombre y dirección | **26 días**, 5 de 5 pares coinciden | Medio-alto (PDF sin capa de texto: OCR o carga a mano) |
| 4 | **Tandil** | Sitio «FarmaTurno Tandil» (enlazado desde la web de la Municipalidad) | JSON: 214 días (1/6 a 31/12/2026) y 46 farmacias con teléfono | **13 días**, 28 grupos | **Bloqueado**: «© FarmaTurno Tandil, todos los derechos reservados». Ver §1.4 |
| 5 | **Balcarce** | Colegio de Farmacéuticos de Balcarce | Google Sites, diciembre hasta el 20; 13 farmacias con dirección y teléfono | Rotación de 6 + refuerzos de fin de semana | Bajo, pero la página queda corta |
| 6 | **Trenque Lauquen** | Municipalidad | JSON público: de hoy a fin de mes (22 días), nombre, calle, número y teléfono | No hay ciclo (una farmacia por día, irregular) | Bajo |
| 7 | **Tres Arroyos** | Colegio (filial Tres Arroyos) | HTML: calendario de diciembre, 2 por día, solo nombres; 19 farmacias aparte | No hay ciclo claro | Bajo-medio |
| 8 | **Florencio Varela** | Municipalidad | HTML ASP.NET con calendario; 5 o 6 por día, nombre y dirección | No hay ciclo visible (14 días leídos) | Medio (un POST por día) |

«Solo hoy», con conexión: Junín (municipal), Luján (Colegio, con coordenadas), Pilar (Colegio, derechos reservados), Pinamar (Telpin, privada). Detalle en §2.

Pergamino tiene directorio oficial con coordenadas y la letra de grupo de cada farmacia, pero falta qué letra toca cada día (§3).

## 1. Con ciclo o calendario, sin conexión

### 1.1 San Fernando (Victoria, Virreyes, Pacheco): sumar

> **Hecho (2026-12-11):** `SAN_FERNANDO` en `tools/pharmacy-duty/build.mjs`; ciclo de 17 comprobado en los 36 días.

- **Quién:** Colegio de Farmacéuticos de San Fernando (Av. del Libertador 1184; 4744-5310).
- **URL:** https://colfarmasanfdo.org.ar/turnero.html
- **Formato:** HTML estático (tabla). Una fila de fechas (2 días) y una fila con las farmacias de cada día separadas por `<br>`. Formato de cada farmacia: `Nombre: dirección localidad.` (ej. «Melesi: 9 de Julio 1493 San Fdo.»). Sin teléfono ni coordenadas.
- **Período:** «Farmacias de turno: DICIEMBRE 2026», del 1/12 al 3/1/2027 (hoy 36 días, con el 4 y el 5/1 repetidos). Mensual: se renueva a mano.
- **Turno:** de 8:30 a 8:30.
- **Ciclo (datos reales):** 36 días leídos. El día D trae exactamente las mismas farmacias que el D+17 en los 19 pares comparables. Un grupo de 1 o 2 farmacias por día, unas 34 farmacias distintas. El 1/12 se repite el 18/12 y el 4/1, el 2/12 el 19/12 y el 5/1. **Ciclo de 17 días.** Referencia: 2026-12-01 = grupo 0 (Canal San Fdo. + Iriondo 609).
- **Licencia:** no declarada. `robots.txt`: no se leyó (la página responde 200 sin barreras).
- **Consulta:** 2026-12-11.
- **Nota:** antes figuraba «San Fernando: sin calendario publicado». Estaba en el sitio del Colegio, no en el del municipio (`sanfernando.gob.ar` no tiene nada).

### 1.2 La Plata: calendario mensual y ciclo de 16 días

- **Quién:** Colegio de Farmacéuticos de La Plata.
- **URL fija (se pisa cada mes):** https://www.colfarmalp.org.ar/wp-content/uploads/turnos/lp.pdf (Last-Modified 2026-12-01; título «TURNOS DE FARMACIAS DE LA PLATA, DICIEMBRE 2026»).
- **Formato:** PDF de 1 página **con texto** (`pdftotext -layout` funciona), ~58 KB. Dos mitades (días 1 a 15 y 16 a 31). Cada día trae 4 columnas de 4 a 6 farmacias (las 4 zonas) y una **letra de grupo** (A a P, 16 grupos).
- **Qué trae:** solo la **dirección por cruce de calles** («7 Y 86», «44 E/ 201 Y 202», «DG.73 Y 34»). **No trae nombre, teléfono ni coordenadas.** Sirve para cruzar con la lista del día que ya lee el servidor (`/turnos-la-plata/`, que sí trae nombre, teléfono y coordenadas), o para geocodificar las esquinas.
- **Ciclo:** el grupo A cae el 1/12 y el 17/12, el B el 2/12 y el 18/12, etc. Las listas del 1 y del 17 coinciden salvo 2 o 3 farmacias por cambios puntuales. **Confirma el ciclo de 16 días** que era hipótesis (la hipótesis de Wayback del 24/8 y el 27/10). Los cambios entre ciclos son lo que hay que mirar mes a mes.
- **Licencia:** no declarada. `robots.txt`: no se leyó.
- **Consulta:** 2026-12-11.
- **Cuidado:** al ser un PDF que se pisa, hay que guardarlo cada mes (los grupos pueden cambiar de un mes a otro).

### 1.3 Zárate y Lima: ciclo de 26 días, PDF sin texto

- **Quién:** Colegio de Farmacéuticos de Zárate.
- **URL:** https://colfarmazarate.com/TURNOS-ZARATE.pdf y https://colfarmazarate.com/TURNOS-LIMA.pdf (enlazados desde https://colfarmazarate.com/, botones «Descargar turnos de Zárate / de Lima»; Last-Modified 2026-11-30; título «TURNOS-QR Diciembre»).
- **Formato:** PDF de 5 páginas, ~6 MB cada uno, **sin capa de texto** (texto convertido a curvas; `pdftotext` devuelve vacío). Hay que leerlo con OCR (no hay `tesseract` en este servidor) o cargarlo a mano. Cada tarjeta: día, 3 farmacias, con calle y número.
- **Período:** del lunes 30/11 al 31/12/2026 (4 días por página, 8 por página al comienzo). Mensual, URL fija.
- **Ciclo (leído a ojo en 2 páginas):** 3 farmacias por día. El 2/12 (Unreim, Coria, Casey) = el 28/12; el 3/12 (Stricker, Anfolisi, Madeira) = el 29/12; el 4/12 (Ferrari, Bortolussi, Villa Fox) = el 30/12; el 5/12 (Fridman, Adrados, Justa Lima) = el 31/12. **Ciclo de 26 días**, como Rosario. Sin verificar contra todos los días.
- **Licencia:** no declarada. `robots.txt`: da 404.
- **Consulta:** 2026-12-11.
- **Con el ciclo de 26 días y 26 tarjetas leídas** (con OCR o a mano, una sola vez) el teléfono calcula todo el año; solo hay que revisar que el ciclo no se corte en los feriados.

### 1.4 Tandil: ciclo de 13 días, pero con «derechos reservados»

> **Hecho (2026-12-11):** `TANDIL` en `tools/pharmacy-duty/build.mjs`, con crédito (el pie protege la página, no los datos: decisión del dueño). Grupos de las últimas 5 vueltas; los canjes por venir van en `exceptions`.

- **Quién:** «FarmaTurno Tandil», sitio https://farmaciasdeturnotandil.com.ar/ que enlaza la Municipalidad de Tandil en su menú oficial («Farmacias de turno», `tandil.gob.ar`). El Colegio de Tandil (Mitre 949, 0249-4448320) no tiene sitio propio que se haya podido ubicar.
- **Datos:** `GET /api/shifts` (JSON, 214 días: 2026-06-01 a 2026-12-31, sin huecos) y `GET /api/pharmacies` (46 farmacias con nombre, dirección y, en 46, teléfono; sin coordenadas, con enlace de Google Maps). Se hicieron 1 consulta a cada endpoint.
- **Ciclo (datos reales):** 28 conjuntos distintos de farmacias; la distancia entre apariciones de la misma farmacia es de 13 días en 669 de 714 intervalos. **Ciclo de 13 días**, con excepciones de feriado o refuerzo (de 1 a 12 días y de 26 días).
- **Licencia: el pie de la app dice «© 2026 FarmaTurno Tandil. Todos los derechos reservados».** Por la política del proyecto es «derechos reservados declarado» (no se usa sin autorización). El `robots.txt` permite todo (`Allow: /`). No se sabe si el dato original es del Colegio.
- **Decisión pendiente:** el ciclo de 13 días es un dato fáctico, pero el conjunto de la web es de un tercero. Para usarlo hace falta la autorización de ese sitio o del Colegio de Tandil. No se envió ningún pedido.

### 1.5 Balcarce: rotación de 6 en una página corta

- **Quién:** Colegio de Farmacéuticos de Balcarce (Google Sites). https://www.colbalcarce.com/farmacias-de-turno y https://www.colbalcarce.com/farmacias-de-balcarce (se linkea desde `balcarce.gob.ar`, menú «FARMACIAS DE TURNO»).
- **Calendario:** «DICIEMBRE 2026», del martes 1/12 al domingo 20/12, un nombre por día (a veces dos), de 9:00 a 9:00. Título de la página dice «NOVIEMBRE, 2026» (descuido).
- **Directorio:** 13 farmacias con dirección y teléfono (Benites, Del Cerro, Del Patio, Freitas, Galindo, Marioli, Medrano, Norte, Rapacini, San Antonio, San José, Santa Inés, Vuotto). Sin coordenadas.
- **Ciclo:** Del Cerro, Galindo, Medrano, Benites, Marioli, San José-Vuotto, y vuelve (6 días) hasta el 12/12; desde el 13/12 los fines de semana y feriados suman una farmacia más (ej. «DEL CERRO – SAN JOSE PLAZA», «GALINDO – NORTE»). Hay que modelarlo como rotación de 6 más refuerzos de fin de semana: sin confirmar.
- **Licencia:** no declarada (Google Sites). Solo cubre 20 días: sirve como calendario corto.
- **Consulta:** 2026-12-11.

### 1.6 Trenque Lauquen: JSON municipal, mes en curso

- **Quién:** Municipalidad de Trenque Lauquen. Página https://www.trenquelauquen.gov.ar/farmacias/ (componente React `farmaciasmensual`).
- **Endpoint:** https://www.trenquelauquen.gov.ar/wp-json/muniapi/v1/getfarmaciavigentes (JSON sin clave, 4,7 KB). Devuelve de hoy a fin de mes: 22 días (10 al 31/12/2026), 29 turnos, con `farmacia`, `direccion`, `nrocalle`, `telefono`, `refuerzo` («si» para la segunda farmacia de fin de semana y feriado, que atiende de 10 a 22) y `dianombre`. Sin coordenadas.
- **Ciclo:** no hay; una farmacia por día, repetidas sin patrón fijo (Quarteroni el 12, 15 y 31; Cicconi el 27 y 30). Sirve como calendario del mes, no se puede extender.
- **Turno:** de 8 a 8 del día siguiente (en la página). Horarios de atención: lunes a viernes de 8 a 12:15 y de 16 a 20:30, sábados de 8:30 a 12:30; el resto, solo urgencias.
- **Licencia:** no declarada. `robots.txt` solo cierra `/wordpress/wp-admin/`. Dejar 1 consulta por día.
- **Consulta:** 2026-12-11.

### 1.7 Tres Arroyos: calendario del mes

- **Quién:** Colegio de Farmacéuticos de la Provincia de Buenos Aires, filial Tres Arroyos. https://www.colfarmatsas.com.ar/ (enlazada desde el sitio municipal solo por un sistema de turnos médicos; la lista de farmacias es del Colegio).
- **Qué da:** HTML con «Calendario de turnos, Diciembre 2026» (2 farmacias por día, solo apellido o nombre), «Farmacias de turno hoy» (nombre, dirección, teléfono) y un listado de 19 farmacias con «Ver detalles». El sitio dice «Copyright COLFARMA 2025, All Rights Reserved».
- **Ciclo:** no hay uno general. Pascual y Di Marco van juntas el 1, 9, 17 y 25 (cada 8 días); el resto no se repite.
- **Licencia:** «All Rights Reserved» en el pie (genérico de plantilla, sin prohibir expresamente copiar). Detrás de Cloudflare pero respondió sin desafío; el `robots.txt` trae las «content signals» de Cloudflare (se leyó solo el principio: hay que revisarlo entero antes de automatizar).
- **Consulta:** 2026-12-11.
- **Advertencia:** el copyright de pie es el de la plantilla; si se usa, mejor pedir conformidad. Los nombres del calendario no traen dirección: hay que cruzar con la lista de 19 farmacias.

### 1.8 Florencio Varela: calendario municipal por POST

- **Quién:** Municipalidad de Florencio Varela. https://www.varela.gob.ar/farmaciasdeturno/ (el dominio `florencio-varela.gob.ar` y `fvarela.gob.ar` no resuelven; el vigente es `varela.gob.ar`).
- **Formato:** HTML ASP.NET WebForms. Un calendario del mes con `__doPostBack('tur_fecha', N)` por día; cada POST (con `__VIEWSTATE`) devuelve las farmacias de ese día. Cada una trae nombre y dirección con localidad; sin teléfono ni coordenadas. «El turno comprende desde las 9hs. del día indicado hasta las 9hs. del día siguiente».
- **Datos reales:** se leyeron los 14 primeros días de diciembre (15 consultas, con 1,2 s de pausa): de 5 a 6 farmacias por día. **No se ve ciclo** (ninguna combinación se repitió en 14 días). Amarelle aparece los días 2, 4, 5, 8 y 9 (¿24 h?).
- **Costo:** unos 30 POST por mes para armar el calendario completo, una vez por mes. Es poco, pero es más que «pocos pedidos».
- **Licencia:** no declarada. `robots.txt` solo cierra `/certificados/`.
- **Consulta:** 2026-12-11.

## 2. «Solo hoy», con conexión

| Ciudad | Quién | URL | Formato y contenido | Licencia / robots | Confianza |
|---|---|---|---|---|---|
| **Junín** | Municipalidad | https://www.junin.gob.ar/servicio/farmacias-de-turno | HTML (Drupal): fecha y 3 farmacias del día (nombre, dirección, teléfono); de 8 a 8. Ignora el parámetro `?fecha=`. Sin coordenadas | Sin declarar; robots estándar de Drupal | Oficial |
| **Luján** | Colegio de Farmacéuticos de la Ciudad de Luján | https://farmaciasdeturno.colfarmalujan.org.ar/ | HTML (Django) «Farmacias de turno ahora»: por localidad (Luján, Pueblo Nuevo), nombre, dirección, teléfono y **coordenadas** (enlace de Google Maps con `loc:lat+lon`). Cambia a las 8:30. Hay un `/recargar_turnos/` que no se tocó | Sin declarar; `robots.txt` no existe | Oficial |
| **Pilar** | Colegio de Farmacéuticos de Pilar | https://colfarma.info/pilar/farmacias-de-turno/ (existe `?turno=AAAAMMDD` en las versiones archivadas, sin probar) | HTML (WordPress): por localidad (Del Viso, La Lonja, Pilar, Pte. Derqui, Villa Rosa), nombre, dirección, teléfono y «Ver mapa»; de 8 a 8 | **«Todos los derechos reservados 2025»** en el pie: queda fuera hasta autorización | Oficial, pero con reserva |
| **Pinamar** (y Ostende) | Telpin Cooperativa Telefónica (empresa privada) | https://telpin.com.ar/farmacias-de-turno/ → función pública `https://us-central1-telpin-api.cloudfunctions.net/farmacias-deTurno` | JSON sin clave: 2 farmacias con dirección, teléfono y **coordenadas**, «actualizado 10/12/2026 09:00». No dice de dónde sale | Sin declarar; robots permite todo menos `/admin/` | **Sin confirmar** (privada, sin fuente citada) |

- Pilar y Chacabuco usan el mismo servicio de sitios de filiales del Colegio (`colfarma.info/<slug>/`, sitios de WordPress); ese dominio solo tiene esos dos más Quilmes y Chascomús (sin turnos) y San Isidro (da error 500 en `/colfarmasanisidro/farmacias-de-turno/`). En el dominio se probaron unos 60 nombres de partidos.
- Chacabuco (https://colfarma.info/chacabuco/calendar/turnos/) lista solo **9 días** (4 al 12/12) tomados de un calendario de Google, con apellidos y sin dirección, sin ciclo. Sirve como «próximos días» y nada más.

## 3. Hallazgos parciales (falta un dato)

- **Pergamino:** la Municipalidad tiene un directorio de 68 farmacias en su IDE (GeoNode): https://geonode.pergamino.gob.ar/geoserver/ows?service=WFS&version=1.0.0&request=GetFeature&typename=geonode%3Afarmacias&outputFormat=csv&srs=EPSG%3A4326 (CSV de 22 KB, UTF-8, coma; campos `nombre, direccion, telefono, letra_turno, fuente, actualizacion, lat, lon, observacion_turno`; 67 de 68 con coordenadas y 65 con teléfono; fuente Colegio de Farmacéuticos de Pergamino; la mayoría con fecha «Agosto 2019», 8 con «febrero 2026»). 12 letras de turno (A a L; una farmacia en «C, H»; 9 sin turnos). **Falta el calendario: qué letra toca cada día.** Metadatos del GeoNode: «Farmacias del Partido de Pergamino», atribución Municipalidad de Pergamino, licencia vacía, última actualización 2026-05-11. Ni la web municipal ni la del Colegio (`colfarmapergamino.org.ar` solo redirige a `colfarma.org.ar`) lo publican donde se miró. Con la referencia de un día (la letra de hoy) y un ciclo de 12 podría armarse, pero no está confirmado que sea un ciclo estricto.
- **San Nicolás:** hay letras de grupo (los diarios locales publican «Farmacias de turno en San Nicolás: F, J…» y una lista por día), pero **no hay fuente oficial**: `colfarmasannicolas.com.ar` es una página de «sitio creado» sin contenido. Los diarios no se usan como fuente.
- **Necochea y Quequén:** el calendario del mes (con teléfonos) lo reproduce el portal turístico privado https://portalnecochea.com.ar/farmacias-de-turno/, que dice «proporcionadas por el Colegio de Farmacéuticos de Necochea» (turno de 9 a 9). No se halló sitio del Colegio: solo sirve para saber que existe. La filial figura en `colfarma.org.ar` (calle 60 Nº 2744).
- **Olavarría:** https://farmaciasdeturnoolavarria.com.ar/ muestra turnos por día de diciembre 2026 y dice «Fuente de los turnos: Colfarma»; la hace DH Multimedios (privada, con app en Google Play). No se consultó su API. No hay fuente oficial hallada (el municipio solo tiene fichas de farmacias en «Gobierno Abierto»).

## 4. Descartado, con el motivo

**Reintentos del conurbano (2026-12-11):**
- Moreno: el POST a `moreno.gob.ar/services/farmacias-turno/get-farmacias-turno.php` sigue dando HTTP 500 (2 intentos); `www.moreno.gob.ar` no resuelve.
- Tigre: `www.tigre.gob.ar` sigue con certificado inválido (no se saltea); `tigre.gov.ar` no responde.
- Avellaneda: el sitio ya responde (`avellaneda.gob.ar`, 200) pero no tiene página de farmacias de turno (la de salud solo trae texto de 2020).
- San Miguel: `sanmiguel.gob.ar` no resuelve; `msm.gov.ar` responde y no tiene farmacias de turno.
- Los dominios de las filiales de Lanús, Lomas, Quilmes y Vicente López (los de la lista del Colegio provincial) siguen sin resolver. Lanús y Vicente López tienen portales municipales sin farmacias. Quilmes: `colfarma.info/quilmes/` solo trae noticias.
- Almirante Brown, Echeverría, Ezeiza, San Martín, San Isidro, Tres de Febrero, La Matanza, Malvinas Argentinas, Berazategui: portales municipales sin calendario (Berazategui ya está con la lista del día).

**Interior:**
- **Escobar:** https://www.escobar.gob.ar/municipio/guardias-y-farmacias/ carga la lista desde `https://apiweb.escobar.gob.ar/api/datos.php?que=farmacias` (JSON, 7 días, nombre, localidad, dirección; teléfono vacío). **Descartada:** el `robots.txt` de la API dice `Disallow: /` («no se indexa») y el sitio declara «© Municipalidad de Escobar. Todos los derechos reservados». Se hizo 1 consulta al endpoint antes de leer ese `robots.txt`; no se repetirá. Si el dueño lo autoriza, es el mejor dato de la zona norte.
- **Bragado:** `farmaciasbragado.com.ar` (enlazada desde `bragado.gov.ar`) usa `api.farmaciasbragado.com.ar/api_v1/guardias/getToday`, que responde 401 «Credenciales inválidas»: pide clave, no se usa.
- **Partido de la Costa:** https://lacosta.gob.ar/farmacias/ trae solo el directorio por localidad (nombre, dirección, teléfono) y manda a un agregador privado para los turnos; «cambios bajo la responsabilidad del Colegio de Farmacéuticos de La Costa». Sin turnos.
- **Chascomús:** `colfarma.info/colfarchascomus/` dice «Farmacias de turno: hacé clic aquí» y lleva a Instagram. Sin fuente web.
- **Azul, Campana, Mercedes, Chivilcoy, 9 de Julio, Pehuajó, Dolores, Coronel Suárez, Punta Alta, San Pedro, Cañuelas, Lobos, Saladillo, Villa Gesell, Bolívar:** los portales municipales y los dominios probables de los Colegios (unos 1.500 nombres) no mostraron página de turnos. Bolívar publica en un diario local. Mercedes, Necochea, Lobos, Punta Alta y San Nicolás: los sitios municipales no resolvieron o no tienen la página. En Chivilcoy y Dolores, «farmacias» es otra cosa (recolección de medicamentos vencidos, una muestra).
- **Colegio provincial (`colfarma.org.ar`):** no tiene buscador de turnos por partido. Su página «Farmacias de Turno – Información» (https://colfarma.org.ar/42425-2/) es un aviso de la COFA sobre el rol de la farmacia de turno. Sí vale su «Contacto Filiales» (https://colfarma.org.ar/contacto-filiales/): unas 70 filiales con presidente, domicilio y teléfono (sin contar exactamente), útil para los pedidos formales (no se envió nada).
- Agregadores (Busco Farmacia, Buscando Farmacias, FarmaTurno, farmaciadeturnoahora, diarios): solo sirvieron para ubicar fuentes.

## 5. Contradicciones y avisos

- Tres de las fuentes nuevas declaran «todos los derechos reservados» (Tandil/FarmaTurno, Escobar, Pilar) y una tiene el pie de plantilla de «All Rights Reserved» (Tres Arroyos). El dueño decide si las usa con permiso. Las demás no declaran nada.
- Mismo ciclo, distinto sitio: no hay doble fuente para ninguna ciudad nueva, así que todas las inferencias son «oficial con ciclo inferido» (usar el aviso «confirmá por teléfono»).
- La búsqueda web (`WebSearch`) devolvió casi siempre ruido de otras ciudades; lo que sirvió fue probar dominios y leer los menús de los sitios municipales.

## 6. Pendientes sugeridos (sin hacer)

1. San Fernando: sumarlo (como `OESTE` en `tools/pharmacy-duty/build.mjs`, un lector propio). Ciclo 17, referencia 2026-12-01.
2. La Plata: leer `lp.pdf` cada mes (guardarlo, como el histórico), cruzando esquinas con la lista del día; confirmar con 2 meses que los 16 grupos se mantienen.
3. Zárate: OCR o carga a mano de 26 tarjetas, ciclo 26.
4. Pedir autorización por escrito (no se mandó nada) a FarmaTurno Tandil / Colegio de Tandil, a la Municipalidad de Escobar y al Colegio de Pilar.
5. Pergamino: pedir al Colegio la letra de cada día (el directorio con coordenadas ya está).
