# Mapa de zonas peligrosas: seguridad urbana (delitos por zona)

Investigación del 2026-12-06 (punto 18 de `docs/PENDIENTES.md`). La hizo el agente vikarg-investigador contra los servicios reales, con `curl -4` y el agente `VikArg-Prepping-Tools/1.0`. **Solo investigación: no se tocó código ni el repositorio.** Las muestras bajadas quedaron fuera del repositorio, en `/tmp/claude-1000/s/206321235639/scratchpad/zonas/` (subcarpetas `caba/`, `snic/`, `uy/`, `br/`, `pe/`, `geo/`).

**Objetivo:** una capa del mapa con delitos por ZONA (barrio, comuna, departamento, seccional, municipio), con datos **oficiales, abiertos y agregados**. Nada de reportes de usuarios ni de puntos que señalen personas o domicilios.

Confianza de cada dato: **oficial** (leído en la fuente oficial, con fecha), **confirmado** (dos fuentes independientes) o **sin confirmar** (una sola fuente no oficial, o no verificado en esta consulta).

## Resumen corto

1. **Sirven hoy, con datos bajados y verificados:** CABA por barrio y comuna (BA Data), Argentina por departamento (SNIC, ya trae tasas), Uruguay por departamento, seccional policial y barrio de Montevideo (Ministerio del Interior), Rio de Janeiro por municipio y por área de delegacia (ISP-RJ).
2. **No se pudo leer desde este servidor:** CEAD de Chile (el portal devuelve 403 de un Azure Application Gateway y el dominio viejo no responde), SINESP de Brasil (gov.br da 403 y `dados.mj.gov.br` no resuelve), SSP-SP (sin respuesta), `datos.gov.py` (devuelve una página HTML en vez de la API) y los portales de Perú (WAF y `418` con otro agente). Son **pedidos formales pendientes** o rutas alternativas.
3. **Parcial:** Perú (anexo Excel del anuario del INEI 2019-2023 con tablas por distrito y tasas, sin abrir hoja por hoja), Brasil por UF (Anuario del Fórum Brasileiro, Excel de 1,4 MB, contenido sin abrir), Chile por encuesta (ENUSC 2024 estimaciones comunales de victimización, CC BY-SA 4.0).
4. **No encontrado:** datos abiertos de delitos de Bolivia y de Paraguay por zona (solo notas de prensa y PDF), y datos provinciales propios de Santa Fe, Córdoba y Mendoza (los portales probados no tienen API CKAN; la búsqueda web no devolvió datasets).
5. **Licencias dudosas:** INE de Chile publica bajo **CC BY-SA 4.0** (share-alike: decisión caso por caso) mientras `datos.gob.cl` dice `cc-nc` para el mismo producto (ficha de 2021): contradicción; Brasil (FBSP, ISP-RJ) no declara licencia (se usa como CC BY); el Ministerio de Justicia de Brasil declara **CC BY-ND 3.0** para el contenido del sitio (se usa con crédito, sin alterar valores).

## Resumen por país

| País | Fuente | Detalle geográfico | Formato | Licencia | Período | Actualización | ¿Sirve? |
|---|---|---|---|---|---|---|---|
| Argentina (CABA) | BA Data, «Delitos» (Ministerio de Justicia y Seguridad, Mapa del Delito) | Hechos con lat/lon, barrio y comuna (agregables por barrio, 48, y comuna, 15) | CSV y XLSX, uno por año | CC BY (`cc-by`) | 2016 a 2025 completo | Anual (`R/P1Y`). Ficha modificada 2026-11-25 | **Sí**, agregando |
| Argentina (país) | SNIC, Ministerio de Seguridad (vía datos.gob.ar) | Departamento (557) y provincia, 66 tipos de delito | CSV `;`, XLSX, DTA, SAV | CC BY 4.0 | 2000 a 2025 (filas desde 2022 completas) | Anual. Ficha modificada 2026-12-02; archivo del 2026-07-24 | **Sí** |
| Argentina (provincias) | PBA, Santa Fe, Córdoba, Mendoza | — | — | — | — | — | **No encontrado** (ver abajo) |
| Chile | CEAD (Subsecretaría de Prevención del Delito) | Comuna (según la prensa) | No verificado | No leída | — | — | **Sin acceso** desde acá: pedido formal |
| Chile | INE, ENUSC 2024 por áreas pequeñas (experimental) | 136 comunas, solo «victimización por delitos violentos» | XLSX y visor ArcGIS | CC BY-SA 4.0 (INE) | 2024 | Anual | Solo como complemento, con decisión sobre share-alike |
| Uruguay | Ministerio del Interior en `catalogodatos.gub.uy` | Departamento (19), seccional policial (~280), barrio de Montevideo (62) | CSV (microdatos de eventos) | Licencia de Datos Abiertos - Uruguay (atribución) | 2013-01 a 2026-09 | Trimestral. Ficha modificada 2026-10-20 | **Sí**, agregando |
| Paraguay | Ministerio Público (Plataforma de Datos Abiertos), Policía Nacional | Departamento (según prensa) | No encontrado | — | — | — | **No encontrado** |
| Bolivia | Policía Boliviana, ONSC, INE | Departamento y municipio (dossier 2017-2022 en PDF) | PDF | — | 2017-2022 | — | **No sirve** (sin datos abiertos) |
| Perú | INEI, anuario de criminalidad (SIDPOL); MININTER reportes SIDPOL mensuales | Departamento, provincia y distrito con tasa (distritos de 10.000 habitantes o más) | XLSX (anexo), PDF | Sin licencia declarada en lo leído | 2019-2023 (anuario) | Anuario cada tanto; reportes mensuales en PDF | **Parcial**, hay que abrir el anexo |
| Brasil (RJ) | ISP-RJ, Instituto de Segurança Pública | Municipio (92) y área de delegacia (CISP, 138) | CSV `;`, Latin-1 | Sin licencia declarada | 2014-01 a 2026-09 (municipio); 2003 en adelante (CISP) | Mensual. Archivos del 2026-11-17 | **Sí** (solo estado de RJ) |
| Brasil (país) | SINESP VDE (Ministerio de Justicia) | Municipio, por UF | No verificado | Sitio CC BY-ND 3.0; datos sin licencia propia declarada | 2015 en adelante | Con 3 meses de demora | **Sin acceso** desde acá |
| Brasil (UF) | Fórum Brasileiro de Segurança Pública, Anuário 2026 | UF (a confirmar) | XLSX 1,4 MB, PDF | No declarada | 2025 | Anual (edición 20, subida 2026-07-22) | Parcial, sin abrir |

## Argentina

### CABA: BA Data, dataset «Delitos»

- **Qué:** homicidios dolosos, hurtos (sin violencia), lesiones dolosas, robos (con violencia), amenazas y delitos de vialidad (lesiones y muertes por siniestros viales). Un registro por hecho (o grupo de hechos del mismo día) con `anio, mes, dia, fecha, franja (hora), tipo, subtipo, uso_arma, uso_moto, barrio, comuna, latitud, longitud, cantidad`.
- **Fuente:** ficha `https://data.buenosaires.gob.ar/dataset/delitos` (API `https://data.buenosaires.gob.ar/api/3/action/package_show?id=delitos`). Autor: Ministerio de Seguridad, Dirección General de Estadística Criminal y Mapa del Delito. Consultada 2026-12-06. **Oficial.**
- **Descarga:** `https://cdn.buenosaires.gob.ar/datosabiertos/datasets/ministerio-de-justicia-y-seguridad/delitos/delitos_AAAA.csv` (también `.xlsx`) para 2016 a 2025. Informe complementario 2023-2024 y resumen ejecutivo 2025 en PDF en la misma ficha.
- **Licencia:** Creative Commons Attribution (`cc-by`) según la ficha. Descarga directa por CDN, sin captcha ni límites visibles. **Oficial.**
- **Muestras bajadas (2026-12-06):**
  - `delitos_2023.csv`: 19,8 MB, 155.897 filas, UTF-8 con comillas. Última fecha 2023-12-31. 49 valores de barrio (48 barrios más vacíos).
  - `delitos_2025.csv`: 17,3 MB, 133.203 filas. Última fecha 2025-12-31. (Último modificado del archivo 2023: 2025-06-18.)
  - 2025 por tipo: Robo 50.069, Hurto 49.641, Vialidad 11.760, Lesiones 11.544, Amenazas 10.111, Homicidios 78.
  - Sin barrio (`NULL`): 2.785 filas de 2025 (2,1 %) y 3.158 de 2023 (2,0 %). Con coordenadas `0`: 2.517 filas de 2025 (1,9 %) y 2.779 de 2023.
- **Geometrías:** `barrios.geojson` (764 KB, 48 barrios) y `comunas.geojson` (587 KB, 15 comunas), de BA Data, licencia `CC-BY-2.5-AR`: `https://cdn.buenosaires.gob.ar/datosabiertos/datasets/innovacion-transformacion-digital/barrios/barrios.geojson` y `.../comunas/comunas.geojson`. **Oficial.**
- **Población para tasas:** BA Data `caba_pob_barrios_2010.csv` (barrio, población, **Censo 2010**: es vieja; Palermo y Almagro, por ejemplo, cambiaron mucho). Para 2022 hay que buscar el Censo 2022 por comuna (INDEC o la Dirección General de Estadística y Censos de CABA): **no verificado en esta consulta.**
- **Riesgo de reidentificación (importante):** cada fila tiene fecha, hora (franja) y coordenadas casi exactas. En homicidios (78 por año en 2025) y en los hechos con arma, eso permite ubicar un caso concreto y cruzarlo con una noticia. **No se puede mostrar ni empaquetar ninguna coordenada.** Propuesta de agregación:
  1. Contar por barrio (48) y año y tipo, descartando coordenadas, fecha, hora, `id-mapa`.
  2. Homicidios: por comuna (15) y en períodos de 3 a 5 años, nunca por barrio y año.
  3. Celdas con menos de 5 hechos: «menos de 5» en vez del número.
  4. No hacer hexágonos más finos que unos 1.000 m ni mapas de calor sobre los puntos.
  5. Descartar los hechos sin barrio y avisar que son un 2 %.

### Argentina: SNIC (Sistema Nacional de Información Criminal)

- **Qué:** hechos y víctimas por **departamento**, año, y 66 tipos de delito del código SNIC (homicidios dolosos, robos, robos agravados, hurtos, lesiones dolosas, abusos sexuales, amenazas, estupefacientes, etc.), con `tasa_hechos` y `tasa_victimas` ya calculadas (por 100.000 habitantes: la tasa viene en el archivo; el manual no se leyó, hay que confirmar la población que usan).
- **Fuente:** `https://datos.gob.ar/dataset/snic-departamental-estadisticas-criminales-en-la-republica-argentina-por-departamentos` (nombre tal como lo lista la API de datos.gob.ar; organismo: Ministerio de Seguridad). Portal propio: `https://estadisticascriminales.minseg.gob.ar/`. Consultada 2026-12-06. **Oficial.**
- **Descarga:**
  - Anual por departamento: `https://cloud-snic.minseg.gob.ar/Bases/SNIC/snic-departamentos-anual.csv` (también `.xlsx`, `.dta`, `.sav`).
  - Mensual y por sexo: `https://cloud-snic.minseg.gob.ar/Bases/SNIC/snic-departamentos-mes-sexo.csv`.
  - Por provincia: `.../snic-provincias.csv`. País: `.../snic-pais.csv`.
  - Manual 2023 y glosario: `.../Manual_de_usuario_Base_SNIC_2023.pdf`, `.../Glosario_Delictual_2022_usuario.pdf`.
  - Alerta temprana (SAT): homicidios dolosos `https://cloud-snic.minseg.gob.ar/Bases/SAT/HD/SAT-HD-BU.csv`, delitos contra la propiedad `.../SAT/PROP/SAT-Propiedad-BU_2017-2024.csv`: son bases de microdatos de hechos; **no usar** por el riesgo de reidentificación (no se abrieron).
- **Licencia:** Creative Commons Attribution 4.0 (ficha de datos.gob.ar). **Oficial.**
- **Muestra bajada** (`snic-departamentos-anual.csv`): 70,5 MB, UTF-8, separador `;`, finales de línea CRLF, **569.880 filas**. Cabecera: `anio;provincia_id;provincia_nombre;departamento_id;departamento_nombre;codigo_delito_snic_id;codigo_delito_snic_nombre;cantidad_hechos;cantidad_victimas;cantidad_victimas_masc;cantidad_victimas_fem;cantidad_victimas_sd;tasa_hechos;tasa_victimas;tasa_victimas_fem;tasa_victimas_masc`. Archivo `Last-Modified: 2026-07-24`; ficha modificada 2026-12-02.
  - Filas desde el año 2000 (la serie arranca en 2000 pero los años 2000 a 2021 están en el mismo archivo; 2022: 30.856 filas; 2023: 36.431; 2024: 36.300; 2025: 36.300). **Último año: 2025.**
  - 557 departamentos en 24 jurisdicciones; `tasa_hechos` tiene valor en 544.342 de 569.880 filas (95,5 %); `NA` en el resto (departamentos sin población).
  - CABA aparece con sus comunas como departamentos (`02001` = Comuna 1), así que CABA se puede mostrar también con SNIC.
  - Total de hechos 2025 por provincia (suma de todos los tipos): Buenos Aires 527.176; CABA 212.286; Córdoba 199.756; Salta 172.858; Mendoza 145.678; Santa Fe 135.190; Tucumán 90.926; … Tierra del Fuego 11.242. **Observación propia (sin fuente):** las diferencias entre provincias (Santa Fe con menos hechos que Salta, por ejemplo) sugieren que cada provincia carga con su criterio o subregistra; **no comparar provincias entre sí sin un aviso**. Comparar solo dentro de la misma provincia o contra la media provincial.
- **Geometrías de departamentos:** 
  - API Georef (datos.gob.ar, CC BY 4.0): `https://apis.datos.gob.ar/georef/api/departamentos.geojson?max=600&campos=id,nombre,provincia`. Bajado: 1,19 MB sin comprimir, 349 KB gzip, 529 polígonos con `id` (el mismo código que `departamento_id` de SNIC en 5 dígitos, a verificar uno por uno), unos 39.000 vértices. **Oficial** (Georef es un servicio del Estado nacional). Son 529 departamentos contra 557 de SNIC: hay que cruzar y revisar los que no coinciden (CABA tiene 15 comunas en SNIC y una sola unidad en Georef, por ejemplo).
  - IGN, capas SIG: `http://www.ign.gob.ar/descargas/geodatos/SHAPES/ign_pais.zip` (ficha de datos.gob.ar «unidades-territoriales1», licencia «Creative Commons» sin aclarar cuál: se asume CC BY).
- **Población:** la tasa ya viene en el archivo. Si hay que recalcular: Censo 2022 de INDEC por departamento (no verificado en esta consulta).

### Argentina: otras fuentes que aparecieron

- **Provincia de Buenos Aires:** el portal `https://datos.estadistica.ec.gba.gob.ar/dataset?groups=sociedad-delito-y-seguridad-publica` existe (lo muestra la búsqueda), pero su API no respondió JSON y, según la búsqueda web, lo que publica son causas penales iniciadas por departamento judicial, no delitos por partido. **Sin abrir; sin confirmar.** El SNIC ya cubre los 136 partidos de la provincia, así que no hace falta.
- **Santa Fe, Córdoba, Mendoza, Rosario, Salta, Neuquén, Tucumán:** probé `/api/3/action/package_search?q=delitos` en `datos.gba.gob.ar`, `datos.mendoza.gov.ar`, `datosabiertos.santafe.gob.ar`, `datos.cba.gov.ar`, `datosabiertos.rosario.gob.ar`, `datos.salta.gob.ar`, `datos.neuquen.gob.ar`, `datos.tucuman.gob.ar` y `datos.santafe.gob.ar`: ninguno devolvió una API CKAN (puede que no existan esos subdominios). La búsqueda web no devolvió datasets propios. **No encontrado**; el SNIC cubre estas provincias por departamento.
- **Poder Judicial y Ministerios Públicos (datos.jus.gob.ar):** causas penales por provincia (CSV y ZIP), sin zona fina. No sirve para este fin.
- **Encuesta Nacional de Victimización 2017 (INDEC):** `.rar` de microdatos. Es una encuesta, y vieja. No sirve.

## Chile

- **CEAD (Centro de Estudios y Análisis del Delito, Subsecretaría de Prevención del Delito, hoy Ministerio de Seguridad Pública):** casos policiales por comuna (denuncias más detenciones por flagrancia, de Carabineros y PDI), tasa por 100.000 habitantes a nivel nacional, regional y comunal; agrupaciones delictuales nuevas desde mayo de 2023.
  - Sitio: `https://cead.spd.gov.cl/` y `https://cead.minsegpublica.gob.cl/`. **Sin respuesta** desde este servidor (primero: sin conexión; segundo: HTTP 403, 27 bytes, `server: Microsoft-Azure-Application-Gateway/v2`, cuerpo «Maximum request file upload», consultado 2026-12-06). **No se saltea.** Sin probar otro método. **Pedido formal pendiente:** correo `spd-cead@minsegpublica.gob.cl` y teléfono +56 2 2550 27 00 (los da la ficha de ChileAtiende, `https://www.chileatiende.gob.cl/fichas/114579-centro-de-estudios-y-analisis-del-delito-cead`; **sin confirmar**, es una sola fuente) preguntando por un CSV o API de casos policiales por comuna y tipo, año y licencia.
  - Formato y licencia: **no verificados**.
- **datos.gob.cl:** `https://datos.gob.cl/api/3/action/package_search?q=casos+policiales` devuelve 4 fichas viejas: «Información sobre Seguridad Ciudadana por Comuna» (SUBDERE, 2011) y «Estadísticas Trimestrales» (SPD, 2012), todas `cc-nc` y de 2015, con enlaces HTML. No sirven (históricas, sin descarga).
- **INE, Estadísticas Policiales y Judiciales** (`https://www.ine.gob.cl/estadisticas-por-tema/sociedad-y-condiciones-de-vida/estadisticas-policiales-y-judiciales`): cuadros anuales desde 2013 y boletines, nivel nacional y regional; la nota más reciente es del 2026-07-31 (denuncias de 2025). **No hallé desagregación comunal.** La ficha de datos.gob.cl (`estadisticas-policiales`) dice `cc-nc`, creada 2021-10-07.
- **INE, ENUSC 2024 por áreas pequeñas (SAE), publicada 2026-01-21:** estimaciones comunales de **victimización de hogares por delitos violentos** para 136 comunas de la muestra. Archivos: `https://www.ine.gob.cl/docs/default-source/estadisticas-experimentales-seguridad-ciudadana/cuadros-estadisticos/2024/tabulados-sae--enusc-2024-vhdv.xlsx` y visor `https://experience.arcgis.com/experience/53d8caa5ab904894bb9b52ba6189c5cf`. Es **encuesta y estadística experimental**, no denuncias; sirve como complemento y para comunas sin dato. Sin descargar.
- **Licencia del INE:** `https://www.ine.gob.cl/terminos-de-uso-y-licencia-de-datos-abiertos` dice CC BY-SA 4.0 (permite uso comercial y adaptación; hay que atribuir al INE, el nombre del producto y la fecha, y difundir las transformaciones bajo la misma licencia; prohíbe identificar personas o registros). **Contradicción:** datos.gob.cl dice `cc-nc` (ficha de 2021). La del sitio del INE es la vigente y más nueva. Share-alike: decisión caso por caso del dueño.
- **Geometrías:** BCN (Biblioteca del Congreso Nacional) `https://www.bcn.cl/siit/mapas_vectoriales` responde 200; no se leyó la licencia ni se bajó nada. **Sin confirmar.** INE y SUBDERE también publican límites comunales (no verificado).
- **Población:** Censo 2024 / proyecciones del INE (no verificado en esta consulta).

## Uruguay

- **Ministerio del Interior, «Delitos denunciados en el Uruguay»:** `https://catalogodatos.gub.uy/dataset/ministerio-del-interior-delitos_denunciados_en_el_uruguay` (API `.../api/3/action/package_show?id=ministerio-del-interior-delitos_denunciados_en_el_uruguay`). Extracto del Sistema de Gestión de Seguridad Pública, todo el territorio, **enero de 2013 hasta el último trimestre cerrado**. Ficha modificada **2026-10-20**. **Oficial.**
  - **Homicidios dolosos consumados** (microdatos por víctima): `https://catalogodatos.gub.uy/dataset/999f2edc-5ef5-4d41-bed7-824a5635ea8d/resource/5ed98add-f127-4377-b529-aa8ad35b77e3/download/homicidios_dolosos_consumados.csv`. Bajado: 1,67 MB, 4.679 filas, UTF-8 con comillas. Columnas: `ID_VICTIMA, FECHA, AÑO, MES, TRIMESTRE, DIA_SEMANA, HORA, DEPARTAMENTO, JURISDICCION (seccional), LUGAR, MOTIVO_APARENTE, TIPO, ARMAREC, PROCESADOS, ACLARADO, SEXO, EDADCALC, NACIONALIDAD, ANTECEDENTES, REL_VICT_AGRES…`. Última fecha: septiembre de 2026. **Tiene datos de cada víctima (sexo, edad, nacionalidad, antecedentes): no se copia al paquete, solo se cuenta por departamento.**
  - **Denuncias de otros delitos** (rapiña, hurto, lesiones, violencia doméstica, abigeato): `https://catalogodatos.gub.uy/dataset/999f2edc-5ef5-4d41-bed7-824a5635ea8d/resource/4d76b716-a06a-45dd-ba1c-01fc6d88ee99/download/otros-delitos-2.csv`. Bajado: **383 MB**, **2.552.910 filas**, separador `;`, UTF-8 con BOM. Cabecera: `ID_EVENTO;DELITO;VICT_RAP;VICT_HUR;TENTATIVA;FECHA;AÑO;MES;SEMESTRE;TRIMESTRE;DIA_SEMANA;HORA;DEPTO;JURISDICCION;BARRIO_MONTEVIDEO`. Hurto 1.585.364; violencia doméstica 489.495; rapiña 303.779; lesiones 154.871; abigeato 19.401. 19 departamentos, 310 combinaciones depto/seccional, 64 valores de barrio. Años 2013 a 2026 (2026 hasta septiembre; 126.854 eventos).
  - Aunque son «microdatos» **no traen coordenadas ni domicilio**: el nivel más fino es seccional policial y, en Montevideo, barrio. Eso es agregado suficiente. El riesgo de reidentificación es bajo salvo en seccionales rurales con pocos habitantes: no mostrar conteos menores a 5.
  - Notas: el archivo pesa 383 MB, así que el agregado se arma en la herramienta de construcción (no en el teléfono). El `ID_EVENTO` y la fecha con hora no se guardan.
- **Licencia:** «Licencia de Datos Abiertos - Uruguay» (`https://www.gub.uy/agencia-gobierno-electronico-sociedad-informacion-conocimiento/sites/agencia-gobierno-electronico-sociedad-informacion-conocimiento/files/documentos/publicaciones/licencia_de_datos_abiertos_0.pdf`, leída): permite uso comercial y no comercial, reproducir, adaptar, transformar y combinar; **exige citar** el proveedor, la licencia y el conjunto de datos, y **mencionar los cambios**. Equivale a CC BY. **Oficial.**
- **Geometrías:**
  - Seccionales policiales (Ministerio del Interior, mismo catálogo, `tic-ministerio-del-interior-seccionales-policiales`): KML `https://catalogodatos.gub.uy/dataset/0d3f05e1-f5b9-45aa-9a3c-5dde755e9fee/resource/4b7423bf-a1c2-49a5-9c36-7e5944d0e7f6/download/seccionalespoliciales-kml.kml`. Bajado: **23,3 MB, 280 polígonos**, HTTP 200. Hay que simplificar mucho. Ficha modificada 2025-01-17. **Oficial.**
  - Barrios de Montevideo: **no verificado** de dónde sacarlos con licencia (Intendencia de Montevideo, portal de datos abiertos; a buscar). Departamentos: INE Uruguay o IDE Uruguay (no verificado).
- **Población:** INE Uruguay, Censo 2023 (no verificado en esta consulta).

## Brasil

(Se pidió «por regiones»: la unidad real que hay es el municipio y la UF, que se pueden agrupar en las 5 regiones.)

- **ISP-RJ (Instituto de Segurança Pública, estado de Rio de Janeiro):** portal `https://www.ispdados.rj.gov.br/estatistica.html` (consultado 2026-12-06). **Oficial.**
  - Por municipio: `https://www.ispdados.rj.gov.br/Arquivos/BaseMunicipioMensal.csv` (**2,48 MB**, 14.168 filas, 92 municipios, Latin-1, separador `;`, CRLF, `Last-Modified: 2026-11-17`; datos hasta **septiembre de 2026**; desde 2014). También `BaseMunicipioTaxaAno.csv` y `BaseMunicipioTaxaMes.csv` (tasas por 100.000).
  - Por área de delegacia (CISP): `https://www.ispdados.rj.gov.br/Arquivos/BaseDPEvolucaoMensalCisp.csv` (**7,2 MB**, 38.547 filas, 138 CISP, Latin-1, hasta septiembre de 2026; desde 2003). Es el detalle más fino, pero hay que conseguir los **límites de cada CISP** (el ISP publica mapas; **no verificado** si hay geometrías descargables y con qué licencia).
  - Columnas (más de 60): `hom_doloso, latrocinio, cvli, letalidade_violenta, estupro, roubo_transeunte, roubo_celular, roubo_veiculo, roubo_carga, total_roubos, furto_veiculos, total_furtos, estelionato, trafico_drogas, …, registro_ocorrencias`.
  - **Licencia: no declarada en la página** (se buscó «licen», «Creative», «direitos» en el HTML: sin resultados) → se usa como CC BY, con crédito. **Sin confirmar** (declaración ausente, no una licencia leída).
- **SINESP / Ministerio de Justicia y Seguridad Pública, «Ocorrências criminais SINESP»:** `https://www.gov.br/mj/pt-br/acesso-a-informacao/dados-abertos/ocorrencias-criminais-sinesp` enlaza al CKAN `https://dados.mj.gov.br/dataset/sistema-nacional-de-estatisticas-de-seguranca-publica`. Es la fuente nacional por **municipio** (SINESP VDE, 2015 en adelante, con demora de 3 meses). **No se pudo abrir con `curl`:** `gov.br` devolvió 403 (Apache) y `dados.mj.gov.br` no resuelve (consultado 2026-12-06); `WebFetch` leyó una página pero sin enlaces de archivos. La página dice que el contenido del sitio está bajo **CC BY-ND 3.0** (se usa con crédito, sin alterar valores). Según el paquete de R `BrazilCrime` (CRAN, fuente secundaria), la cobertura va de enero de 2015 a mayo de 2025. Un infográfico oficial 2026 avisa que Minas Gerais y Rio de Janeiro no habían enviado datos de 2025. **Pedido formal pendiente** (Lei de Acesso à Informação, Fala.BR) para el enlace directo de descarga y la licencia. `dados.gov.br` (`/api/publico/conjuntos-dados`) pide token (401): no se usa.
- **SSP-SP:** `https://www.ssp.sp.gov.br/estatistica/consultas` no respondió (HTTP 000) en una prueba. Informado; sin más intentos.
- **Fórum Brasileiro de Segurança Pública, Anuário 2026 (edición 20, datos 2025):** `https://forumseguranca.org.br/wp-content/uploads/2026/07/anuario-2026.xlsx` (1.416.758 bytes, `last-modified` 2026-07-22, HTTP 200) y PDF en la misma carpeta. La página no declara licencia → CC BY según la política. **No se abrió el Excel**: falta ver si tiene tablas por UF. Fuente de respaldo para las 27 UF, ya agregada y con tasas.
- **Geometrías:** IBGE (malhas de estados y municípios): `https://servicodados.ibge.gov.br/api/v3/malhas/...` no respondió (404 al armar la URL a mano; el sitio de documentación dio 403). **No verificado.** Pedido: ver los términos del IBGE y bajar las mallas desde su FTP.
- **Población:** Censo 2022 del IBGE (no verificado en esta consulta).

## Perú

- **INEI, anuario «Estadísticas de Criminalidad y Seguridad Ciudadana» 2019-2023** (publicado en diciembre de 2024): `https://www.inei.gob.pe/media/MenuRecursivo/publicaciones_digitales/Est/Lib2002/libro.pdf` y anexos `https://www.inei.gob.pe/media/MenuRecursivo/publicaciones_digitales/Est/Lib2002/Anexos.xlsx` (bajado: 1,43 MB, `last-modified` 2025-01-20, ~70 hojas `C1` a `C66`, `MP`, `PJ`, `INPE`, `MINJUS`, `VF`, `VICTIM`). Fuente: SIDPOL de la PNP y Registro Nacional de Denuncias. Hay tablas por «Departamento / Provincia / Distrito» con tasas; dice «el cálculo de las tasas considera provincias y distritos con población igual o mayor a 10 mil habitantes». **No se abrió hoja por hoja** (falta ver cuáles son por distrito y por qué tipo de delito). **Oficial**, licencia no declarada en lo leído (→ CC BY).
- **Boletines trimestrales del INEI** (`.../MenuRecursivo/boletines/boletin_seguridad_*.pdf`, hasta el cuarto trimestre de 2024 vistos): PDF, solo totales.
- **MININTER, reportes SIDPOL mensuales** (por ejemplo `https://cdn.www.gob.pe/uploads/document/file/8185834/6846685-reporte-de-denuncias-registradas-en-el-sidpol-a-mayo-2025.pdf`, a mayo de 2025, con regiones y distritos de Lima, según la búsqueda web): PDF. `gob.pe` respondió **418** a `WebFetch` (sin leer). Sin licencia leída.
- **Datos abiertos:** `https://www.datosabiertos.gob.pe/` (Plataforma Nacional de Datos Abiertos): la API `/api/3/action/package_search` redirige (301) a `/delitos?rows=3`, así que no es una API CKAN abierta; el sitio tiene `HWWAFSESID` (un WAF de Huawei Cloud). Las búsquedas por `https://www.datosabiertos.gob.pe/search/type/dataset?query=...` devolvieron 200 pero sin resultados útiles. Existe una ruta `https://www.inei.gob.pe/media/DATOS_ABIERTOS/DELITOS/DICCIONARIO/2017/Diccionario_Datos_Capitulo_100.pdf` (diccionario de un conjunto de delitos con campos por distrito y fuente SIDPOL; el directorio devuelve 403), pero **no se halló el CSV**. **No encontrado.** DATACRIM, el Observatorio de Criminalidad del Ministerio Público y el mapa del delito del MININTER (`observatorio.mininter.gob.pe`, `observatorioperu.mpfn.gob.pe`) **no respondieron** desde acá.
- **Pedido formal pendiente:** MININTER y INEI, preguntando por una tabla abierta (CSV) de denuncias SIDPOL por distrito, tipo y año, con licencia.
- **Geometrías:** límites de distrito del INEI/IGN o del Geoportal del MINAM; **no verificado**. Población: Censo 2017 y proyecciones del INEI (no verificado).

## Paraguay

- **Ministerio Público, Plataforma de Datos Abiertos** (Dirección de Transparencia y Acceso a la Información): según la prensa (ABC, Última Hora, La Nación, 2024 a 2026) publica causas ingresadas por departamento y por hecho punible (283.624 causas ingresadas en 2024). **No encontré la URL de descarga** ni el formato. `https://www.datos.gov.py/api/3/action/package_search` devolvió una página HTML de 2.638 bytes (no JSON) y `https://www.ministeriopublico.gov.py/datos-abiertos` no respondió. **No encontrado.** Se midió causas que entran a Fiscalía, no hechos denunciados a la policía. Contacto sugerido: Dirección de Transparencia del Ministerio Público.
- **Poder Judicial** (`www.pj.gov.py/images/contenido/dda/...`): PDF por departamento sobre hechos punibles ambientales (no sirve).
- **Ministerio del Interior** (`mdi.gov.py`): informes trimestrales en PDF (no se abrieron).
- **Conclusión:** sin datos abiertos verificados. Pedido formal al Ministerio Público.

## Bolivia

- **No encontré datos abiertos oficiales** de delitos por zona. Lo que apareció: «Dossier de Estadísticas en Seguridad Ciudadana 2017-2022» (PDF con departamento y municipio, citado por la prensa: eju.tv), notas de prensa con totales del primer trimestre de 2025 por departamento (Santa Cruz 7.134, La Paz 4.222, Cochabamba 2.937 denuncias, citadas por ANF) y anuarios departamentales de La Paz en PDF. Ni el Observatorio Nacional de Seguridad Ciudadana ni la Policía Boliviana publican CSV (no verificado: no se pudo abrir sus sitios). **Sin confirmar** y sin licencia.
- **Conclusión:** no se ofrece capa de Bolivia hasta tener un dato. Pedido formal al Ministerio de Gobierno / ONSC.

## Sin conexión: paquete y cómo se muestra

### Peso estimado por país (geometría simplificada + tasas por zona, tipo y año)

Solo la geometría de Argentina por departamento está medida (bajada de Georef); el resto es **estimación** (sin medir).

| País y nivel | Geometría (simplificada) | Datos (tasas por zona × tipo × año, JSON comprimido) | Total estimado |
|---|---|---|---|
| CABA por barrio (48) y comuna (15) | 60 a 100 KB (de 764 KB y 587 KB originales) | 20 a 40 KB (48 × 6 tipos × 10 años) | ~0,1 MB |
| Argentina por departamento (529 a 557) | ~400 KB (medido: 1,19 MB sin simplificar, 349 KB gzip) | 80 a 150 KB (557 × ~12 grupos × 10 años) | 0,5 a 0,6 MB |
| Uruguay: 19 departamentos, ~280 seccionales, 62 barrios de Montevideo | 300 a 500 KB (del KML de 23 MB) | 60 a 100 KB (280 × 5 tipos × 13 años) | ~0,5 MB |
| Chile por comuna (346), cuando haya dato | 1 a 1,5 MB (costa fragmentada) | ~100 KB | ~1,5 MB |
| Brasil, RJ: 92 municipios, 138 CISP | 300 a 600 KB (CISP sin geometría verificada) | 100 a 150 KB | ~0,7 MB |
| Brasil por UF/región (27/5) | 100 a 200 KB | pocos KB | ~0,2 MB |
| Perú por distrito (~1.900) o por provincia (~196) | 3 a 5 MB / ~1 MB | 150 a 300 KB / ~50 KB | 3 a 5 MB / ~1 MB (conviene provincia) |
| Paraguay, Bolivia (departamentos) | ~100 KB | sin datos abiertos | — |

Se bajan por país a pedido (como los demás paquetes), no se incluyen en la instalación.

### Cómo se mostraría

- **Coropleta por zona** con la **tasa por 100.000 habitantes** (nunca conteos crudos), en la misma unidad de zona que usa la fuente. Población del censo con su fuente y año (BA Data 2010 para barrios de CABA; Censo 2022 de INDEC; Censo 2023 de Uruguay; Censo 2022 de IBGE; Censo 2024 de Chile: **todas sin verificar en esta consulta**, salvo las tasas ya incluidas en SNIC e ISP-RJ).
- **Filtro por tipo de delito** (homicidios, robos, hurtos, lesiones, abusos sexuales, vialidad…), con los tipos agrupados en 6 a 8 categorías comunes entre países (no todos tienen los mismos).
- **Año** elegible; por defecto el último completo, con promedio de 3 años cuando hay pocos casos.
- **Leyenda** con cuantiles o cortes fijos y el **promedio de la jurisdicción** (provincia, ciudad) como referencia (por ejemplo «más de 2 veces el promedio»), no una escala de «peligro».
- **Fuente y fecha visibles**: en el borde de la capa («Fuente: Ministerio de Seguridad (SNIC), datos 2025, bajados 2026-12-06») y en la ficha de la zona, con la licencia exigida (Uruguay: citar el proveedor, la licencia y los cambios; INE de Chile si se usa: share-alike).
- **Aviso fijo:** «Informativo. Es un dato histórico de denuncias o hechos registrados (no tiempo real). Las denuncias dependen de cuánto se denuncia en cada lugar, y una zona con más denuncias no es necesariamente más peligrosa». Sin conexión se ve igual, con la fecha del paquete.
- **Cuidados contra la estigmatización:**
  - Tasas y no cantidades; escala de color neutra (un solo tono, sin rojo/«peligro») y nombres como «hechos registrados».
  - **Zonas con poca población** (menos de 10.000 habitantes; el INEI ya usa ese umbral): sin color, con «sin datos suficientes». Conteos de 1 a 4: «menos de 5».
  - No comparar provincias entre sí con SNIC (cada una carga con su criterio); comparar dentro de la jurisdicción.
  - Centros turísticos o de comercio (Retiro, Monserrat, el centro de Montevideo) tienen tasas altas porque la población residente es chica y hay mucha gente de paso: aclararlo en la ficha.
  - Nada por debajo de barrio, sin puntos, sin mapas de calor sobre hechos individuales.
  - Siempre con un enlace «cómo leer este mapa».

## Decisión del dueño (2026-12-06) y etapa 0 hecha (2026-12-07)

- **Por barrio no sirve:** San Nicolás sale primero por residente (vive poca gente y pasa mucha) y las villas quedan mezcladas en su barrio (la 31 en Retiro, la 1-11-14 en Flores). El dueño pidió más detalle.
- **Decisión:** donde la fuente trae coordenadas (hoy solo CABA), **hexágonos de ~500 m** (0,25 km²), tres años sumados, **dos capas**: violentos (homicidios, lesiones, robos con arma) y en la calle (robos sin arma y hurtos). Color por **hechos por km² comparados con el promedio de la Ciudad** (no por residente). Menos de 5 hechos: «menos de 5». Sin nombres de villas ni de lugares: la zona lleva el barrio oficial. Esto reemplaza el punto 4 de la agregación de CABA (no bajar de 1.000 m).
- **Etapa 0 hecha:** `tools/crime-data/caba.mjs` → `app/public/data/crime-AR-CABA.json` (850 hexágonos, 16 KB, viene con los datos de Argentina); capa «Delitos» del mapa sin conexión (`app/src/modules/maps/crime.ts`, `CrimeCard.tsx`), exclusiva con pendiente, ecorregiones y geología. Con 2023-2025, en la de violentos quedan arriba Constitución, el Bajo Flores y la 21-24; en la de la calle, las estaciones y el microcentro.
- **Ajuste del dueño (2026-12-07):** no le interesa ver toda la Ciudad sino dónde no meterse: el mapa pinta **solo los hexágonos con 2 veces el promedio por km² o más** (unos 100 de 850 por grupo; `CRIME_MIN_LEVEL` en `crime.ts`) y el resto queda sin pintar.
- **Provincia de Buenos Aires:** el SNIC llega solo hasta el partido (Tres de Febrero, Morón); no hay datos abiertos con coordenadas, así que Fuerte Apache (Ciudadela) o Carlos Gardel (El Palomar) no se verían. Haría falta un pedido por acceso a la información al Ministerio de Seguridad bonaerense (etapa 7).

## Resto de Argentina (2026-12-18)

- **SNIC por departamento, descartado:** con la tasa del departamento contra la de su provincia (criterio elegido por el dueño) se pintaban 9 departamentos en todo el país, casi todos turísticos o rurales (Pinamar, Villa Gesell, Ischilín); La Matanza (0,6 veces en violentos), Rosario (0,8) o Lomas de Zamora (1,1) salían en el promedio. Un partido de cientos de miles de habitantes aplana todo.
- **Sin datos más finos de robos y hurtos:** Santa Fe (Observatorio de Seguridad Pública) y Córdoba publican solo PDF; los portales de Rosario, Córdoba, Mendoza, Tucumán y la Provincia no tienen delitos (o no respondieron: no está 100 % descartado). Pedidos redactados: `pedidos-delitos.md`.
- **Hecho: homicidios de todo el país** con la base SAT de homicidios dolosos del SNIC (radio censal, CC BY 4.0), en la grilla de hexágonos de CABA, sumando 2017-2025 (con tres años casi nada llega a 5 fuera de Rosario): 390 hexágonos (Rosario 122, Santa Fe capital 46, La Matanza 35). Opción «Homicidios» de la capa Delitos; `tools/crime-data/homicides.mjs`, fuente en `docs/FUENTES-DE-DATOS.md`.

## Montevideo (etapa 2, hecha el 2026-12-18)

- **Hecho:** Montevideo por barrio (violentos: rapiñas y lesiones; en la calle: hurtos sin vehículos ni casas) y homicidios por seccional, 2023-2025, en la capa Delitos como polígonos (la fuente no trae coordenadas). `tools/crime-data/uruguay.mjs` → `crime-UY-MVD.json` y `crime-UY-HD.json`; fuentes y criterio de color en `docs/FUENTES-DE-DATOS.md`.
- **Barrios con licencia:** el INE los publica con superficie y población del Censo 2023 (resuelve lo «no verificado» de arriba). La copia de IDE Uruguay (`covid_restringido`) pide usuario.
- **Resto de Uruguay, sin hacer:** por seccional fuera de Montevideo pasaría lo del SNIC por departamento (se pintaría la seccional urbana de cada ciudad). Si se quiere, hace falta la población por seccional.

## Rio de Janeiro (etapa 3, hecha el 2026-12-20)

- **Hecho:** el estado por área de delegacia (CISP, 137), con los tres grupos (violentos, en la calle y homicidios CVLI), 2023-2025. Las estadísticas del ISP son ODC-PDDL en el portal del estado y los límites de 2019 están en KML (eran el «no verificado» de arriba). `tools/crime-data/rio.mjs` → `crime-BR-RJ.json` (273 KB), con el sector sudeste; detalle en `docs/FUENTES-DE-DATOS.md`.
- **Sin hacer:** el resto de Brasil (SINESP por municipio, sin acceso desde acá) y Chile (CEAD: reintentar con navegador automatizado).

## Barrios populares (villas y asentamientos): fuentes, consultadas el 2026-12-07

Pedido del dueño: ver las villas marcadas para no meterse. Propuesta: una capa aparte, con el **nombre y la clasificación oficiales**, sin rotularlas como «peligrosas» (lo que es peligroso lo dice la capa de delitos).

- **RENABAP** (Registro Nacional de Barrios Populares, Secretaría de Integración Socio Urbana), `https://datos.gob.ar/dataset/habitat-registro-nacional-barrios-populares` (id `registro-nacional-de-barrios-populares`). **Licencia: Creative Commons Attribution.** GeoJSON de todo el país, corte 2023-12-05: `https://archivo.infraestructura.gob.ar/dataset/ssisu/20231205_info_publica.geojson` (9,4 MB, 6.467 polígonos; 2.065 en la provincia de Buenos Aires). Campos útiles: `nombre_barrio`, `clasificacion_barrio` (Villa / Asentamiento), `provincia`, `departamento`, `localidad`; trae además servicios (agua, cloacas, luz) y cantidad de familias, que **no** se usarían. Está la Padre Mugica (ex 31 y 31 bis), la 21-24, la Padre Ricciardelli (ex 1-11-14), la Rodrigo Bueno; en Tres de Febrero y Morón, 30 barrios (La Favela, Paredón, Matienzo, Maldonado, Ángela Dorrego…). **No están Fuerte Apache (Ciudadela) ni Carlos Gardel (El Palomar):** son conjuntos habitacionales, no barrios populares.
- **BA Data «Barrios populares»** (Ministerio de Desarrollo Humano y Hábitat de la Ciudad), `https://data.buenosaires.gob.ar/dataset/barrios-populares`, **CC-BY-2.5-AR**, actualizado el 2026-12-02. GeoJSON de 132 polígonos (250 KB): villas, asentamientos, núcleos habitacionales transitorios, **conjuntos habitacionales** y barrios municipales. Más nuevo y más completo que el RENABAP para la Ciudad.
- **Conjuntos habitacionales del conurbano** (Fuerte Apache, Carlos Gardel): no figuran en el RENABAP. Fuente posible: OpenStreetMap (ODbL), que ya usa la app; **sin verificar** que estén cargados con su contorno.
- **Peso sin conexión:** CABA ~0,1 MB; el RENABAP de todo el país, simplificado y solo con nombre y clase, estimado en 1 a 2 MB (sin medir).

**Hecho el 2026-12-07 (decisión del dueño: todo el país, BA Data para la Ciudad y en OSM todos los conjuntos habitacionales):** capa «Barrios populares» (`popular.ts`, `PopularCard.tsx`; `tools/crime-data/barrios-populares.mjs`), 6.418 del RENABAP, 132 de BA Data y 72 de OSM (Fuerte Apache, Carlos Gardel, Don Orione, Las Catonas y otros por el nombre). Se suma a las demás capas (también a Delitos). **Límite:** los conjuntos habitacionales de OSM salen por el nombre; los que en OSM no tienen contorno o tienen un nombre común no aparecen (agregarlos a `KNOWN` a pedido).

**Chile y Uruguay (2026-12-07, pedido del dueño: «lo mismo», cada uno en su paquete de país):** Chile con el Catastro Nacional de Campamentos 2026 del MINVU (capa pública de geoide.minvu.cl, 1.345 campamentos) y Uruguay con el Registro Nacional de Asentamientos Irregulares 2024 del MVOT (667, todo el país); ninguno declara licencia (se usan como CC BY con crédito). Más conjuntos habitacionales de OSM por el nombre (36 en Chile, 14 en Uruguay). `popular-CL.json` (1,1 MB) y `popular-UY.json` (438 KB) van con los datos de cada país. Falta, si el dueño quiere, una lista de conjuntos conocidos de Santiago y Montevideo como la del conurbano.

**Brasil, Perú, Paraguay y Bolivia (2026-12-07, pedido del dueño):** Brasil con las Favelas e Comunidades Urbanas del Censo 2022 del IBGE (12.348, un paquete por sector como el resto de sus datos). Perú, Paraguay y Bolivia no tienen contornos oficiales abiertos: van solo con OSM (71, 134 y 19), que es poco; para completarlos hay que pedir el dato (COFOPRI o el MVCS en Perú, MUVH o TECHO en Paraguay, el Ministerio de Obras Públicas, Servicios y Vivienda en Bolivia). Además, el mapa lee el paquete del país que se mira **sin guardarlo** (aviso del dueño: guardarlo dejaba ese país como bajado a medias).

## Etapas propuestas

Horas aproximadas por etapa (incluye herramienta de construcción en `tools/country-data`, paquete, capa de mapa, ficha, textos en es/en, créditos en `docs/FUENTES-DE-DATOS.md`, pruebas; la e2e queda para el final del lote).

| Etapa | Qué | Horas | Pedidos formales |
|---|---|---|---|
| 0 | **CABA por barrio y comuna** (BA Data, CC BY). Incluye la capa genérica de coropleta (leyenda, filtro por tipo, año, aviso, ficha, fuente y fecha), la agregación sin coordenadas, el umbral «menos de 5», el paquete sin conexión y los créditos. Pendiente: población para barrios (Censo 2010 de BA Data, o buscar 2022) | 14 a 18 | Ninguno |
| 1 | **Argentina por departamento con SNIC** (CC BY 4.0, ya trae tasas): cruzar los 557 departamentos de SNIC con los 529 de Georef, agrupar los tipos, avisos de no comparar provincias | 8 a 10 | Ninguno. Opcional: preguntar al Ministerio de Seguridad qué población usa la tasa |
| 2 | **Uruguay** por departamento, seccional y barrio de Montevideo (Licencia de Datos Abiertos - Uruguay): agregar el CSV de 383 MB en el build, simplificar el KML de 23 MB, buscar los barrios de Montevideo con licencia | 8 a 10 | Ninguno (puede hacer falta el límite de barrios de la Intendencia de Montevideo) |
| 3 | **Brasil, RJ** por municipio y por CISP (ISP-RJ, sin licencia declarada → CC BY) y, si el Excel del Anuario del Fórum lo permite, **UF** y regiones | 6 a 8 (RJ) + 3 a 4 (UF) | **SINESP/MJSP** (Lei de Acesso à Informação, Fala.BR): enlace de descarga y licencia. Geometría de CISP: ISP-RJ |
| 4 | **Chile por comuna con CEAD** | 8 a 10 una vez que haya archivo | **CEAD** (`spd-cead@minsegpublica.gob.cl`): CSV o API de casos policiales por comuna y licencia. Alternativa mientras tanto: ENUSC 2024 SAE del INE (CC BY-SA 4.0), 3 a 4 h, solo si el dueño acepta el share-alike |
| 5 | **Perú** por provincia o distrito desde el anexo del INEI (Excel, parseo frágil, tablas anuales) | 10 a 14 | MININTER e INEI (CSV por distrito y licencia) |
| 6 | **Paraguay, Bolivia** | — | Ministerio Público de Paraguay (Dirección de Transparencia); Ministerio de Gobierno / ONSC de Bolivia. Sin datos, sin capa |
| 7 | Revisión de fuentes provinciales (Santa Fe, Córdoba, Mendoza, PBA) y de SSP-SP, si el dueño quiere más detalle que SNIC | 4 a 6 de búsqueda | Pedidos por acceso a la información de cada provincia |

Total sin los pedidos: unas 60 a 80 h. Las etapas 0 a 3 se pueden hacer ya y cubren Argentina, Uruguay y parte de Brasil.

## No encontrado y qué se intentó

- **CEAD (Chile):** `cead.spd.gov.cl` sin conexión; `cead.minsegpublica.gob.cl` 403 (Azure Application Gateway). Se buscó en datos.gob.cl, INE y la web. Sin archivo ni API verificados.
- **SINESP (Brasil):** `gov.br` 403, `dados.mj.gov.br` no resuelve, `dados.gov.br` pide token (401). Sin enlaces a archivos.
- **SSP-SP:** `www.ssp.sp.gov.br/estatistica/...` sin respuesta.
- **Perú:** CSV de SIDPOL por distrito, DATACRIM, observatorio del Ministerio Público y del MININTER: sin respuesta o sin hallazgo. `datosabiertos.gob.pe` no es CKAN abierta y tiene WAF; con `WebFetch` a `gob.pe` respondió 418 (se usó el agente simple de VikArg con `curl`, sin saltear nada).
- **Paraguay, Bolivia:** sin datos abiertos hallados.
- **Provincias argentinas:** PBA, Santa Fe, Córdoba, Mendoza, Rosario, Salta, Neuquén, Tucumán: sin API ni datasets hallados.
- **Barrios de Montevideo (geometría), límites de CISP (RJ), geometrías de Chile, Perú y Brasil, y población de censos de cada país:** pendientes de verificar.
- **Hojas del anexo del INEI y del Excel del Fórum Brasileiro:** no se abrieron.

## Contradicciones entre fuentes

- **INE de Chile:** CC BY-SA 4.0 en `https://www.ine.gob.cl/terminos-de-uso-y-licencia-de-datos-abiertos` (leída 2026-12-06) contra `cc-nc` en `https://datos.gob.cl` (ficha `estadisticas-policiales`, 2021-10-07). Se toma como vigente la del sitio del INE, que es más nueva.
- **SNIC:** la búsqueda web decía «2014-2021», pero el archivo actual del servidor llega a 2025 (36.300 filas de ese año, descargado 2026-12-06). Vale el archivo.
- **Georef (529 departamentos) contra SNIC (557):** falta cruzarlos (CABA en comunas, departamentos nuevos).

## Fuentes (consultadas el 2026-12-06)

- BA Data, Delitos: `https://data.buenosaires.gob.ar/dataset/delitos`; archivos en `https://cdn.buenosaires.gob.ar/datosabiertos/datasets/ministerio-de-justicia-y-seguridad/delitos/`.
- BA Data, Barrios y Comunas: `https://data.buenosaires.gob.ar/dataset/barrios`, `https://data.buenosaires.gob.ar/dataset/comunas`.
- datos.gob.ar, SNIC: `https://datos.gob.ar/api/3/action/package_search?q=snic`; archivos en `https://cloud-snic.minseg.gob.ar/Bases/SNIC/`; portal `https://estadisticascriminales.minseg.gob.ar/`.
- datos.gob.ar, Georef: `https://apis.datos.gob.ar/georef/api/departamentos.geojson`; IGN `http://www.ign.gob.ar/descargas/geodatos/SHAPES/ign_pais.zip`.
- datos.estadistica.ec.gba.gob.ar (PBA): `https://datos.estadistica.ec.gba.gob.ar/dataset?groups=sociedad-delito-y-seguridad-publica` (solo vista en la búsqueda).
- CEAD (sin acceso): `https://cead.spd.gov.cl/`, `https://cead.minsegpublica.gob.cl/`; ficha `https://www.chileatiende.gob.cl/fichas/114579-centro-de-estudios-y-analisis-del-delito-cead`.
- datos.gob.cl: `https://datos.gob.cl/api/3/action/package_search?q=casos+policiales`.
- INE de Chile: `https://www.ine.gob.cl/estadisticas-por-tema/sociedad-y-condiciones-de-vida/estadisticas-policiales-y-judiciales`, `https://www.ine.gob.cl/estadisticas-experimentales/seguridad-ciudadana`, noticia del 2026-01-21 (ENUSC 2024 SAE), `https://www.ine.gob.cl/terminos-de-uso-y-licencia-de-datos-abiertos`. BCN: `https://www.bcn.cl/siit/mapas_vectoriales`.
- Uruguay: `https://catalogodatos.gub.uy/dataset/ministerio-del-interior-delitos_denunciados_en_el_uruguay`, `https://catalogodatos.gub.uy/dataset/tic-ministerio-del-interior-seccionales-policiales`, licencia de datos abiertos de Uruguay (PDF de AGESIC, URL arriba).
- ISP-RJ: `https://www.ispdados.rj.gov.br/estatistica.html` y `https://www.ispdados.rj.gov.br/Arquivos/`.
- Brasil, Ministerio de Justicia: `https://www.gov.br/mj/pt-br/acesso-a-informacao/dados-abertos/ocorrencias-criminais-sinesp`; Fórum Brasileiro: `https://forumseguranca.org.br/anuario-brasileiro-seguranca-publica/`.
- Perú: `https://www.inei.gob.pe/media/MenuRecursivo/publicaciones_digitales/Est/Lib2002/Anexos.xlsx`, `https://www.datosabiertos.gob.pe/`, reportes MININTER vía `https://cdn.www.gob.pe/`.
- Paraguay: `https://www.datos.gov.py/`; prensa sobre la plataforma del Ministerio Público.
- Bolivia: prensa (eju.tv) y PDF citados por el buscador, sin fuente oficial abierta.

Fin del informe. Para volúmenes grandes (por ejemplo el CSV de 383 MB de Uruguay) usar `tools/country-data/build.mjs` y no bajar a mano.
