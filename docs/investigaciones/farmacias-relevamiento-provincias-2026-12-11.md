# Farmacias de turno: relevamiento de las provincias argentinas (consulta 2026-12-11)

Agente `vikarg-investigador`. Sin código, sin tocar el repositorio. Todo se leyó el 2026-12-11 con pocos pedidos por sitio (`curl -4`, User-Agent `VikArg-Prepping-Tools/1.0`). Los archivos bajados quedaron en `/tmp/claude-1000/s/418897104782/scratchpad/` (subcarpetas `chubut`, `sl`, `tdf`, `p`, `mun`, `agg`); no se copiaron al repositorio.

Alcance: provincias fuera de Buenos Aires y CABA, sin esperar respuesta de nadie. No se repite lo que ya hay (Rosario, 22 localidades de Tucumán), ni Mendoza, Salta, Santa Fe capital y Santo Tomé.

Cómo se encontraron las fuentes: el buscador web rindió muy poco (solo agregadores y diarios). Lo que funcionó fue el listado oficial de entidades de la COFA (https://portal.cofa.org.ar/inicio-2/colegios/, que da el sitio de cada Colegio) y los enlaces «Fuente» o «cronograma oficial» de los agregadores (solo para ubicar al organismo, no como dato).

## Resumen priorizado

| # | Ciudad | Quién publica | Modo | Valor para la app |
|---|---|---|---|---|
| 1 | **San Luis (ciudad)** | Colegio de Farmacéuticos de San Luis | **Ciclo fijo de 15 grupos, calendario anual** (verificado los 365 días de 2026) | Alto: igual que Rosario. Un solo archivo al año |
| 2 | **Rawson y Playa Unión** y **Rada Tilly** (Chubut) | Colegio Prof. de Farmacéuticos del Chubut | **Ciclo fijo** de 8 y de 6 días (continuo entre noviembre y diciembre) | Alto, pero ver aviso de «derechos reservados» |
| 3 | **Trelew, Puerto Madryn, Esquel, Comodoro Rivadavia** (Chubut) | Idem | Calendario mensual (XLS/DOC), sin ciclo fijo; sale unos 5 días antes de fin de mes | Medio: hay que renovarlo cada mes. Mismo aviso |
| 4 | **Viedma, Bariloche, General Roca, Cipolletti, Allen, El Bolsón, Villa Regina** y 17 localidades más (Río Negro) | Colegio de Farmacéuticos de Río Negro | Calendario mensual en HTML, por localidad; sin ciclo fijo | Medio-alto: es la fuente oficial de 24 localidades. Hay que bajarlo cada mes |
| 5 | **Ushuaia** (Tierra del Fuego) | Colegio de Farmacéuticos de Tierra del Fuego | PDF mensual (enero 2027 ya salió, con texto; diciembre es imagen) | Medio: sin ciclo fijo |
| 6 | **Santa Rosa** (La Pampa) | Colegio Farmacéutico de La Pampa (lo difunden diarios) | **Ciclo de 12 grupos A-L**, coherente en 4 fechas de 3 meses, pero **la fuente oficial no está en línea** | Sin confirmar; ver sección |
| 7 | **San Salvador de Jujuy** y 15 localidades | Colegio Farmacéutico de Jujuy (turnosjujuy.com.ar) | Solo hoy, HTML, con coordenadas | Alto como «solo hoy» |
| 8 | Neuquén capital | Municipalidad | Solo hoy, HTML, con teléfono | Medio |
| 9 | Cipolletti | Municipalidad | Solo hoy, HTML | Bajo (ya está en Río Negro, ítem 4) |
| 10 | Gualeguaychú | Municipalidad (datos del Círculo Farmacéutico) | Solo hoy y mañana, HTML | Medio |

Lo que no se pudo (Córdoba, Corrientes, Misiones, Chaco, Formosa, Santiago, Catamarca, La Rioja, San Juan, Santa Cruz, Paraná, Concordia, Santa Fe interior, etc.) está al final con el motivo.

## Aviso de licencia que hay que decidir (importante)

Ninguna fuente declara una licencia de datos. Pero tres sitios tienen un pie de página genérico «Todos los derechos reservados», y la regla de `CLAUDE.md` dice que un aviso explícito así cuenta como «derechos reservados»:

- **Colegio del Chubut** (`farmaceuticoschubut.com.ar`): «© 2018. Todos los derechos reservados» (ítems 2 y 3).
- **Colegio Farmacéutico de Jujuy** (`colfarjuy.org.ar`): «Copyright © 2026 Colegio Farmacéutico de Jujuy | Todos los derechos reservados». El sitio que sirve los turnos (`turnosjujuy.com.ar`) no tiene ningún aviso.
- **Municipalidad de Cipolletti** y **Municipalidad de Santa Rosa**: «Todos los derechos reservados» en el pie.

Es un pie de plantilla web y no una licencia de los datos, pero literalmente cae en el caso «derechos reservados declarado». Decisión del dueño: usarlos como CC BY (criterio de la política) o pedir autorización. Los sitios de San Luis, Río Negro, Tierra del Fuego, Neuquén capital y Gualeguaychú no tienen ningún aviso: se tratan como CC BY, con crédito visible.

Además, el Colegio de Jujuy declara en su `robots.txt` `Content-Signal: search=yes, ai-train=no, use=reference`: no prohíbe el uso, pero no es para entrenar IA.

---

## A. Se puede sumar ya con ciclo o calendario sin conexión

### A1. San Luis capital: ciclo de 15 grupos (el mejor caso)

> **Hecho (2026-12-11):** `SAN_LUIS` en `tools/pharmacy-duty/build.mjs`, con `endHour` 24 (la app no muestra de turno de 0 a 8). Solo 15 de 74 ubicadas.

- **Quién:** Colegio de Farmacéuticos de San Luis.
- **Página:** https://www.colfarsl.org.ar/farmacias-de-turno/ (lista de localidades con un archivo por cada una).
- **Archivo de la ciudad:** https://www.colfarsl.org.ar/download/farmacia-de-turno-san-luis/ (página del archivo; el archivo sale con el enlace `?wpdmdl=1361`). Se baja como `SAN LUIS 2026.docx` (16 KB, «última actualización 13 enero 2026»). Se convirtió con LibreOffice a texto.
- **Formato:** DOCX con texto.
  - Tabla «día × mes» con la letra del grupo de cada día.
  - Tabla «REFERENCIAS»: 15 grupos (A a O) de 5 farmacias, con nombre, dirección y teléfono (la mayoría).
  - «Turnos permanentes»: Los Álamos (Pringles 911) y Farmacity suc. 91 (Junín 952).
- **Horario:** de 8:00 a 24:00 (no es de 8 a 8). Dice «sin excepción».
- **Ciclo verificado con los datos reales:** los 365 días de 2026 coinciden con `grupo = (día del año - 1) mod 15` (A = 0), sin una sola excepción. Hoy (11/12) es el grupo O, y mañana (12/12) vuelve el A. El 31/12/2026 es el grupo E; si la cuenta sigue en 2027, el 1/1 sería el F, pero eso hay que confirmarlo cuando salga el archivo 2027.
- **Qué trae:** nombre, dirección y teléfono. Sin coordenadas (hay que geocodificar; muchas direcciones son «Bº 142 Viv M 329 C 26», difíciles para Georef).
- **Período:** anual; el archivo se renueva una vez al año (el de 2026 se subió en enero 2026).
- **Offline:** sí, igual que Rosario.
- **Licencia:** sin aviso. **robots.txt:** `Disallow:` vacío (permite todo), pero con `Crawl-delay: 60` y `Request-rate: 6/60m`; con un pedido al año se cumple de sobra. La descarga manda `X-Robots-Tag: noindex, nofollow` (no es una prohibición de uso).
- **Confianza:** oficial, 2026-12-11.
- **Villa Mercedes:** el mismo Colegio publica un PDF de «Turnos VM» en Google Drive (enlace en la misma página, https://drive.google.com/file/d/1U5Qs7V6CqTCwQpOLtjNi4z-cLcK6_FQB/view). Es de **mayo a diciembre de 2021** (PDF de imagen, 27 grupos A-Z y AA, ciclo de 27 días) y la lista de farmacias por grupo está en la página 2. Está desactualizado: no sirve sin confirmar que el ciclo y los grupos no cambiaron. Descartado por ahora.
- Las otras 18 localidades (Juana Koslay, Merlo, La Punta, Justo Daract, Quines, Tilisarao, etc.) tienen un archivo cada una en la misma página; no se bajaron (cada una es una pasada más y algunas son de 1 o 2 farmacias).

### A2. Chubut: Rawson/Playa Unión (ciclo de 8 días) y Rada Tilly (ciclo de 6 días)

> **Hecho (2026-12-11):** sin conexión en `tools/pharmacy-duty` (`CHUBUT`, ids `rawson` y `rada-tilly`); ciclo comprobado otra vez con noviembre y diciembre.

- **Quién:** Colegio Profesional de Farmacéuticos de la Provincia del Chubut (zonales: del Este, etc.).
- **Página:** https://farmaceuticoschubut.com.ar/farmacias-de-turno/ (tabla con un archivo por ciudad y por mes, con paginación a meses anteriores; los de este mes se subieron el 26-30 de noviembre).
- **Archivos de diciembre 2026** (todos bajados y convertidos):
  - Rawson y Playa Unión: https://farmaceuticoschubut.com.ar/wp-content/uploads/2026/11/2026-12.xls (noviembre: .../2026/11/2026-11-1.xls)
  - Comodoro Rivadavia y Rada Tilly (dos hojas): https://farmaceuticoschubut.com.ar/wp-content/uploads/2026/11/TURNOS-DICIEMBRE-2026.xls (noviembre: .../2026/10/TURNOS-NOVIEMBRE-2026.xls)
- **Formato:** XLS con texto (una fila por día; columnas día de la semana, fecha, farmacia con la dirección en el mismo texto).
- **Ciclo verificado:**
  - Rawson/Playa Unión: **8 días**. Social 20, San Martín, Fada, Patagónicas Playa Unión, Social 32, Patagónicas Rawson (dos días seguidos) y De la Bahía; se cumple todo noviembre y diciembre, y pasa bien del 30/11 al 1/12.
  - Rada Tilly: **6 días** (Cristal Rada, Farmatilly, De la Villa, Neofarma, Social XII, Franca); se cumple todo noviembre y diciembre, y es continuo al pasar de mes.
- **Qué trae:** nombre y dirección (Comodoro y Rada Tilly también teléfono en la mayoría). Sin coordenadas.
- **Horario:** Comodoro y Rada Tilly de 9 a 9; la planilla de Rawson no declara el horario.
- **Licencia:** «Todos los derechos reservados» en el pie (ver aviso de arriba). **robots.txt:** solo cierra `/wp-admin`, `/wp-includes`, plugins y caché; `uploads` abierto.
- **Confianza:** oficial, 2026-12-11.

### A3. Chubut: Trelew, Puerto Madryn, Esquel, Comodoro (calendario mensual)

Mismos archivos y mismo aviso que A2. Sin ciclo fijo (Madryn y Trelew arman el mes a mano; Comodoro son tres zonas con una farmacia por día en cada una, sin repetición de ciclo corto).

| Ciudad | Archivo de diciembre 2026 | Formato | Contenido |
|---|---|---|---|
| Trelew | https://farmaceuticoschubut.com.ar/wp-content/uploads/2026/12/DICIEMBRE-2026.doc | DOC (texto) | Día y farmacia con dirección; 31 días; aparte las «con atención 24 hs» (Gutiérrez, Patagónicas). Del Colegio «del Este del Chubut» |
| Puerto Madryn | https://farmaceuticoschubut.com.ar/wp-content/uploads/2026/11/2026-12-1.xls | XLS | Día, fecha, farmacia y dirección |
| Esquel | https://farmaceuticoschubut.com.ar/wp-content/uploads/2026/11/DICIEMBRE-bis-26.xlsx | XLSX | Grilla de calendario con farmacia, dirección y teléfono en cada celda (hay que reordenar) |
| Comodoro Rivadavia | https://farmaceuticoschubut.com.ar/wp-content/uploads/2026/11/TURNOS-DICIEMBRE-2026.xls | XLS | Tres zonas (centro, sur, norte) por día, con teléfono en casi todas |

También hay Gaiman, Sarmiento y Trevelin (una publicación cada una, no se miraron).

Cada mes hay que bajar archivos nuevos y los nombres cambian (`2026-12.xls`, `DICIEMBRE-bis-26.xlsx`, etc.): hay que leer la tabla de la página y tomar los enlaces. El mes siguiente sale a fines del mes anterior (diciembre se subió el 26-30 de noviembre). Con eso la app puede calcular el mes sin conexión y avisar «calendario vencido» al terminar.

### A4. Río Negro: 24 localidades, calendario mensual del Colegio

- **Quién:** Colegio de Farmacéuticos de Río Negro (el sitio principal `colfarrn.org.ar` es la web vieja de 2014; el turnero es una aplicación aparte).
- **URL:** https://colfarrn.org.ar/turnos/ (índice). Cada localidad: `https://colfarrn.org.ar/turnos/index.php?loc=N`.
  - Códigos: Allen 1, Campo Grande 50, Catriel 8, Chichinales 10, Chimpay 11, Choele Choel 12, Cinco Saltos 14, **Cipolletti 15**, Dina Huapi 17, **El Bolsón 18**, Fernández Oro 20, General Conesa 23, **General Roca 25**, Ing. Huergo 27, Ing. Jacobacci 28, Lamarque 30, Las Grutas 31, Luis Beltrán 33, Río Colorado 40, **S. C. de Bariloche 5**, San Antonio Oeste 41, Valcheta 44, **Viedma 45**, **Villa Regina 48**.
  - Otro mes: `index.php?loc=N&m=AAAA-MM`; otro día: `&dia=AAAA-MM-DD`.
- **Formato:** HTML servido por PHP (sin JavaScript). Calendario del mes con el nombre de la farmacia de cada día; arriba, el día elegido con **dirección** y **teléfono**; abajo, «cartel para la vidriera» en PDF por día. Los enlaces «cómo llegar» traen la dirección de **todas** las farmacias de la localidad (y, en algunas, las coordenadas, por ejemplo -40.8162804635699,-63.01091384912055).
- **Horario:** Viedma y Roca 8:30 a 8:30; Bariloche 9 a 9.
- **Período:** mensual. El mes en curso está completo en las tres localidades leídas (Viedma, Bariloche, Roca). **Enero 2027 todavía casi vacío** (Viedma solo trae el día 1): los cargan «los encargados de cada localidad», un mes a la vez. Se puede consultar el mes siguiente hacia fin de mes.
- **Ciclo:** no hay uno fijo. Viedma repite farmacias a distancias distintas (Krenz el 2, 10 y 31); Roca y Bariloche (2 y 3 farmacias por día) tampoco forman un ciclo corto. Sirve como calendario del mes, no como fórmula.
- **Offline:** sí por mes (un pedido por localidad y mes, unas 24 como mucho). Alcanza con las ciudades principales (Viedma, Bariloche, Roca, Cipolletti, Allen, El Bolsón, Villa Regina, Las Grutas, San Antonio Oeste).
- **Licencia:** sin aviso. **robots.txt:** solo lista mapas del sitio; sin `Disallow`.
- **Confianza:** oficial (la fuente es el Colegio), 2026-12-11. El agregador TurnoHoy cita esta misma fuente («Colegio de Farmacéuticos de Río Negro, cronograma oficial»).
- Observación: este turnero tiene un «Ingreso encargados» (login) que no se toca; se lee solo la parte pública.

### A5. Ushuaia: PDF mensual del Colegio de Tierra del Fuego

- **Quién:** Colegio de Farmacéuticos de Tierra del Fuego (blog en WordPress.com).
- **Página:** https://colfartdf.wordpress.com/turneros/ (la lista de PDF y, al lado, un calendario de Google incrustado).
- **PDF:** https://colfartdf.wordpress.com/wp-content/uploads/2026/11/enero-2027_.pdf (enero 2027, **con texto**: calendario con una farmacia por día, y abajo la lista de 22 farmacias con dirección y teléfono). Diciembre: https://colfartdf.wordpress.com/wp-content/uploads/2026/11/turnero-diciembre-.pdf (**solo imagen**, 1684×2784, hace falta OCR). Noviembre: .../2026/10/turnero-noviembre.pdf. Hay además PDF de «suplencias» (farmacias suplentes por si la de turno está cerrada).
- **Horario:** de 9:00 a 9:00 del día siguiente.
- **Ciclo:** no fijo (en enero 2027 ACIGAMI toca el 3 y el 21, Bahía el 4 y el 24).
- **Qué trae:** nombre, dirección y teléfono (en la lista). Sin coordenadas.
- **Aviso útil:** la Municipalidad de Ushuaia muestra el turno de hoy con un mapa (https://www.ushuaia.gob.ar/farmacias-de-turno), pero lo lee de un Google Calendar con una clave de API incrustada en la página. **No se usa esa clave** (regla del proyecto: nada de APIs con clave). El PDF del Colegio es la fuente.
- **Río Grande y Tolhuin:** el calendario de Río Grande del Colegio dice «Sin eventos próximos» y el PDF viejo (2023) da error 404 (devuelve HTML). No hay dato de Río Grande.
- **Licencia:** sin aviso. **Confianza:** oficial, 2026-12-11.

### A6. Santa Rosa (La Pampa): ciclo de 12 grupos, **sin fuente oficial en línea**

- **Sistema:** 12 grupos alfabéticos (A a L); cada día de guardia le toca a un grupo completo, de 8:30 a 8:30. Lo difunden La Pampa Noticias (https://www.lapampanoticias.com.ar/farmacias-de-turno-en-santa-rosa-2026/, que dice «según la información del Colegio de Farmacéuticos de La Pampa»), InfoPico (https://www.infopico.com/farmacias-de-turno-en-santa-rosa/) y La Pampa Día a Día. Los tres son medios privados.
- **Ciclo contrastado con 4 fechas de dos sitios independientes:** el 9/9 es el grupo A, el 19/10 el E, el 29/11 el J (guiasantarosa.com) y el 9/12 el H (InfoPico). Todas cumplen `grupo = (días desde 2026-10-19 + 4) mod 12`. Hoy (11/12) es el J y mañana el K.
- **Lista de farmacias por grupo (con dirección y teléfono):** solo en las páginas privadas (La Pampa Noticias la trae completa para octubre). **No se usan como fuente**, solo para ubicar.
- **Fuente oficial no encontrada:** el Colegio Farmacéutico de La Pampa no tiene sitio que se encuentre (se probaron unas 600 combinaciones de dominio y el buscador). El Consejo se creó por Ley 2350 (Santa Rosa); su sitio no apareció. La Municipalidad de Santa Rosa tiene una página (https://www.santarosa.gob.ar/farmacias-de-turno) que carga `https://www.santarosa.gob.ar/data/farmacias.json`, pero ese JSON dice como fuente a **Diario La Arena** y el 10/12 mezcla farmacias de dos grupos (Alsina, Davit, Farmatop y Norte del grupo I más Vázquez del grupo K, y a Davit le sale la dirección cortada): no sirve. Esa página es la que la Municipalidad usa con `robots.txt` abierto, pero tiene «Todos los derechos reservados».
- **Qué se podría hacer sin esperar:** usar el ciclo como «sin confirmar», pero la lista de farmacias por grupo habría que tomarla de una fuente que no es oficial. Mejor esperar al calendario del Colegio (hay que pedirlo al Colegio, y esta tarea no manda pedidos) o dejarlo.
- **General Pico:** el agregador Busco Farmacia lo muestra con 4 de turno; no se encontró fuente oficial ni ciclo. Sin dato.

---

## B. Solo «hoy», con conexión

### B1. Jujuy (San Salvador de Jujuy, Palpalá, Perico, San Pedro, La Quiaca, Humahuaca, Tilcara, Yuto y otras): turneros QR del Colegio

> **Hecho (2026-12-11):** «solo hoy» en el servidor (`jujuy-*` en `server/src/pharmacy/history.ts` y `today.ts`), las 16 localidades.

- **Quién:** Colegio Farmacéutico de Jujuy. Anuncio: https://www.colfarjuy.org.ar/farmacias-de-turno-con-qr (6 de julio de 2026) que remite a https://turnosjujuy.com.ar/.
- **URL:** https://turnosjujuy.com.ar/ (devuelve la lista de Abra Pampa por defecto). Para otra localidad: formulario `POST` con el campo `localidad` (por ejemplo `localidad=SAN SALVADOR DE JUJUY`); funcionó con un solo pedido por localidad.
- **Localidades (16):** Abra Pampa, Calilegua, El Carmen, Fraile Pintado, Humahuaca, La Esperanza, La Mendieta, La Quiaca, Libertador Gral. San Martín, Monterrico, Palpalá, Perico, San Pedro de Jujuy, San Salvador de Jujuy, Tilcara, Yuto.
- **Formato:** HTML del servidor (sin JavaScript necesario). Trae localidad, nombre, dirección, teléfono, estado («de 8:00 a 8:00» o «Permanente») y un enlace «cómo llegar» con **latitud y longitud** (`maps?q=-22.725478,-65.69801`).
- **San Salvador de Jujuy hoy:** Del Sol (Av. Perón 880), Nueva Farmacia Gorriti (Vespucio 2314) y dos permanentes (Farmacity Yrigoyen 1116 y Belgrano, Belgrano 1002).
- **Período:** solo hoy, con selector por localidad. No se vio un calendario de días futuros.
- **Licencia/robots:** `turnosjujuy.com.ar` no tiene `robots.txt` (devuelve su página de 404) ni aviso de licencia; el sitio del Colegio dice «Todos los derechos reservados» y `Content-Signal: search=yes, ai-train=no, use=reference`. Ver aviso arriba.
- **Confianza:** oficial, 2026-12-11. Es la mejor fuente «solo hoy» de la lista: trae coordenadas.

### B2. Neuquén capital: municipal, solo hoy

- **Quién:** Municipalidad de Neuquén.
- **URL:** https://www.neuquencapital.gov.ar/farmacias-de-la-ciudad/ (WordPress, HTML estático).
- **Contenido:** «Farmacias de turno para el día 10/12/2026»: Monserratte (Av. Pérez Novella 4792, 299 155475569) y Neuquén (Sarmiento 160, 0299-4422027). Nombre, dirección, teléfono; sin coordenadas. La fecha sigue siendo la del día de turno a la madrugada.
- **Quién provee los datos:** no lo dice (debe ser el Colegio Farmacéutico de la Provincia del Neuquén, que no tiene sitio que se encuentre).
- **Licencia:** sin aviso. **robots.txt:** no se miró. **Confianza:** oficial (municipal), 2026-12-11.

### B3. Cipolletti (Río Negro): municipal, solo hoy

- **URL:** https://www.cipolletti.gob.ar/farmacias.php. HTML del servidor con la fecha y 2 farmacias (hoy: Avenida, Alem 802, y Pasteur, 25 de Mayo 475), con enlace a Google Maps y horario 8:30 a 8:30.
- Trae un enlace «PDF con los datos de todo el mes» pero el archivo es de **agosto 2026** (`archivos/FARMACIASDETURNOAGOSTO2026.pdf`); los de noviembre y diciembre con ese nombre dan 302. No sirve como calendario.
- **Mejor opción:** el mes completo ya está en el turnero del Colegio de Río Negro (A4, `loc=15`).
- **Licencia:** «Todos los derechos reservados». **robots.txt:** responde con una redirección de Cloudflare (302); la página se leyó sin desafío. **Confianza:** oficial, 2026-12-11.

### B4. Gualeguaychú (Entre Ríos): municipal, hoy y mañana

- **URL:** https://gualeguaychu.gov.ar/farmaciasdeturno (HTML estático).
- **Contenido:** «Hoy (hasta las 8am)» y «Mañana (desde las 8am)», cada una con 2 farmacias (hoy: Sabín, Urquiza 1205, tel. 425759; Catedral, Urquiza 511, tel. 423030). Nombre, dirección y teléfono (código de área 03446). Sin coordenadas.
- **Fuente declarada:** «actualizadas diariamente con la información enviada por el Círculo Farmacéutico Gualeguaychú Ciudad». Turno de 8 a 8.
- **Licencia:** sin aviso. **Confianza:** oficial (municipal), 2026-12-11.
- **Entre Ríos en general:** el Colegio provincial (cofaer.org.ar) no publica turnos; solo hay fuentes por ciudad. Paraná y Concordia aparecen solo en agregadores.

### B5. Fuentes que existen, pero no se usan

- **Ushuaia (Google Calendar con clave):** ver A5.
- **Santa Rosa (JSON municipal):** ver A6; copia de un diario y con errores.

---

## C. Descartado o sin resultado

| Ciudad / provincia | Qué se encontró | Motivo |
|---|---|---|
| **Córdoba capital** (y Río Cuarto, Villa María) | Sitio del Colegio de la provincia: https://www.colfacor.org.ar/ (el listado oficial de la COFA lo confirma). No tiene ninguna página de turnos (se leyeron todos sus menús). El agregador TurnoHoy dice «fuente: Colegio, cronograma oficial» con 849 farmacias y actualización diaria, pero el origen no es público | No hay fuente oficial pública. Los sitios municipales de Córdoba, Río Cuarto y Villa María no tienen farmacias de turno |
| **Corrientes** | Sitio del Colegio (cofarco.com.ar): sin turnos | No publica. La Municipalidad solo tiene turnos de trámites |
| **Entre Ríos** (Paraná, Concordia) | Colegio (cofaer.org.ar): sin turnos. Concordia, solo en una guía privada que cita al Círculo Farmacéutico de Concordia | Sin fuente oficial en línea |
| **Misiones** (Posadas, Oberá) | El Colegio de Farmacéuticos de Misiones arma los turnos (cronograma obligatorio por ley), pero **no se encontró su sitio** (no está en la lista de la COFA). Busco Farmacia lo muestra para Oberá («listado oficial», 1 farmacia hoy) sin nombrar al organismo | Fuente oficial no encontrada. Ni Posadas ni Oberá municipal publican |
| **Chaco** (Resistencia) | https://cfchaco.org/: sitio institucional sin turnos | No publica |
| **Formosa** | Federación Farmacéutica de Formosa (fedfarfsa.org.ar): solo obras sociales; la sección «Farmacias» pide usuario y contraseña (ownCloud) | Con login; no se toca |
| **Santiago del Estero, Catamarca** | No están en la lista de la COFA; ningún sitio de colegio encontrado | Sin fuente oficial |
| **La Rioja** | `colfarlar.com.ar` (listado COFA) no resuelve | Sitio caído |
| **San Juan** | `colfasanjuan.com.ar` resuelve, pero el servidor corta el TLS (alerta «internal error») | Sitio roto desde acá; se probó una vez. No se saltea |
| **Santa Cruz** (Río Gallegos) | `colfarsantacruz.com.ar` (listado COFA) no resuelve; la Municipalidad no tiene página de farmacias | Sin fuente oficial |
| **Neuquén provincia** (Cutral Co, Plottier, etc.) | Sin sitio del Colegio | Solo la capital (B2) |
| **Santa Fe** (Rafaela, Venado Tuerto, Reconquista, Casilda, Firmat, etc.) | El Colegio de la 2.ª Circunscripción (cfsf2.org.ar) y el de la 1.ª (colfarsfe.org.ar) no publican turnos de estas localidades; Busco Farmacia las muestra «con listado oficial» sin decir cuál. Rafaela y Reconquista no tienen página en las municipalidades que respondieron | Sin fuente oficial encontrada |
| **Río Grande** (Tierra del Fuego) | Calendario del Colegio vacío; PDF de 2023 inexistente | Sin dato |
| **Villa Mercedes** | PDF de 2021 en Google Drive (imagen) | Vencido (ver A1) |
| **Salta** | No se buscó (el calendario de grupos no apareció) | Fuera del encargo |

## Otras observaciones

- **Agregadores privados leídos solo para ubicar al organismo:** TurnoHoy (turnohoy.com), Busco Farmacia (buscofarmacia.com.ar), turnero-online.com.ar, InfoPico, La Pampa Noticias, guiasantarosa.com. Ninguno se usó como dato.
- **Búsquedas en línea no concluyentes:** el buscador devolvía sobre todo avisos de otras provincias; lo útil salió de la lista de entidades de la COFA y de los enlaces de cada sitio.
- **Contradicciones:** ninguna entre fuentes oficiales. La única discrepancia es la de Santa Rosa: el JSON municipal (10/12: Alsina, Davit, Farmatop, Norte y Vázquez) no coincide con la lista del día de InfoPico (grupo I: Alsina, Davit, Farmacity 415, Farmatop, Norte); la del municipio incluye una farmacia del grupo K y omite a Farmacity.
- **Pedidos hechos:** 2 a 4 por sitio. Ningún sitio mostró Cloudflare con desafío ni captcha. Cipolletti y Santa Rosa están detrás de Cloudflare (se leyeron sin desafío).
- **Lo que haría el dueño si quiere sumar:** primero A1 (San Luis), que es igual a Rosario; después A4 (Río Negro, 24 localidades de un solo origen) y A2/A3 (Chubut, previa decisión sobre el pie «derechos reservados»); después B1 (Jujuy, con coordenadas).
