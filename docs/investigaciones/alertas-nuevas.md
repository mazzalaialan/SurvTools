# Alertas nuevas para preparacionismo y supervivencia

Investigación del 2026-12-04, pedida por el dueño junto con la del ozono (`ozono.md`). La hizo el agente vikarg-investigador:

- Probó cada URL desde el servidor con `curl`.
- No esquivó ninguna protección.
- Las muestras quedaron fuera del repositorio.

**Solo investigación: no se tocó código. Falta que el dueño elija qué sumar.**

**Decisión del dueño (2026-12-06):** avisos push por waypoint (los que tienen «Avisarme de lluvia, rayos y peligros naturales», más «donde estoy», reservas y huerta, como los de sismos y volcanes) para:

1. **Tsunami (PTWC):** a los lugares cerca de la costa de los países que nombra el boletín.
2. **Tormentas solares (SWPC):** un aviso por dispositivo con G3 o más, o R3 o más (no dependen del lugar), y el índice Kp con las escalas G, S y R en la app (Meteo y Radio).
3. **Humo de incendios (HMS).**
4. **Crecida pronosticada (Open-Meteo Flood):** no comercial, con interruptor.
5. **Calidad del aire (Open-Meteo Air Quality):** no comercial, con interruptor.

Sismos chicos del IGP: **no** (no interesan). Erupciones y terremotos **ya se avisan** (USGS por magnitud; volcanes por OAVV, CENVUL y GDACS): solo revisar que anden y que el texto del aviso sea claro. Orden: una fuente por etapa, en el orden de la lista.

**Etapa 1 hecha (2026-12-06): tsunami del PTWC**, solo aviso push (servidor y texto del aviso en la app; detalle en `docs/SERVIDOR.md` y `docs/FUENTES-DE-DATOS.md`). Sin capa en el mapa todavía.

**Etapa 2a hecha (2026-12-06): tormentas solares del SWPC, aviso push** (G3+ en curso o pronosticada, R3+ en curso; uno por dispositivo). **Etapa 2b hecha (2026-12-06):** tarjeta «Clima espacial» en Meteo y en Radio (Kp observado y máximo pronosticado, G, S y R con su efecto, probabilidades de mañana y consejo con G3 o R3 o más), pedida directo al SWPC (CORS abierto) y guardada para verla sin conexión. Sigue la etapa 3: humo (HMS).

**Humo (HMS), revisado el 2026-12-07: no sirve.** Los polígonos del HMS cubren solo América del Norte (en agosto-octubre de 2026 el más al sur estaba en 10° N). Detalle en `docs/FUENTES-DE-DATOS.md`. Alternativa propuesta: avisar humo con el PM2.5 de CAMS (que incluye las emisiones de los incendios) en la etapa de calidad del aire; falta que el dueño decida.

**Etapa 4 hecha (2026-12-07): calidad del aire y humo (PM2.5 de CAMS por Open-Meteo), aviso push** desde 55,5 µg/m³ de promedio en 24 h. El dueño aceptó avisar el humo con el PM2.5 (2026-12-07). Sigue, opcional, el boletín de tsunami en el mapa.

**Etapa 5 hecha (2026-12-07): boletín de tsunami vigente del PTWC en el mapa**, con la capa de sismos (`GET /api/tsunami`; aviso arriba del mapa, epicentro y llegadas estimadas tocables, también sin conexión). Con esto terminan las etapas del plan.

**Etapa 3 hecha (2026-12-07): crecida pronosticada (GloFAS por Open-Meteo Flood), aviso push** desde la crecida de 5 años, en los lugares sin estación oficial cerca. Detalle en `docs/FUENTES-DE-DATOS.md`. Sigue la calidad del aire.

Las fuentes que ya teníamos no se repiten acá: alertas CAP del SMN, la DMC, INUMET e INMET, SENAMHI Bolivia, SIGMET, USGS, GDACS, volcanes, rayos, radar, focos de calor, ríos, mareas, oleaje, cianobacterias, bacterias fecales, dengue y marea roja de Chubut. El ozono y el UV están en `ozono.md`.

Las licencias sin declarar se tratan como CC BY, con crédito, según la política de datos de `CLAUDE.md`.

## Ranking

Los criterios son la utilidad para sobrevivir, la facilidad de lectura y la licencia.

| # | Fuente | Qué da | Formato y acceso | Licencia y crédito | Notas |
|---|---|---|---|---|---|
| 1 | **PTWC (NOAA), tsunami** | Boletines oficiales del Pacífico (información, vigilancia, aviso y amenaza) con el sismo asociado | Atom `https://www.tsunami.gov/events/xml/PHEBAtom.xml` (es el que cubre Chile y Perú; PAAQ es Alaska y la costa oeste de EE. UU.). Cada entrada enlaza su CAP y el boletín en texto. Sin clave ni anti-bot | Gobierno de EE. UU. (dominio público de hecho). «NOAA/NWS Pacific Tsunami Warning Center» | Leer cada 5 min y avisar solo con Advisory, Watch o Warning cerca de la costa. El SHOA y el SNAM de Chile tienen captcha y el SHN no publica boletines: PTWC es la vía. Completa la marca de «posible tsunami» de USGS. Confianza alta |
| 2 | **NOAA SWPC, clima espacial** | Índice Kp, escalas G, S y R (tormenta geomagnética, radiación y apagón de radio) y avisos en texto. Afecta el GPS y la radio HF | JSON: `services.swpc.noaa.gov/products/noaa-scales.json` (1 KB), `/products/alerts.json` (30 KB), `/products/noaa-planetary-k-index-forecast.json`. Sin clave | Dominio público de EE. UU. (sin texto explícito). «NOAA Space Weather Prediction Center» | Alcance global, no por lugar. Avisar con G3 o más, o con R3 o más. Muy fácil. Confianza alta |
| 3 | **NOAA HMS, humo de incendios** | Polígonos diarios de humo (leve, medio y denso) sobre toda América | KML diario `satepsanone.nesdis.noaa.gov/pub/FIRE/web/HMS/Smoke_Polygons/KML/2026/12/hms_smoke20261204.kml` (36 KB). La ruta GeoJSON dio 404 | Dominio público de EE. UU. «NOAA OSPO Hazard Mapping System» | Capa del mapa y aviso «humo sobre tu zona». Hay que leer KML. Confianza alta |
| 4 | **Open-Meteo Flood (GloFAS)** | Caudal pronosticado a 7 días o más en cualquier punto, con el ensamble | JSON `flood-api.open-meteo.com/v1/flood?...&daily=river_discharge,river_discharge_mean,river_discharge_max`. Sin clave | CC BY 4.0, API gratis solo no comercial (interruptor en la copia paga) | Celda de unos 5 km: hay que poner el punto sobre el río (una prueba cerca del Paraná dio 0,28 m³/s). Completa las estaciones del INA. Confianza media |
| 5 | **GWIS (JRC/Copernicus), peligro de incendio FWI** | FWI y FFMC con pronóstico, globales | WMS `https://maps.wild-fire.eu/gwis` (capas `ecmwf.fwi`, `ecmwf.ffmc`, `nasa_geos5.fwi`, …). Capabilities: `Fees none`, `AccessConstraints None` | No declarada en el servicio: se usa con crédito. El JRC suele usar CC BY 4.0 (confirmar). «GWIS/EFFIS, Copernicus EMS, JRC» | Es el único índice estándar al que se llega sin Cloudflare: el del SMN está bloqueado y el SNMF y la CONAF no tienen servicio. Falta repetir GetFeatureInfo con `STYLES=`. Grilla gruesa. Confianza media-alta |
| 6 | **IGP Perú, sismos** | Todos los sismos del año, con magnitud, profundidad, referencia en español e intensidad | JSON `https://ultimosismo.igp.gob.pe/api/ultimo-sismo/ajaxb/2026` (587 KB y 844 sismos). Sin clave | No declarada: crédito «Instituto Geofísico del Perú» | Para Perú es mejor que USGS (sismos chicos e intensidad sentida). Chile: solo se halló un espejo no oficial (`api.xor.cl`), que **no se usa**. Confianza alta |
| 7 | **Open-Meteo Air Quality (CAMS)** | PM2.5, PM10 y AQI en cualquier punto (también el UV de `ozono.md`) | JSON `air-quality-api.open-meteo.com/v1/air-quality`. Sin clave | CC BY 4.0, gratis no comercial | Es un modelo, no una medición. El SINCA de Chile da 403 y OpenAQ pide clave. Sirve junto con el humo del HMS. Confianza media |
| 8 | **ANMAT, alertas sanitarias** | Retiros y prohibiciones de alimentos, medicamentos y productos médicos | HTML `https://www.argentina.gob.ar/anmat/alertas` (sin RSS: `/feed` da 404). Leerlo una vez por día | CC BY 4.0, declarada en argentina.gob.ar. «ANMAT» | Es una alerta por producto, no por zona: va como lista, sin mapa. Confianza alta (existe) y media (formato) |

Otras de menor valor:

- **OMS, Disease Outbreak News.** JSON OData en `https://www.who.int/api/news/diseaseoutbreaknews`, con `$orderby`, `$top` y `$select`. Licencia de la OMS: CC BY-NC-SA 3.0 IGO (sin confirmar en esta consulta), que es no comercial y share-alike: hace falta una decisión del dueño. Solo vale la pena filtrada por palabras como hantavirus, sarampión o fiebre amarilla.
- **Índice casero de peligro de incendio** con Open-Meteo, a partir del VPD, la ET0, las ráfagas y los días sin lluvia. Hay que presentarlo como estimación propia, no como FWI oficial.

## Bloqueadas o sin datos (solo anotado)

- **Con Cloudflare o captcha (no se esquiva):**
  - SMN: VAAC Buenos Aires (ceniza volcánica), peligro de incendio y la web del SAT de temperaturas extremas;
  - SHOA y SNAM (tsunami en Chile);
  - SINCA y `epi.minsal.cl` (403).
- **Piden clave o no tienen API:**
  - OpenAQ v3 (clave gratuita);
  - CAMS y GloFAS en Copernicus (cuenta: Open-Meteo los empaqueta sin clave);
  - SENAPRED Chile (app de JavaScript sin API);
  - pasos fronterizos de Chile (JavaScript);
  - Vialidad Nacional y ENRE (HTML sin API, no se revisaron a fondo);
  - SENAMHI Perú (avisos armados con JavaScript).
- **No respondieron o dieron 404:**
  - VAAC Washington, SISSA (sequía) y GFMS;
  - SERNAGEOMIN y CEMADEN;
  - el BEN de Argentina y ProMED;
  - LHASA (deslizamientos);
  - la marea roja de SERNAPESCA;
  - el tsunami del SHN;
  - INDECI.
- **Avalanchas:** no hay boletín abierto en Argentina ni en Chile. Solo el parte de Codelco para el camino de Los Libertadores, en PDFs con nombres que cambian. No sirve.
- **Calor y frío extremos:** **ya entran** por la CAP del SMN, que trae «Calor» y «Temperaturas Extremas». Falta verificar que el lector de la CAP los muestre como alerta de calor (y de frío, si el SMN la publica ahí).
- **Riesgo de fuego en Brasil (INPE):** la carpeta `riscofogo_meteorologia/previsto/` está vacía y lo observado es de 2024. No hay pronóstico vigente.

**Pedidos formales a considerar** (solo desde `contacto.vikarg@gmail.com`):

- al SMN, por el VAAC Buenos Aires y el peligro de incendio;
- al SNMF;
- a SENAPRED, por las alertas SAE vigentes;
- al SHOA o el SNAM, por los boletines de tsunami.

## Plan propuesto (una etapa por fuente, en el orden del ranking)

Cada fuente se suma igual:

- un módulo en `server/src/hazards/` (o su carpeta propia) con monitor y respuesta real guardada para las pruebas;
- un endpoint;
- una capa o subcapa en el mapa, apagable;
- el aviso push informativo y no oficial por cercanía a los lugares guardados, donde corresponda;
- el crédito visible y la entrada en `docs/FUENTES-DE-DATOS.md`.

Por dónde empezar: **tsunami (PTWC)** y **clima espacial (SWPC)**, que son JSON y CAP chicos, sin clave y de dominio público. Después el humo del HMS y la crecida pronosticada.
