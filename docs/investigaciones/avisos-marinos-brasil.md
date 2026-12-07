# Avisos marinos de la Marinha do Brasil: ¿se pueden mostrar en el mapa?

Fecha de consulta: 2026-12-07. Investigación, nada implementado.

## Resumen

La Marinha do Brasil, por el Centro de Hidrografia da Marinha (CHM), publica avisos de mal tiempo (Avisos de Mau Tempo) y de ressaca para la METAREA V. Eso está confirmado. No encontré ningún feed ni API abierta (RSS, XML, JSON, KML, WMS, CAP). Además, el sitio marinha.mil.br está detrás de un desafío de Cloudflare, así que desde este servidor no se pudo bajar ninguna muestra. No se lo salteó.

## Fuentes revisadas

### 1. CHM, Avisos de Mau Tempo (METAREA V)

- URL: https://www.marinha.mil.br/chm/dados-do-smm-avisos-de-mau-tempo/avisos-de-mau-tempo
- Acceso desde este servidor: `curl -4` devuelve HTTP 403, con `cf-mitigated: challenge`, `server: cloudflare` y la página «Just a moment...». También dan 403 `/chm`, `/chm/robots.txt`, `/robots.txt` y las páginas de ressaca y del boletín. Es protección anti-bot: no se saltea. Por eso no pude leer `robots.txt`.
- Lectura por WebFetch (fuera de curl): sirvió solo la parte inicial de la página. Dice «Avisos de mau tempo - METAREA V», trae un SVG (alt «Mapa do Brasil, Amazônia Azul e METAREA V») con las zonas A, B, C, D, E, F, G, H, N y S, y un enlace a «Previsão Local». Figura «Publicado em 24/07/2022» y «Atualizado em 06/12/2026 - 21:20». La página pesa unos 620 mil caracteres, casi todos menús y SVG. **No llegué a ver el listado de avisos**, así que no tengo una muestra literal del texto.
- Estructura según el buscador (resumen del buscador, sin confirmar con la página): cada aviso trae «AVISO NR 418/2026», el tipo (vento forte, mar grosso), hora Zulu de emisión, el área y la validez. Ejemplo citado: «ÁREA OCEÂNICA ENTRE 34S053W, 36S048W, 31S043W E 29S049W A PARTIR DE 270000Z». O sea que, al menos en las áreas oceánicas, el texto trae vértices de coordenadas, y en las costeras (Alfa a Hotel) el área se nombra por letra.
- Áreas: costeras ALFA a HOTEL (A a H) y oceánicas NOVEMBER y SIERRA. El SVG usa unidades de dibujo, no coordenadas geográficas. La definición de cada letra (límites en lat/lon) hay que sacarla de documentos de la propia Marinha o de la OMM; no la encontré en abierto (ver «No encontrado»).
- Criterios de emisión (buscador, sin confirmar con la fuente): viento de fuerza Beaufort 7 o más, olas de 3 m o más en costa y de 4 m o más en océano, visibilidad menor a 1 km.
- Frecuencia: no declarada. La página se actualiza varias veces por día.
- Licencia: **no encontré declaración de licencia ni de «todos os direitos reservados» en la parte leída**. Hay un enlace de menú a «Termo Público de Cessão de Direito de Uso» (CHM); no pude leer su texto. El buscador indica que, en una página de cadastro del CHM (`/chm/node/90059`, que da 403), se pide aceptar ese término, con confidencialidad y prohibición de reproducir o redistribuir sin autorización. Es otro producto (publicaciones náuticas con acceso registrado), no necesariamente los avisos. Un documento viejo de la DHN dice que las reproducciones, aun parciales, requieren autorización expresa de la DHN; también es sobre cartografía.
- Para avisos pasados: se piden por la ouvidoria del CHM, indicando área y período.

### 2. CHM, mapas interactivos (octubre de 2026)

- Fuente: https://www.sociedademilitar.com.br/2026/10/centro-de-hidrografia-da-marinha-lanca-mapas-interativos-no-brasil-para-reforcar-a-seguranca-maritima-alertas-mau-tempo-alcancam-29-localidades-e-antecipam-riscos-por-ate-cinco-dias-elz.html (nota del 26/10/2026, medio; el CHM los anunció el 15/10/2026).
- Son mapas gráficos de los Avisos de Mau Tempo y del boletín METEOROMARINHA (24 y 48 h): viento fuerte, oleaje alto, ressaca y baja visibilidad, con símbolos y colores y distinguiendo lo vigente de lo futuro. También una «Previsão Local» a 5 días para 29 localidades.
- La nota no menciona descarga, API ni formato. La visualización en cartas electrónicas (S-100 / S-412) se prevé para 2029. Confianza: sin confirmar (un solo medio). Es una señal de que la Marinha ya tiene los polígonos digitalizados, lo que vuelve razonable un pedido formal.
- Páginas relacionadas (todas del mismo sitio con Cloudflare): `/chm/dados-do-smm-meteoromarinha/previsao-24-horas` y `/previsao-48-horas`. Por WebFetch, la de 24 h es HTML con un SVG de mapa (coordenadas en píxeles, marcadores de ciudades) sin enlaces visibles a KML, JSON, GeoJSON, SHP ni RSS. Actualizada el 06/12/2026 23:25.

### 3. Avisos de ressaca

- Misma familia de páginas del CHM (`/chm/dados-do-smm-aviso-de-ressaca`, que da 403 por curl; la URL exacta la inferí del patrón, no la pude abrir). Misma situación: Cloudflare y sin feed conocido. No pude leer ni una muestra.

### 4. WMO, METAREA V y distribución GMDSS

- URL: https://community.wmo.int/en/global-maritime-distress-and-safety-system-services-gmdss/metarea-5 (actualizada el 19/10/2026).
- Dato oficial (OMM): servicio emisor Brasil; cobertura «Atlantic waters west of 20°W from 35°50'S to 7°N», que se angosta en las franjas costeras hasta la frontera Uruguay/Brasil a 33°45'S y Guyana/Brasil a 4°30'N. Región satelital AORE.
- La página lista los medios de difusión (DSC, NAVTEX, facsímil, HF-NBDP, SafetyNET) como PDF en SharePoint de la OMM. No trae ningún feed de los textos.
- Difusión por SafetyNET (Inmarsat/Iridium EGC): se recibe con equipo marino, no es un servicio web. Documentos de la OIH (IHO) de autoevaluación de NAVAREA V indican que Brasil está estudiando estaciones NAVTEX (sin confirmar la situación actual) y que los avisos costeros salen por SafetyNET. El CHM los difunde además por radiotelefonía desde Río (PWZ33) y por internet en portugués e inglés.
- Alternativa a explorar: los textos de SafetyNET los reenvían terceros (por ejemplo servicios de meteorología marina), pero cada uno tiene sus propios términos y no los revisé. No hay API oficial de la OMM para los textos: `api.met.wmo.int` y `worldwarning.wmo.int` no respondieron desde este servidor (un intento cada uno).

### 5. INMET: ¿replica los avisos marinos?

- URL probada: https://apiprevmet3.inmet.gov.br/avisos/ativos (200, JSON, sin clave, 256 KB, consulta 2026-12-07).
- Estructura: `{hoje:[...], futuro:[...]}`; cada aviso trae `codigo` (CAP: `urn:oid:2.49.0.0.76.0.2026.28830.1`), `data_inicio`, `hora_inicio`, `data_fim`, `hora_fim`, `poligono` (GeoJSON como texto), `municipios` y más. Había 2 avisos de hoy y 1 de mañana, de «Tempestade».
- No encontré avisos marítimos en la muestra: ninguna coincidencia con ressaca, ondas, marítimo, costeiro ni oceânico. Los polígonos son de tormenta sobre municipios, no la METAREA V. **No hay evidencia de que INMET replique los de la Marinha.** Una sola muestra del día: conviene repetir en un día con temporal costero antes de descartarlo del todo.
- La web de INMET (portal.inmet.gov.br) respondió 500 en robots.txt; `alertas2.inmet.gov.br` no respondió. Licencia de los avisos: no revisada aquí.

## Comparación con el aviso marino de INUMET

| | INUMET (Uruguay) | Marinha do Brasil (CHM) |
|---|---|---|
| Acceso | Ya integrado | Cloudflare en marinha.mil.br; sin feed conocido |
| Formato | Estructurado, ya mostrado | HTML y texto en mayúsculas por área; mapas con SVG propio |
| Geometría | Ya resuelta en la app | Letras Alfa a Hotel (hay que definirlas) y, en oceánicas, vértices en el texto |
| Licencia | Ya resuelta en el proyecto | Sin declaración encontrada; hay un «Termo de Cessão de Direito de Uso» sin leer |

## Qué haría falta para usarlo

1. Una vía de acceso permitida: pedido formal o permiso del CHM, ya que el sitio tiene Cloudflare.
2. Parseo del texto de los avisos (número, tipo, hora Zulu, validez, área).
3. Polígonos de las áreas Alfa a Hotel, November y Sierra (límites oficiales de la METAREA V y sus subáreas, con lat/lon). Las oceánicas con vértices en el texto se pueden dibujar directo.
4. Mapear tipo de aviso a nivel de color en la capa de alertas informativas.

## No encontrado

- Listado real de avisos y muestra literal (Cloudflare en curl; WebFetch trajo solo menús y el SVG).
- Definición en coordenadas de las subáreas A a H.
- RSS, XML, JSON, KML, WMS ni API del CHM.
- Texto del «Termo Público de Cessão de Direito de Uso» y cualquier licencia de datos abiertos del CHM. No lo vi en el portal de datos abiertos de Brasil, que no consulté.
- Réplica de INMET (alerta-as/CAP) de los avisos de la Marinha.
- Contradicciones entre fuentes: ninguna. Lo del buscador sobre estructura y umbrales no está contrastado con la página.

## Conclusión y recomendación

El dato existe y es oficial, pero hoy no es abierto en forma máquina-legible: sin feed, con Cloudflare y con términos de uso del CHM no leídos. Bajo la regla del proyecto (sin licencia declarada = CC BY con crédito), el contenido de los avisos como tal se podría mostrar con crédito, pero no hay forma permitida de bajarlo automáticamente. Recomiendo:

1. No implementar scraping.
2. Enviar un pedido formal a la ouvidoria del CHM / DHN (Marinha do Brasil) pidiendo: (a) un feed o archivo periódico (texto, KML, GeoJSON o CAP) de Avisos de Mau Tempo y de Ressaca de la METAREA V; (b) la definición geográfica de las áreas Alfa a Hotel, November y Sierra; (c) confirmación expresa de que se pueden mostrar con crédito en una app gratuita, sin publicidad y sin fines comerciales. Se puede mencionar que el CHM ya anunció mapas digitales (octubre de 2026) y el estándar S-412.
3. Consultar a INMET si piensa sumar los avisos marítimos a su API de avisos (hoy sin avisos marinos en la muestra).
4. Mientras tanto, para el sur de Brasil, mantener la capa de oleaje de Open-Meteo Marine, que ya cubre la costa brasileña.

El pedido debe salir de contacto.vikarg@gmail.com.
