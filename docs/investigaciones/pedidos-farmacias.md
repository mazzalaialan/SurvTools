# Pedidos por farmacias de turno (borradores, NO enviados)

Redactados el 2026-12-06 para la etapa 0 del pendiente 22 (`farmacias-de-turno.md` §5); los 5 y 6 (CABA), el mismo día, después. **Ninguno se envió.** Cada pedido sale desde `contacto.vikarg@gmail.com` (el único correo permitido), y quien dirige el proyecto aprueba cada envío. No se inventaron destinatarios: el canal exacto (formulario de contacto, correo institucional u OIRS) se verifica en el sitio de cada organismo antes de enviar. No se firma con el nombre de nadie.

**Borradores en Gmail:** `tools/mail/drafts.mjs` los guarda en la carpeta Borradores de contacto.vikarg@gmail.com por IMAP, con la contraseña de aplicación del `.env` del servidor, sin enviarlos. Lo corre el dueño, porque la sesión de Claude no tiene permiso de usar la clave. Los de CABA (5 y 6) están listos en `pedidos-farmacias-caba.json`:
`node tools/mail/drafts.mjs ~/vikarg/deploy/.env docs/investigaciones/pedidos-farmacias-caba.json`

Reglas: nada que se pueda obtener esquivando una protección. Se piden permisos, acceso y confirmaciones.

## Texto común

> Hola. Somos el proyecto «Herramientas de Supervivencia por VikArg», una app gratuita, sin publicidad y de código abierto (GPL-3.0). Funciona sin conexión y ayuda a prepararse para emergencias: mapas, radio, alertas, primeros auxilios y servicios cercanos. Usamos datos públicos siempre con crédito visible a la fuente, sin alterar sus valores y aclarando en pantalla que la información es «informativa, no oficial» y que conviene llamar antes de ir.

Cierre: «Agradecemos desde ya la atención. Responder a: contacto.vikarg@gmail.com. Atentamente, el equipo del proyecto Herramientas de Supervivencia por VikArg.»

---

## 1. MINSAL (Chile): acceso al servicio de farmacias de turno

**Canal:** OIRS del MINSAL o el contacto de datos.gob.cl (conjunto «Farmacias en Chile»). Verificar al enviar.
**Asunto:** Acceso automatizado al servicio de farmacias de turno (datos.gob.cl)

> Estimados/as del Ministerio de Salud:
>
> [texto común]
>
> El conjunto «Farmacias en Chile» de datos.gob.cl, con licencia CC BY, enlaza los servicios `https://midas.minsal.cl/farmacia_v2/WS/getLocalesTurnos.php` y `getLocales.php`. Desde nuestro servidor, una consulta automatizada por día recibe un bloqueo de protección anti-bot (HTTP 403). No queremos saltear esa protección. Les pedimos:
>
> 1. Una forma autorizada de consultarlos una vez por día desde nuestro servidor: dirección IP habilitada, clave o un archivo descargable del día.
> 2. Confirmar qué campos trae la respuesta (en especial, si incluye coordenadas y horario del turno) y si los turnos se publican con anticipación (semana o mes) para poder usarlos sin conexión.
> 3. Confirmar la forma de crédito que prefieren («Fuente: MINSAL, datos.gob.cl»).
>
> [cierre]

## 2. Colegio de Farmacéuticos de Santa Fe, 2.ª Circunscripción (Rosario)

**Canal:** contacto de https://www.cfsf2.org.ar/ (Departamento de Inspección de Farmacia). Verificar al enviar.
**Asunto:** Uso del turnero de farmacias en una app gratuita sin conexión

> Estimados/as del Colegio:
>
> [texto común]
>
> Queremos mostrar las farmacias de turno de Rosario a partir del «Turnero 2026» que publican en su sitio, calculando sin conexión el turno de cada día, con crédito visible al Colegio, enlace al turnero y la aclaración de que ante cualquier cambio vale lo que publica el Colegio. Les pedimos:
>
> 1. Su conformidad con ese uso, o las condiciones que prefieran.
> 2. Confirmar que el turno va de 8 a 8 y que el ciclo de 26 turnos sigue sin cortar de un año al siguiente (el 31/12/2026 es el turno 2: ¿el 1/1/2027 es el 3?).
> 3. Saber en qué fecha suele publicarse el turnero del año siguiente y si hay una dirección fija para bajarlo, o si pueden avisarnos los cambios de mitad de año.
>
> [cierre]

## 3. Colegio de Farmacéuticos de Salta (COFASAL)

**Canal:** contacto de https://www.cofasal.org.ar/. Verificar al enviar.
**Asunto:** Calendario de grupos de farmacias de turno 2026

> Estimados/as del Colegio:
>
> [texto común]
>
> En su sitio publican la lista «Farmacias de turno 2026» con 15 grupos, pero no encontramos qué grupo está de turno cada día. Les pedimos:
>
> 1. El calendario de grupos del año, o la regla (por ejemplo, «el grupo 1 empieza el 1 de enero y rotan de a uno por día»).
> 2. Su conformidad para usarlo en la app con crédito visible al Colegio, o las condiciones que prefieran.
>
> [cierre]

## 4. Ministerio de Salud de Mendoza (Departamento de Farmacia)

**Búsqueda (2026-12-06):** el sitio de Salud (`mendoza.gov.ar/salud/`) redirige a `https://informacionoficial.mendoza.gob.ar/saludydeportes`, que responde 403 de CloudFront a las consultas automáticas (no se saltea). Los PDF de `mendoza.gov.ar/wp-content/uploads/sites/7/AAAA/MM/DEPARTAMENTO.pdf` siguen bajando cuando la URL existe. El más nuevo que se encontró es de 2025-09 (Malargüe, Tunuyán, Uspallata, Medrano); ninguno de 2026, ni de Capital, Guaymallén, Las Heras, Maipú o San Rafael. **Opción sin pedido:** que el dueño abra esa página en el navegador y pase las URLs de los PDF vigentes.

**Canal:** Departamento de Farmacia (dato de un buscador, sin confirmar en una página oficial: Rondeau 50, 2.º piso, Mendoza, tel. 0261-4234715). Verificar al enviar.
**Asunto:** Calendario de farmacias de turno por departamento

> Estimados/as del Departamento de Farmacia:
>
> [texto común]
>
> Queremos mostrar las farmacias de turno de Mendoza a partir de los calendarios mensuales por departamento que publica el Ministerio, con crédito visible y la fecha del calendario. Desde que el sitio de Salud se mudó a informacionoficial.mendoza.gob.ar, nuestro servidor no puede leer la página con los PDF. Les pedimos:
>
> 1. Una dirección fija donde se publiquen los PDF de cada mes, o un listado (planilla) con la fecha, el departamento y las farmacias de turno.
> 2. Si es posible, la dirección de cada farmacia, porque los PDF traen solo el nombre.
> 3. Su conformidad con ese uso.
>
> [cierre]

## 5. Colegio de Farmacéuticos y Bioquímicos de la Capital Federal (CABA)

**Contexto:** en CABA los turnos los fija la Nación (Res. 1793/2014: 24 h cada 12 días, de 8 a 8, por zonas policiales) con la «Planilla de Turnos Obligatorios», que no está publicada. Los avisos del Boletín Oficial solo dan de baja domicilios (Disp. 758/2024 y 1088/2024). El Colegio la difunde (art. 13), así que puede tenerla. Ver `farmacias-de-turno.md`, «CABA».

**Canal:** correo institucional de la página de inicio de https://www.cofybcf.org.ar/ (farmaceuticos@cofybcf.org.ar) o su WhatsApp (+54 9 11 4023-9685). Los dos son datos de la página de inicio y hay que verificarlos al enviar. Por WhatsApp, mandar la versión corta.
**Enviado el 2026-12-06** por correo a farmaceuticos@cofybcf.org.ar, desde contacto.vikarg@gmail.com.
**Asunto:** Planilla de turnos obligatorios de farmacias de CABA para una app gratuita sin conexión

> Estimados/as del Colegio:
>
> [texto común]
>
> Queremos mostrar las farmacias de turno de la Ciudad de Buenos Aires sin conexión, como ya hacemos con los turneros de Rosario y Hurlingham. Según la Resolución 1793/2014 del Ministerio de Salud de la Nación, cada farmacia hace un turno de 24 horas cada 12 días según la «Planilla de Turnos Obligatorios». No encontramos esa planilla publicada. Les pedimos:
>
> 1. La planilla vigente, en el formato que tengan (planilla de cálculo, PDF o listado), con la farmacia, el domicilio, la zona y el número de turno (1 a 12).
> 2. Qué turno corresponde a una fecha de referencia (por ejemplo, «el 1 de enero de 2027 está de turno el grupo N»), o el calendario del año.
> 3. Su conformidad para usarla en la app con crédito visible al Colegio, o las condiciones que prefieran, y cómo enterarnos de las altas y bajas.
>
> [cierre]

**Versión corta (WhatsApp):**

> Hola, les escribimos del proyecto «Herramientas de Supervivencia por VikArg», una app gratuita, sin publicidad y de código abierto que funciona sin conexión. Queremos mostrar las farmacias de turno de CABA con crédito al Colegio. ¿Nos podrían pasar la «Planilla de Turnos Obligatorios» vigente (farmacia, domicilio, zona y turno 1 a 12) y qué turno toca en una fecha de referencia? Si les queda más cómodo por correo: contacto.vikarg@gmail.com. ¡Gracias!

## 6. Ministerio de Salud de la Nación: acceso a la información pública (Ley 27.275)

**Destinatario:** Dirección Nacional de Habilitación, Fiscalización y Sanidad de Fronteras (autoridad de aplicación de la Res. 1793/2014, art. 10).
**Canal (verificado el 2026-12-06 en https://www.argentina.gob.ar/salud/transparencia/acceso-informacion-publica):** correo al Responsable de Acceso a la Información Pública del Ministerio, accesoalainformacion@msal.gov.ar (tel. 011-4379-9000 int. 4194). Otras vías: el trámite «Acceso a la Información Pública» en Trámites a Distancia (TAD) o la mesa de entradas (Av. 9 de Julio 1925). Antes: trámite «Solicitud de acceso a la información pública» en argentina.gob.ar (con Mi Argentina) o por mesa de entradas del Ministerio. El trámite pide los datos de quien solicita (nombre y documento, o la razón social si lo hace una organización): los completa quien dirige el proyecto al enviarlo, y no van en este repositorio. Plazo legal: 15 días hábiles, prorrogables por otros 15.
**Enviado el 2026-12-06** por correo a accesoalainformacion@msal.gov.ar, con los datos del solicitante y el pedido de traslado a la Dirección Nacional. Plazo: 15 días hábiles, más 15 de prórroga (vence alrededor del 2026-12-29, o a mediados de enero si piden prórroga). Si no contestan: reclamo ante la AAIP (accesoalainformacion@aaip.gob.ar) dentro de los 40 días hábiles.
**Respuesta del 2026-12-10:** para caratular las actuaciones piden imagen de frente y dorso del DNI (u otro documento que acredite la identidad), o iniciar el pedido por TAD (https://www.argentina.gob.ar/solicitar-informacion-publica). El plazo corre desde que se caratula. Los datos y la imagen del documento no van en este repositorio.
**Reenviado por TAD el 2026-12-10:** expediente EX-2026-118636522- -APN-DNPAIP#AAIP (mismo texto, aclarando que reemplaza al pedido por correo). Plazo: 15 días hábiles, vence alrededor del 2027-01-04 (o el 2027-01-06 si el 24 y el 31 de diciembre no son hábiles); con prórroga, a fines de enero de 2027. Si no contestan: reclamo ante la AAIP citando el expediente.
**Asunto:** Planilla de Turnos Obligatorios de farmacias de la Ciudad Autónoma de Buenos Aires

> En el marco de la Ley 27.275 de Derecho de Acceso a la Información Pública, solicito a la Dirección Nacional de Habilitación, Fiscalización y Sanidad de Fronteras:
>
> 1. La «Planilla de Turnos Obligatorios» vigente de las farmacias de la Ciudad Autónoma de Buenos Aires prevista por la Resolución 1793/2014 del Ministerio de Salud, con el nombre de cada farmacia, el domicilio, la zona y el número de turno asignado.
> 2. La regla o el calendario que indica qué turno corresponde a cada fecha (por ejemplo, el turno que rige en una fecha de referencia), y el horario de inicio y de fin del turno.
> 3. Las disposiciones o los actos que modificaron la planilla desde el 1 de enero de 2024, o el listado de altas y bajas de ese período.
>
> Solicito recibir la información en formato digital abierto (planilla de cálculo o CSV), en los términos del art. 5 de la Ley 27.275, a contacto.vikarg@gmail.com.
>
> Uso previsto: mostrar las farmacias de turno en una aplicación gratuita, sin publicidad y de código abierto que funciona sin conexión («Herramientas de Supervivencia por VikArg»), con crédito visible al Ministerio y la aclaración de que la información es informativa. Este uso se informa como contexto, ya que la ley no exige justificar el pedido.

## 7. Filial Morón, Hurlingham e Ituzaingó del Colegio de Farmacéuticos de la Provincia de Buenos Aires

**Contexto (2026-12-10):** la app ya muestra sin conexión los turnos de Hurlingham, Castelar, Haedo-El Palomar, Morón, Ituzaingó y Villa Tesei. Los grupos salen del calendario que publica Ituzaingó Digital (medio local) y del municipio de Hurlingham, contrastados con la lista del día del Colegio. Se pide el calendario oficial y la conformidad, para no depender de un tercero. Ver `farmacias-de-turno.md`, «Zona oeste del GBA».
**Canal:** mesadeentrada@colfamor.com.ar (página de contacto de https://www.colfarmamoron.org.ar/ContactoF.aspx; tel. 7092-2340/41/42/43; sede: Norberto García Silva 1447, Morón). Verificarlo al enviar.
**Enviado el 2026-12-10** por correo desde contacto.vikarg@gmail.com (texto en `pedidos-farmacias-pba.json`).
**Asunto:** Calendario de turnos de farmacias de Morón, Hurlingham e Ituzaingó para una app gratuita sin conexión

> Estimados/as de la Filial:
>
> [texto común]
>
> En la sección de servicios cercanos mostramos las farmacias de turno sin conexión, calculadas en el teléfono a partir del calendario de grupos de cada localidad (como hacemos con el turnero del Colegio de Rosario). Para Castelar, Haedo-El Palomar, Hurlingham, Ituzaingó, Morón y Villa Tesei tomamos los grupos de calendarios publicados por terceros y los contrastamos con la lista diaria de su sitio, con crédito a la Filial y el aviso de llamar antes de ir. Preferimos usar la fuente oficial, por eso les pedimos:
>
> 1. El calendario vigente de cada localidad (grupos con nombre y dirección de cada farmacia, y qué grupo rige en una fecha de referencia), en el formato que tengan, y el de 2027 cuando esté.
> 2. Cómo enterarnos de los cambios (altas, bajas o reordenamiento de grupos).
> 3. Su conformidad para mostrarlo en la app con crédito visible a la Filial, o las condiciones que prefieran.
>
> [cierre]

## 8. Colegio de Farmacéuticos de la Provincia de Buenos Aires

**Contexto (2026-12-10):** el Colegio provincial no publica turnos; cada una de sus 96 filiales (https://colfarma.org.ar/contacto-filiales/) los arma y difunde a su manera, y la mayoría no los publica en internet. Un pedido al Colegio provincial podría cubrir toda la provincia de una vez. Relevamiento por partido: `farmacias-de-turno.md`.
**Canal:** farmaceuticos@colfarma.org.ar (mesa de entradas, página de contacto de https://colfarma.org.ar/contacto/; sede: calle 5 N.º 966, La Plata; tel. 0221-4290900). Verificarlo al enviar.
**Enviado el 2026-12-10** por correo desde contacto.vikarg@gmail.com (texto en `pedidos-farmacias-pba.json`).
**Asunto:** Calendarios de turnos de farmacias de la Provincia para una app gratuita sin conexión

> Estimados/as del Colegio:
>
> [texto común]
>
> En la sección de servicios cercanos mostramos las farmacias de turno sin conexión: el teléfono calcula el turno del día con el calendario de grupos de cada localidad, como ya hacemos en Rosario y en Morón, Hurlingham, Ituzaingó, Castelar, Haedo y Villa Tesei, siempre con crédito al Colegio y el aviso de llamar antes de ir. Sabemos que en la Provincia los turnos los organiza cada filial. Les escribimos para preguntarles:
>
> 1. Si el Colegio reúne los calendarios de turnos de las filiales (farmacia, dirección, grupo o fecha de turno y horario) y si podría compartirlos, en el formato que tengan.
> 2. Si no, a quién de cada filial conviene pedírselos, o si el Colegio podría hacerles llegar este pedido.
> 3. Su conformidad para mostrarlos en la app con crédito visible al Colegio y a cada filial, o las condiciones que prefieran, y cómo enterarnos de los cambios.
>
> [cierre]

## 9. Filial Merlo del Colegio de Farmacéuticos de la Provincia de Buenos Aires

**Contexto (2026-12-10):** el municipio publica los turnos que informa el Colegio de Merlo (https://www.merlo.gob.ar/project/farmaciasdeturno/), pero solo del 1 al 15 del mes, por zona (8 zonas) y sin teléfono. En 6 zonas se ve un ciclo de 9 a 12 días; en Merlo Norte y Pontevedra no alcanza. Con el calendario completo se puede mostrar sin conexión. Ver `farmacias-de-turno.md`, relevamiento del 2026-12-10.
**Canal:** colfarmerlo@gmail.com (listado de filiales de https://colfarma.org.ar/contacto-filiales/; sede: San Martín 441, San Antonio de Padua; tel. 11 3035-9769). Verificarlo al enviar.
**Enviado el 2026-12-10** por el dueño desde contacto.vikarg@gmail.com. Esperando respuesta.
**Asunto:** Calendario de turnos de farmacias de Merlo para una app gratuita sin conexión

> Estimados/as de la Filial:
>
> [texto común]
>
> En la sección de servicios cercanos mostramos las farmacias de turno sin conexión: el teléfono calcula el turno del día con el calendario de grupos de cada localidad, como ya hacemos en Rosario, Bahía Blanca y Morón, Hurlingham e Ituzaingó, siempre con crédito al Colegio y el aviso de llamar antes de ir. Para Merlo encontramos en la página del municipio los turnos de la primera quincena de cada mes, por zona, pero no alcanza para calcular los días siguientes. Les pedimos:
>
> 1. El calendario completo de cada zona (Merlo Norte, Merlo Sur, Ferrari-Pompeya, Libertad, Mariano Acosta, Parque San Martín, Pontevedra y San Antonio de Padua): qué farmacias forman cada grupo, con dirección y teléfono, en qué orden rotan, qué grupo rige en una fecha de referencia y el horario del turno.
> 2. Cómo enterarnos de los cambios (altas, bajas o reordenamiento de grupos).
> 3. Su conformidad para mostrarlo en la app con crédito visible a la Filial, o las condiciones que prefieran.
>
> [cierre]

## 10. Filial Lanús del Colegio de Farmacéuticos de la Provincia de Buenos Aires

**Contexto (2026-12-11):** Lanús no tiene turnos publicados: el sitio de la Filial que figura en el listado del Colegio (colfarmalanus.com.ar) no existe y el portal municipal no tiene farmacias de turno (`farmacias-relevamiento-ba-2026-12-11.md`). En la web solo aparecen redes sociales y un agregador privado sin fuente declarada, que no se usa.
**Canal:** colfarlanus@gmail.com (listado de filiales de https://colfarma.org.ar/contacto-filiales/, consultado el 2026-12-11; sede: Eva Perón 1144, Lanús; tel. 11 7395-0437 y 11 4570-3706). El otro correo del listado, mail@colfarmalanus.com, es de un dominio que no existe: no se usa.
**Sin enviar.** Borrador para Gmail: `node tools/mail/drafts.mjs ~/vikarg/deploy/.env docs/investigaciones/pedidos-farmacias-lanus.json` (lo corre el dueño).
**Asunto:** Calendario de turnos de farmacias de Lanús para una app gratuita sin conexión

> Estimados/as de la Filial:
>
> [texto común]
>
> En la sección de servicios cercanos mostramos las farmacias de turno, también sin conexión: el teléfono calcula el turno del día con el calendario de cada localidad, como ya hacemos en Rosario, La Plata, Bahía Blanca y Morón, Hurlingham e Ituzaingó, siempre con crédito al Colegio y el aviso de llamar antes de ir. Para el partido de Lanús no encontramos los turnos publicados en internet (el sitio de la Filial no carga y el municipio no los publica). Les pedimos:
>
> 1. El calendario de turnos del partido (Lanús Este, Lanús Oeste, Remedios de Escalada, Gerli, Monte Chingolo y Valentín Alsina, o como lo organicen): qué farmacias están de turno cada día o qué farmacias forman cada grupo y en qué orden rotan, con dirección y teléfono, y el horario del turno. Nos sirve en el formato que ya tengan (planilla, PDF o imagen del cartel del mes).
> 2. Si lo publican en algún lugar con fecha (una página web, un PDF mensual), la dirección, así la app lo toma de ahí cada mes y no tienen que mandárnoslo.
> 3. Cómo enterarnos de los cambios, y su conformidad para mostrarlo en la app con crédito visible a la Filial, o las condiciones que prefieran.
>
> [cierre]

## 11. Colegio de Farmacéuticos de la Provincia de Córdoba

**Contexto (2026-12-11):** Córdoba no tiene turnos ni farmacias de 24 horas publicados: el sitio del Colegio (https://www.colfacor.org.ar/) no tiene ninguna página de turnos y los municipios de Córdoba, Río Cuarto y Villa María tampoco (`farmacias-relevamiento-provincias-2026-12-11.md`). Un agregador privado dice usar el «cronograma oficial» del Colegio, pero no publica el origen: no se usa. En OpenStreetMap, de 264 farmacias de Córdoba capital solo una tiene horario 24/7.
**Canal:** presidencia@colfacor.org.ar (casilla institucional de Presidencia, Secretaría y Consejo Ejecutivo, en https://www.colfacor.org.ar/institucional_contactos.php, consultado el 2026-12-11; sede: Corro 146, Córdoba; tel. 0351 424-9511, int. 251). Se usa la casilla institucional, no las personales del listado.
**Sin enviar.** Borrador para Gmail: `node tools/mail/drafts.mjs ~/vikarg/deploy/.env docs/investigaciones/pedidos-farmacias-cordoba.json` (lo corre el dueño).
**Asunto:** Turnos y farmacias de 24 horas de Córdoba para una app gratuita sin conexión

> Estimados/as del Colegio:
>
> [texto común]
>
> En la sección de servicios cercanos mostramos las farmacias de turno y las abiertas las 24 horas, también sin conexión: el teléfono calcula el turno del día con el calendario de cada localidad, como ya hacemos en Rosario, Santa Fe, La Plata, Mar del Plata, Tucumán y otras ciudades, siempre con crédito al Colegio que lo publica. Para la provincia de Córdoba no encontramos los turnos publicados en el sitio del Colegio ni en los de los municipios de Córdoba, Río Cuarto y Villa María. Les pedimos:
>
> 1. El cronograma de turnos de la ciudad de Córdoba (y, si lo tienen, de Río Cuarto, Villa María, Villa Carlos Paz y las demás localidades): qué farmacias están de turno cada día o qué farmacias forman cada grupo y en qué orden rotan, con dirección y teléfono, y el horario del turno. Nos sirve en el formato que ya tengan (planilla, PDF o el listado del mes).
> 2. La lista de farmacias que atienden las 24 horas todos los días, con dirección y teléfono.
> 3. Si lo publican en algún lugar con fecha (una página web, un PDF mensual, un archivo de datos), la dirección, así la app lo toma de ahí cada mes y no tienen que mandárnoslo.
> 4. Cómo enterarnos de los cambios, y su conformidad para mostrarlo en la app con crédito visible al Colegio, o las condiciones que prefieran.
>
> [cierre]

## 12. Colegios de las provincias sin turnos publicados (8 pedidos)

**Contexto (2026-12-11):** relevamiento de las provincias sin fuente pública de turnos (Colegio, Ministerio y municipios): ninguna publica turnos salvo La Pampa (el Colegio sube un PDF por mes de Santa Rosa y General Pico, que se carga en el servidor). Mendoza: el Ministerio de Salud publica PDF por departamento, pero su página da 403 desde acá; se pide también al Colegio. Lo que no se pudo: **Catamarca** (sin sitio del Colegio; el único correo, de un listado de FEFARA de 2016, no está confirmado) y **San Juan** (el sitio del Colegio no abre: error de certificado); quedan sin pedido hasta tener un contacto confirmado. Santa Fe interior: el afiche de la 1.ª Circunscripción trae solo Santa Fe y Santo Tomé; Venado Tuerto es de la 2.ª (pedido §2).
**Canal:** el correo institucional que publica cada Colegio (en Santa Cruz, la casilla Gmail que el propio Colegio publicaba; su dominio ya no existe, así que puede rebotar):

| Organismo | Correo | Dónde se vio |
|---|---|---|
| Colegio de Farmacéuticos de Corrientes | colfarmaceuticosctes@cofarco.com.ar | https://cofarco.com.ar/ar/ (portada) |
| Colegio de Farmacéuticos de Misiones | colfarmi@colfarmi.com | https://colfarmi.com/inicio/contacto |
| Colegio de Farmacéuticos del Chaco | info@cfchaco.org | https://cfchaco.org/ |
| Colegio de Farmacéuticos de Santiago del Estero | info@colfarse.com.ar | https://colfarse.com.ar/contacto-1/ |
| Colegio Farmacéutico de La Rioja | colegiofarmaceutico@yahoo.com | https://colfarlar.org.ar/ |
| Colegio de Farmacéuticos de Entre Ríos | presidencia@cofaer.org.ar | https://www.cofaer.org.ar/mvc/5/contacto.php |
| Colegio Farmacéutico de Mendoza | recepcion@cofam.org.ar | cofam.org.ar (copia del Internet Archive del 2026-08-11; el sitio actual no muestra contacto) |
| Colegio de Farmacéuticos de Santa Cruz | colfarsantacruz@gmail.com | colfarsantacruz.com.ar (copia del Internet Archive de 2025; el dominio ya no existe) |

**Sin enviar.** Borradores para Gmail (los 8 juntos): `node tools/mail/drafts.mjs ~/vikarg/deploy/.env docs/investigaciones/pedidos-farmacias-provincias.json` (lo corre el dueño).
**Asunto:** Turnos de farmacias de <provincia> para una app gratuita sin conexión
**Texto:** el mismo de §11 (Córdoba), con las localidades de cada provincia; en Mendoza se agrega que la página de turnos del Ministerio no carga desde fuera de la provincia.
