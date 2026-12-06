# Capa de ozono e índice UV en el mapa del clima

Investigación del 2026-12-04 (punto 16 de `docs/PENDIENTES.md`). La hizo el agente vikarg-investigador contra los servicios reales; las pruebas (imágenes y respuestas) quedaron fuera del repositorio. **Etapa 1, solo investigación: no se tocó código. El dueño eligió CAMS (2026-12-04) y la cuenta ya anda.**

**Estado (2026-12-06): etapa 2 hecha con CAMS, sin publicar.** El servidor baja la corrida (`server/src/ozone/cams.ts`, rutas en `docs/SERVIDOR.md`) y la app tiene la capa «Ozono y UV» en el mapa del clima, apagada por defecto, con UV u ozono, el día, la escala, el dato de tu ubicación y el crédito, todo guardado para ver sin conexión (`app/src/modules/weathermap/ozone.ts` y `OzonePanel.tsx`). El plan por etapas de abajo era para GIBS: con CAMS, las etapas 2 a 4 quedaron juntas. El UV del día en el pronóstico común ya venía de Open-Meteo. **Queda:** confirmar la redacción del crédito en la licencia de Copernicus y, opcional, el aviso push de la etapa 5.

**Objetivo:** una capa opcional en el mapa del clima con el ozono total (unidades Dobson, DU) o el índice UV, pensada sobre todo para Patagonia y Tierra del Fuego en primavera (septiembre a noviembre), cuando el agujero antártico a veces pasa sobre el sur del continente y sube el UV. Además, un dato puntual de UV para la ubicación de la persona.

Confianza de cada dato entre paréntesis: alta, media o baja.

## Recomendación

1. **Dato puntual de UV (lo más útil y lo más barato): Open-Meteo.** Sin clave, cubre todo el Cono Sur y la app ya usa Open-Meteo (con `openmeteo-sync` en el servidor). Lo que sirve para cuidarse del sol es el UV del día en el lugar, más que un mapa de Dobson.
   - `api.open-meteo.com/v1/forecast?...&daily=uv_index_max,uv_index_clear_sky_max`: con nubes y a cielo despejado.
   - `air-quality-api.open-meteo.com/v1/air-quality?...&daily=uv_index_max`: del modelo CAMS.
   - Los dos dan valores bastante distintos: en Ushuaia, el mismo día, 5,2 y 8,65. **Hay que elegir uno y decir cuál es.** Propuesta: el del pronóstico común, que ya considera las nubes, y mostrar el de cielo despejado como «máximo posible».
   - Licencia: CC BY 4.0, y la API gratuita es solo para uso no comercial. Es la misma situación que el resto de Open-Meteo en la app: va en el catálogo de licencias con interruptor para la copia paga. (Alta, por lo ya anotado en `docs/FUENTES-DE-DATOS.md`.)
2. **Capa de mapa del ozono total: NASA GIBS, `OMI_Ozone_DOAS_Total_Column`, por el mismo WMS EPSG:3857 que ya usan el satélite y los focos** (`GIBS_WMS` en `app/src/modules/weathermap/sources.ts`). Casi no hay que montar nada. Problemas:
   - El dato tiene unos 5 días de demora.
   - Tiene huecos diarios entre las pasadas del satélite.
   - Las franjas del «row anomaly» de OMI se pintan con colores extremos y se pueden confundir con un agujero.
   
   Por eso la leyenda tiene que decir la fecha del dato y avisar de las franjas.
3. **Mejor a futuro, si la capa de GIBS no convence: CAMS** (Copernicus), con el pronóstico de ozono total y de UV a 0,4° y 5 días. Es CC BY 4.0, pero exige una cuenta gratuita de VikArg y que el servidor lo convierta en imagen. Alternativa sin registro: **TEMIS (KNMI)**, con ozono y UV de cielo despejado a 0,25°. Su licencia todavía no se leyó.
4. **Estado del agujero (texto o gráfico, opcional): NASA Ozone Watch.** Tiene el área diaria del agujero y el ozono mínimo en tablas `.txt`, públicas, con el pedido de citar «NASA Ozone Watch».

**No usar `OMPS_Ozone_Total_Column` de GIBS**, aunque sería la capa lógica: está cortada desde el 2026-11-02 (desde esa fecha devuelve imágenes vacías).

## Fuentes

| Fuente | Qué da | Formato | Resolución, frecuencia, demora | Licencia y crédito | Registro y límites | Servir sin red |
|---|---|---|---|---|---|---|
| NASA GIBS `OMI_Ozone_DOAS_Total_Column` | Ozono total (DU) | WMS/WMTS PNG, EPSG:3857 | Dato nativo de ~13×24 km. Diario, con unos 5 días de demora. Último dato: 2026-11-29 | Datos abiertos de la NASA con pedido de cita (no se leyó una página de licencia propia de GIBS: se usa con crédito). «Imagen: NASA GIBS. Datos OMI (NASA/KNMI/FMI)» | Sin clave | Sí: ~25 KB por día para la Patagonia en un PNG; unos pocos MB por día en mosaicos de zoom 3 a 6 de la región |
| GIBS `OMI_UV_Index` | Índice UV | ídem | Diario. Último dato: 2026-11-27, con días faltantes (22-nov y del 28-nov en adelante) | ídem | Sin clave | Sí, pero con huecos |
| GIBS `OMI_Ozone_TOMS_Total_Column` | Ozono total | ídem | ~25 días de demora | ídem | Sin clave | No vale la pena |
| GIBS `OMPS_Ozone_Total_Column` | Ozono total | ídem | **Cortada desde el 2026-11-02** | — | — | No |
| GIBS, TROPOMI y CERES UV | — | — | TROPOMI: en GIBS solo hay NO₂ y SO₂. CERES UV: vacía | — | — | No |
| NASA Ozone Watch | Mapa polar diario, área del agujero, ozono mínimo y ASCII de OMPS a 1° | PNG, `.txt`, ASCII | Diario y al día (NOAA-20). El ASCII de S-NPP termina el 2026-10-31 | «Public data whose release is authorized by NASA». Pide «Please credit all material to "NASA Ozone Watch"» | Sin clave | Sí (tablas chicas). El mapa es polar: no sirve como capa del mapa |
| Copernicus CAMS (ADS) `cams-global-atmospheric-composition-forecasts` | Ozono total (kg/m², ÷ 2,1415×10⁻⁵ = DU) y dosis UV eritémica (×40 = índice UV), con y sin nubes | GRIB o NetCDF | 0,4°, horario, 5 días, corridas de 00 y 12 UTC | CC BY 4.0 (catálogo del ADS). Crédito habitual: «Generated using Copernicus Atmosphere Monitoring Service information [año]» (redacción no verificada) | Cuenta gratuita y clave personal (no se registró nadie). Sin WMS público | Sí, con trabajo: hay que bajar el recorte del Cono Sur (cientos de KB a pocos MB por corrida, estimado) y renderizarlo en el servidor |
| TEMIS (KNMI) | Índice UV y ozono total de cielo despejado | NetCDF global `uvief_fc.nc` (~27,6 MB por día) | 0,25°, hoy y 5 días, actualizado ~05 UTC | **No leída** | Sin registro | Sí, recortando la región en el servidor |
| NOAA CPC UV global | Dosis eritémica (×40 = índice UV) | GRIB2 | 0,5°, horario, 120 h | Gobierno de EE.UU. (dominio público, sin declaración leída) | — | No se pudo bajar: la ruta FTP dio 404 (confianza media) |
| SMN Argentina | Según la búsqueda web: pronóstico del índice UV (cielo despejado y con nubes), el UV del día para CABA y Ushuaia, e informes de ozono de Ushuaia y Marambio | ? | ? | ? | **Cloudflare con desafío** (403): no se esquivó | No, sin un pedido formal |
| DMC Chile | Boletín mensual de ozono y UV en PDF; UVB máximo diario por estación (producto RE8004, Punta Arenas) | PDF y web | Mensual y diario | No encontrada | — | Poco útil: no hay pronóstico por ciudad ni API (confianza baja) |
| Open-Meteo | `uv_index_max` y `uv_index_clear_sky_max` (pronóstico), `uv_index` y `uv_index_max` (calidad del aire, CAMS). **No da ozono total** (solo `ozone` en superficie) | JSON | Celdas de algunos km y horario | CC BY 4.0, API gratis no comercial. Crédito: Open-Meteo y sus proveedores | Sin clave, con límite de la API gratuita | Sí: el servidor lo cachea por celda y el teléfono guarda el último dato |

Ejemplo de GIBS probado (devuelve 23 KB con datos):
`https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&FORMAT=image/png&TRANSPARENT=true&CRS=EPSG:3857&BBOX=-8460000,-7558000,-5790000,-4579000&WIDTH=800&HEIGHT=894&STYLES=&LAYERS=OMI_Ozone_DOAS_Total_Column&TIME=2026-11-29`.

- La respuesta vacía pesa 2.852 B. Sirve para detectar la falta de dato con el mismo mecanismo de `latestGibsTime`, pero buscando hacia atrás por días.
- Leyenda: `https://gibs.earthdata.nasa.gov/legends/OMI_Ozone_DOAS_Total_Column_H.png` (o `.svg`).
- Paleta: `https://gibs.earthdata.nasa.gov/colormaps/v1.3/OMI_Ozone_DOAS_Total_Column.xml`, en DU, con pasos de 2,5.

## TEMIS o CAMS: verificación del 2026-12-04 (pedido del dueño)

El dueño prefiere TEMIS o CAMS antes que GIBS. Las dos se pueden usar. La diferencia está en las condiciones.

### TEMIS (KNMI/ESA): se puede usar, avisándoles

- **Permiso:** la FAQ de `https://www.temis.nl/contact.php` responde a «I want to use the UV index values for my app, is that allowed?» con «Yes, on the condition that you inform us how you use the data and that you add some form of credits», con el ejemplo «Copyright © KNMI/ESA; https://www.temis.nl/». También dice «we give no guarantees on data continuity». (Alta)
- **Condición:** hay que **avisarles por mail cómo lo usamos** antes de publicar, desde `contacto.vikarg@gmail.com`. El correo de contacto del servicio de UV figura en esa misma página. Es un correo nuevo a un tercero: lo manda o lo aprueba el dueño.
- **Crédito:** «Copyright © KNMI/ESA; https://www.temis.nl/», visible en la capa y en el dato puntual. El aviso «Copyright © KNMI / TEMIS» de las páginas no prohíbe redistribuir: la FAQ autoriza el uso en apps.
- **Archivo:** `https://d1qb6yzwaaq4he.cloudfront.net/uvradiation/UVI/uvief_fc.nc`.
  - NetCDF4/HDF5 de 27,6 MB, actualizado a diario hacia las 01:42 UTC. Sin clave ni anti-bot. Bajado entero el 2026-12-04.
  - Contiene «Erythemal UV index (cloud-free) at local solar noon» con su error, y «Assimilated global ozone field at local solar noon» (ozono total).
  - Grilla de 0,25° con índices de latitud y longitud. Pronóstico de varios días (el archivo dice «9-day UV index & ozone column forecast data»). DOI 10.21944/temis-uv-oper-v2.
- **Limitación:** el UV es **de cielo despejado y sin nieve**: es el máximo posible, no el real con nubes. Para el UV con nubes del día, sigue haciendo falta Open-Meteo o CAMS.
- **Cómo se usaría:**
  - El servidor baja el archivo una vez por día y recorta el Cono Sur (lat −10 a −56, lon −82 a −34: unas 185 × 190 celdas).
  - Arma una imagen por día para la capa, con ozono en DU y UV, y una grilla chica en JSON para el dato puntual.
  - El teléfono guarda las dos cosas para usarlas sin red.
  - Para leer HDF5 en Node hace falta una biblioteca (por ejemplo `h5wasm`) o un paso con `ncdump` o Python en las herramientas: es una decisión de la etapa 2.

### CAMS (Copernicus/ECMWF): se puede usar, con cuenta

- **Licencia:** CC BY 4.0, declarada en el catálogo del ADS (`license: CC-BY-4.0`, proveedor ECMWF). Se permite el uso comercial: no hace falta interruptor para la copia paga. (Alta)
- **Variables confirmadas en la API:**
  - `total_column_ozone`;
  - `uv_biologically_effective_dose` (con nubes);
  - `uv_biologically_effective_dose_clear_sky`.
  
  La dosis × 40 da el índice UV. La API acepta un recorte por `area`, así que el servidor puede bajar solo el Cono Sur.
- **Acceso:** `POST .../api/retrieve/v1/processes/cams-global-atmospheric-composition-forecasts/execution` responde **401 «authentication required»**. Hace falta:
  - una cuenta gratuita de ECMWF;
  - aceptar la licencia en la página del conjunto;
  - una clave personal (PAT).
  
  Los pedidos van a una cola: tardan de minutos a horas. La cuenta tendría que ser de VikArg (`contacto.vikarg@gmail.com`) y crearla el dueño. No se creó.
- **Ventajas sobre TEMIS:**
  - da el UV **con nubes** además del de cielo despejado;
  - corre dos veces por día y llega hasta 5 días;
  - la licencia es más clara y permite el uso comercial.
- **Desventajas:**
  - requiere cuenta y clave;
  - el pedido es asíncrono;
  - la grilla es más gruesa (0,4°);
  - viene en GRIB o NetCDF (ídem: hay que leerlo en el servidor).
- **Crédito:** «Contiene información modificada del Copernicus Atmosphere Monitoring Service [año]» (redacción habitual de Copernicus; confirmarla en la página de la licencia al crear la cuenta).

### CAMS: prueba real con la cuenta de VikArg (2026-12-04)

- **Cuenta y clave:** el dueño creó la cuenta del ADS y aceptó la licencia CC BY. El token está en `deploy/.env` como `CAMS_ADS_KEY` (no se commitea). **Para publicar, también hay que copiarlo al `.env` de producción.**
- **Pedido:**
  - `POST https://ads.atmosphere.copernicus.eu/api/retrieve/v1/processes/cams-global-atmospheric-composition-forecasts/execution`, con la cabecera `PRIVATE-TOKEN: <clave>`;
  - entradas: `variable` (`total_column_ozone`, `uv_biologically_effective_dose`, `uv_biologically_effective_dose_clear_sky`), `date` (`AAAA-MM-DD/AAAA-MM-DD`), `type` (`forecast`), `time` (`00:00`), `leadtime_hour` (`15`), `data_format` (`netcdf_zip`) y `area` (`[-10,-82,-56,-34]`: norte, oeste, sur, este).
- **Respuesta:**
  - devuelve 201 y un `jobID`;
  - `GET .../api/retrieve/v1/jobs/<id>` pasa de `accepted` a `running` y a `successful`, en **92 s**;
  - `GET .../jobs/<id>/results` da `asset.value.href`, un zip en el almacén de objetos de ECMWF que se baja **sin clave**.
- **Archivo:** zip de **163 KB** con `data_sfc.nc` (NetCDF4/HDF5), con las variables `tco3` (kg m⁻²), `uvbed` y `uvbedcs`, para una hora de la región. Unos 120 × 116 puntos a 0,4°.
- **Tamaño estimado:** con unas pocas horas por día (por ejemplo, el mediodía solar de cada día de pronóstico, cinco días), son menos de 1 MB por corrida.
- **Leer el archivo:** en la etapa 2 hay que decidir entre leer HDF5 en el servidor (por ejemplo con `h5wasm`) o pedir `data_format: grib` y leer GRIB.

### Recomendación

- **CAMS si el dueño puede crear la cuenta:** tiene la licencia más limpia, da el UV real con nubes y el ozono en una sola fuente, y no necesita mail de aviso.
- **TEMIS si se prefiere no registrarse:** anda ya, sin clave, pero hay que mandarles el aviso y solo da el UV de cielo despejado.

Las dos dejan de lado el problema de las franjas de OMI en GIBS.

## Plan por etapas (después de que el dueño elija)

1. **Etapa 2: UV en la ubicación.** Una tarjeta o renglón «Índice UV hoy» (máximo del día, con nubes y a cielo despejado) en el clima del lugar, desde Open-Meteo, con la escala de la OMS (1-2 bajo … 11+ extremo) y un consejo corto de protección. Sin conexión queda el último dato guardado. Crédito de Open-Meteo e interruptor de licencia. Pruebas unitarias del parseo con una respuesta real bajada (regla de `verify-external-apis`).
2. **Etapa 3: capa «Ozono» en el mapa del clima** (`WeatherMapLayers.ozone`, apagada por defecto):
   - Fuente: GIBS `OMI_Ozone_DOAS_Total_Column`, el último día con dato buscando hasta 10 días atrás.
   - Leyenda en DU, con el umbral de 220 DU que define el «agujero».
   - Fecha del dato bien visible y aviso de las franjas de OMI.
   - Crédito a la NASA. Textos en es, en y pt.
3. **Etapa 4, sin red:** el servidor baja una vez por día el PNG del Cono Sur (o los mosaicos de zoom bajo) y la app lo guarda como los otros recursos del mapa. Monitor de la fuente en el servidor.
4. **Etapa 5, opcional:**
   - Aviso push «UV extremo / agujero de ozono sobre tu zona» para lugares guardados al sur de los 45° S, solo en primavera y con UV ≥ 8 o ozono < 220 DU. Necesita un dato con números: Open-Meteo para el UV, o CAMS o TEMIS para el ozono.
   - Si la capa OMI resulta poco confiable, reemplazarla por un render propio de CAMS o TEMIS (leer antes la licencia de TEMIS o crear la cuenta de CAMS con `contacto.vikarg@gmail.com`).

**Pendiente de verificar antes de la etapa 5:**
- la licencia de TEMIS;
- la redacción exacta del crédito de CAMS y de GIBS;
- si el SMN entrega el pronóstico de UV por un pedido formal (su sitio está detrás de Cloudflare).

## Cambios del 2026-12-06 (pedido del dueño)

- **Recorte más grande:** toda América del Sur (de 13° N, con Galápagos) y la Antártida de este lado (de 92° O a 25° O, los sectores antárticos argentino y chileno, hasta el polo). La imagen del mapa se corta en 85° S porque Mercator no llega al polo.
- **Gráfico del agujero de ozono:** en el mapa común el agujero no se ve, así que debajo del mapa, en «Ozono», hay un gráfico aparte con el hemisferio sur visto desde el polo y América del Sur arriba (`app/src/modules/weathermap/OzoneHoleChart.tsx`). Muestra el ozono del día, las costas (Natural Earth 1:110 m, dominio público, `tools/geo-data/polar-coasts.mjs`), los paralelos y tu ubicación. Debajo dice el mínimo del hemisferio y cuántos millones de km² quedan por debajo de 220 DU. El servidor lo pide aparte a CAMS: solo ozono, al sur de 30° S y una hora por día (1,6 MB). El 2026-12-05 el mínimo era de 220 DU, porque en diciembre el agujero se cierra.

