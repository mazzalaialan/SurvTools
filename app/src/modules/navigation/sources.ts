/**
 * Fuentes de Navegación con su licencia. Decisión de quien dirige (2026-11-14): sin licencia declarada se usa (citando y con la fecha del
 * dato) y con licencia no comercial o con derechos reservados se usa mientras la app sea gratuita y sin publicidad. Para una copia paga,
 * con publicidad o institucional (por ejemplo la de una escuela) se compila con `VITE_COMMERCIAL=1` y se apagan esas fuentes.
 */
export type SourceId = 'shn' | 'sohma' | 'ina' | 'tides' | 'open-meteo' | 'armada-cl' | 'inumet' | 'senamhi-bo' | 'ioc' | 'caru' | 'dinagua' | 'dmh-py' | 'ana-br' | 'pba-ciano' | 'mvd-playas' | 'aic-ciano' | 'uy-ambiente-ciano' | 'ima-sc-balneabilidade' | 'iat-pr-balneabilidade' | 'mvd-bandera-sanitaria' | 'infodengue' | 'cams' | 'ptwc' | 'swpc' | 'glofas' | 'openmeteo-air';
export type LicenseKind = 'open' | 'undeclared' | 'reserved' | 'non-commercial';

export interface NavSource {
  id: SourceId;
  name: string;
  /** Qué datos da dentro de Navegación. */
  provides: string;
  license: LicenseKind;
  /** Texto de la licencia o de su estado, como lo dice la fuente. */
  licenseText: string;
  url: string;
  /** Cita que corresponde mostrar. */
  cite: string;
}

export const NAV_SOURCES: NavSource[] = [
  {
    id: 'sohma',
    name: 'SOHMA — Tablas de mareas de Uruguay',
    provides: 'Alturas horarias de la marea oficial de Montevideo, Colonia, Punta del Este y La Paloma (pleamares y bajamares por interpolación)',
    license: 'undeclared',
    licenseText: 'Sin licencia ni términos declarados en la página ni en los PDF; se cita la fuente',
    url: 'https://sohma.armada.mil.uy/index.php/servicios/informacion-mareografica',
    cite: 'Servicio de Oceanografía, Hidrografía y Meteorología de la Armada (SOHMA), Armada Nacional de Uruguay: Tablas de mareas',
  },
  {
    id: 'shn',
    name: 'SHN — Pronóstico mareológico del Río de la Plata y tablas de marea',
    provides: 'Pleamares y bajamares oficiales corregidas por viento (La Plata, Buenos Aires, San Fernando y Punta Indio) y las tablas de marea de 48 puertos argentinos',
    license: 'reserved',
    licenseText: '© Todos los Derechos Reservados, Servicio de Hidrografía Naval; sin términos aparte ni anti-bot; se lee desde el servidor propio (sin CORS)',
    url: 'https://www.hidro.gob.ar/oceanografia/pronostico.asp',
    cite: 'Servicio de Hidrografía Naval (SHN), Armada Argentina: Pronóstico mareológico del Río de la Plata',
  },
  {
    id: 'ina',
    name: 'INA — Alerta Hidrológico',
    provides: 'Niveles de los ríos de Argentina y sus umbrales',
    license: 'undeclared',
    licenseText: 'Sin licencia declarada para la API (el sitio institucional es CC BY 4.0)',
    url: 'https://alerta.ina.gob.ar/',
    cite: 'Instituto Nacional del Agua (INA), Alerta Hidrológico; escalas de Prefectura Naval y Red Hidrológica Nacional',
  },
  {
    id: 'tides',
    name: 'Constantes armónicas TICON-4',
    provides: 'Mareas calculadas sin conexión',
    license: 'open',
    licenseText: 'CC BY 4.0 (uso comercial permitido, con cita)',
    url: 'https://doi.org/10.17882/109129',
    cite: 'Hart-Davis, Dettmering y Seitz (2025), TICON-4, SEANOE, doi 10.17882/109129; a través de la base abierta Neaps (MIT). Se modificó el formato.',
  },
  {
    id: 'open-meteo',
    name: 'Open-Meteo Marine',
    provides: 'Oleaje y viento previstos',
    license: 'non-commercial',
    licenseText: 'Datos CC BY 4.0; la API gratuita es solo para uso no comercial (para uso comercial hay un plan pago)',
    url: 'https://open-meteo.com/',
    cite: 'Open-Meteo.com; modelos de Météo-France, ECMWF, NOAA y DWD',
  },
  {
    id: 'armada-cl',
    name: 'Armada de Chile, Servicio Meteorológico',
    provides: 'Pronóstico marítimo por zonas de Chile',
    license: 'undeclared',
    licenseText: 'Sin licencia declarada; el servidor permite el acceso (robots.txt vacío, CORS abierto)',
    url: 'https://meteoarmada.directemar.cl/',
    cite: 'Servicio Meteorológico de la Armada de Chile (Directemar)',
  },
  {
    id: 'inumet',
    name: 'INUMET (Uruguay), aviso marino',
    provides: 'Aviso marino oficial del Río de la Plata y el río Uruguay',
    license: 'undeclared',
    licenseText: 'Sin licencia declarada en esa ruta (el portal de datos abiertos de INUMET usa la Licencia de Datos Abiertos de Uruguay, que permite uso comercial con cita); CORS abierto',
    url: 'https://www.inumet.gub.uy/',
    cite: 'Instituto Uruguayo de Meteorología (INUMET), aviso marino',
  },
  {
    id: 'senamhi-bo',
    name: 'SENAMHI Bolivia, reporte de niveles diarios',
    provides: 'Niveles de ríos y del lago Titicaca de Bolivia',
    license: 'reserved',
    licenseText: 'Derechos reservados, sin términos de uso (el enlace «Términos y condiciones» del sitio está vacío)',
    url: 'https://senamhi.gob.bo/hidrologia/rhidrologico',
    cite: 'Servicio Nacional de Meteorología e Hidrología (SENAMHI) de Bolivia, reporte de niveles diarios; ubicación de las estaciones: mapa de pronóstico del SENAMHI y OpenStreetMap (© OpenStreetMap contributors)',
  },
  {
    id: 'caru',
    name: 'CARU, alturas del río Uruguay',
    provides: 'Alturas de los puertos del río Uruguay (lado uruguayo y Salto Grande), leídas por el servidor',
    license: 'undeclared',
    licenseText: 'Sin licencia ni términos declarados; la página de alturas es pública (por HTTP, sin TLS, en un servidor aparte) y se lee desde el servidor propio',
    url: 'https://www.caru.org.uy/nuevositio/',
    cite: 'Comisión Administradora del Río Uruguay (CARU); datos de la Prefectura Naval Argentina, la Prefectura Nacional Naval (Uruguay) y la CTM',
  },
  {
    id: 'dinagua',
    name: 'DINAGUA, Observatorio Hidrológico (Uruguay)',
    provides: 'Niveles de ríos de Uruguay (Río Negro, Yí, Santa Lucía…), leídos por el servidor',
    license: 'undeclared',
    licenseText: 'Sin licencia ni términos declarados; es la API del visualizador público y se lee desde el servidor propio con retraso de unas horas',
    url: 'https://www.ambiente.gub.uy/dinagua-obh/',
    cite: 'Dirección Nacional de Aguas (DINAGUA), Ministerio de Ambiente de Uruguay; datos de DINAGUA, UTE, CTM y OSE',
  },
  {
    id: 'dmh-py',
    name: 'DMH, nivel de los ríos de Paraguay',
    provides: 'Niveles diarios de los ríos Paraguay, Paraná, Pilcomayo y Tebicuary, leídos por el servidor',
    license: 'undeclared',
    licenseText: 'Sin licencia ni términos declarados; la tabla es pública (sin CORS) y se lee desde el servidor propio',
    url: 'https://www.meteorologia.gov.py/nivel-rio/',
    cite: 'Dirección de Meteorología e Hidrología (DMH) de Paraguay, por convenio con la Armada, la ANNP, el MADES y el MOPC; ubicación aproximada: estaciones publicadas por YRATO (Itaipú) y OpenStreetMap (© OpenStreetMap contributors)',
  },
  {
    id: 'ana-br',
    name: 'ANA y SGB/CPRM, ríos de Brasil',
    provides: 'Niveles casi en tiempo real de los ríos Uruguai, Iguaçu y Paraná de frontera (telemetría de la ANA), con las cotas de atención, alerta e inundación del SGB/CPRM donde existen, leídos por el servidor',
    license: 'undeclared',
    licenseText: 'Sin licencia ni términos declarados (ni en el servicio de telemetría ni en el informe de las cotas, de diciembre de 2023): se usa con crédito, desde el servidor propio y pidiendo de a una estación con pausa',
    url: 'https://www.gov.br/ana/pt-br',
    cite: 'Agência Nacional de Águas e Saneamento Básico (ANA), telemetría hidrológica; cotas de referencia: Serviço Geológico do Brasil (SGB/CPRM), «Relatório de operação do Sistema de Alerta Hidrológico da Bacia do Rio Uruguai» (2023)',
  },
  {
    id: 'pba-ciano',
    name: 'Cianosemáforo de la Provincia de Buenos Aires',
    provides: 'Estado de las floraciones de cianobacterias en ~96 puntos de ríos, lagunas y la costa del Río de la Plata (verde, amarillo, naranja, rojo), con el texto del organismo tal cual, leído por el servidor',
    license: 'undeclared',
    licenseText: 'Sin licencia declarada: se usa con crédito, con la fecha del dato y el enlace al visor oficial',
    url: 'https://www.minfra.gba.gob.ar/visorciano/visorciano.html',
    cite: 'Subsecretaría de Recursos Hídricos, Autoridad del Agua, Ministerio de Infraestructura y Servicios Públicos de la Provincia de Buenos Aires: Cianosemáforo',
  },
  {
    id: 'mvd-playas',
    name: 'Intendencia de Montevideo, monitoreo de agua de playas',
    provides: 'Detección visual de cianobacterias en 22 puntos de las playas de Montevideo (estadío 0, 1 o 2), una vez por semana en temporada, leída por el servidor; ubicación de las playas: OpenStreetMap',
    license: 'open',
    licenseText: 'Licencia de Datos Abiertos de Uruguay (uso con atribución); el color es una equivalencia de VikArg, el texto es el del organismo',
    url: 'https://ckan.montevideo.gub.uy/dataset/monitoreo-de-agua-de-playas',
    cite: 'Intendencia de Montevideo, Unidad Calidad de Agua: Monitoreo de agua de playas (datos abiertos); ubicación: © OpenStreetMap contributors',
  },
  {
    id: 'aic-ciano',
    name: 'AIC, pronóstico de cianobacterias del embalse Ramos Mexía',
    provides: 'Pronóstico de alerta temprana por floraciones de cianobacterias (nivel 0 a 3, densidad y precauciones) en el embalse Ezequiel Ramos Mexía (Villa El Chocón), cada 2 a 5 días en primavera y verano, leído por el servidor',
    license: 'undeclared',
    licenseText: 'Sus términos permiten reproducirlo sin alterar el contenido, citando a la AIC y la fecha de emisión; el color es una equivalencia de VikArg con las palabras de la AIC (riesgo bajo, medio, alto)',
    url: 'https://www.aic.gob.ar/sitio/novedades-inicio',
    cite: 'Autoridad Interjurisdiccional de las Cuencas de los ríos Limay, Neuquén y Negro (AIC): Pronóstico de alerta temprana por floraciones de cianobacterias en el embalse Ramos Mexía',
  },
  {
    id: 'uy-ambiente-ciano',
    name: 'Ministerio de Ambiente de Uruguay, comunicados de cianobacterias',
    provides: 'Comunicados de floraciones de cianobacterias por cuerpo de agua (lagunas y embalses), de los últimos 30 días, leídos por el servidor; ubicación: OpenStreetMap',
    license: 'undeclared',
    licenseText: 'Sin licencia declarada: se usa con crédito y el enlace al comunicado; el comunicado no da un nivel: «presencia de floraciones» se muestra en naranja (equivalencia de VikArg)',
    url: 'https://www.gub.uy/ministerio-ambiente/comunicacion/comunicados',
    cite: 'Ministerio de Ambiente de Uruguay: comunicados; ubicación: © OpenStreetMap contributors',
  },
  {
    id: 'ima-sc-balneabilidade',
    name: 'IMA Santa Catarina, balneabilidade',
    provides: 'Condición de baño (PRÓPRIO o IMPRÓPRIO según la CONAMA 274/2000, E. coli) de ~260 puntos de playa de Santa Catarina, una vez por semana todo el año, leída por el servidor',
    license: 'undeclared',
    licenseText: 'Sin licencia declarada: se usa con crédito, con la fecha del informe y el texto del organismo',
    url: 'https://balneabilidade.ima.sc.gov.br/',
    cite: 'Instituto do Meio Ambiente de Santa Catarina (IMA): Balneabilidade',
  },
  {
    id: 'iat-pr-balneabilidade',
    name: 'IAT Paraná, balneabilidade',
    provides: 'Condición de baño (Próprio o Impróprio según la CONAMA 274/2000) de ~76 puntos del litoral de Paraná y del lago de Itaipú, una vez por semana en temporada (diciembre a febrero), leída por el servidor',
    license: 'undeclared',
    licenseText: 'Sin licencia declarada: se usa con crédito, con la fecha del boletín y el texto del organismo',
    url: 'https://www.iat.pr.gov.br/Pagina/Balneabilidade',
    cite: 'Instituto Água e Terra (IAT), Paraná: Balneabilidade',
  },
  {
    id: 'mvd-bandera-sanitaria',
    name: 'Intendencia de Montevideo, bandera sanitaria de playas',
    provides: 'Bandera sanitaria de las 19 playas habilitadas de Montevideo (por enterococos según el Decreto 226/25, o después de lluvias), con su causa y su vencimiento, leída por el servidor cada 6 horas',
    license: 'open',
    licenseText: 'El portal dice «licenciados bajo Creative Commons» sin aclarar cuál: se usa como CC BY, con crédito',
    url: 'https://montevideo.gub.uy/estado-de-playas-de-montevideo',
    cite: 'Intendencia de Montevideo: Estado de playas de Montevideo',
  },
  {
    id: 'infodengue',
    name: 'InfoDengue (Fiocruz/FGV)',
    provides: 'Nivel de alerta semanal (1 verde a 4 rojo) de dengue, chikungunya y zika por municipio de Rio Grande do Sul, Santa Catarina, Paraná y Mato Grosso do Sul, leído por el servidor cuando sale una corrida nueva del modelo; ubicación en la sede municipal (IBGE, Localidades 2022)',
    license: 'undeclared',
    licenseText: 'Sin licencia declarada para los datos (el código es GPL-3.0): se usa con crédito y con la semana del dato. Las sedes del IBGE son públicas, con crédito',
    url: 'https://info.dengue.mat.br/',
    cite: 'InfoDengue (Fiocruz/FGV), alertas por municipio; sedes municipales: IBGE',
  },
  {
    id: 'cams',
    name: 'CAMS (Copernicus Atmosphere Monitoring Service, ECMWF)',
    provides: 'Pronóstico del índice UV máximo del día (con nubes y a cielo despejado) y del ozono total en unidades Dobson para el Cono Sur, en la capa «Ozono y UV» del mapa del clima, bajado por el servidor dos veces por día',
    license: 'open',
    licenseText: 'CC BY 4.0 (catálogo del Atmosphere Data Store), con uso comercial permitido; se muestra el crédito de Copernicus',
    url: 'https://ads.atmosphere.copernicus.eu/datasets/cams-global-atmospheric-composition-forecasts',
    cite: 'Contiene información modificada del Copernicus Atmosphere Monitoring Service 2026',
  },
  {
    id: 'ptwc',
    name: 'PTWC — Centro de Alerta de Tsunamis del Pacífico (NOAA/NWS)',
    provides: 'Boletines de amenaza de tsunami para el Pacífico (países amenazados, altura de ola prevista y llegadas estimadas), leídos por el servidor cada 5 minutos para avisar a los lugares cerca de la costa de Chile, Perú, Ecuador y Colombia y para mostrar el boletín vigente en el mapa (con la capa de sismos)',
    license: 'open',
    licenseText: 'Producto del Gobierno de EE. UU. (dominio público); se cita la fuente. Son boletines para las autoridades nacionales: el aviso de la app es informativo, no oficial',
    url: 'https://www.tsunami.gov/',
    cite: 'NOAA/NWS Pacific Tsunami Warning Center (PTWC)',
  },
  {
    id: 'swpc',
    name: 'SWPC — Centro de Predicción del Clima Espacial (NOAA)',
    provides: 'Índice Kp observado y pronosticado y escalas G (tormenta geomagnética), S (radiación solar) y R (apagón de radio), que afectan el GPS y la radio HF; el servidor avisa con G3 o R3 o más',
    license: 'open',
    licenseText: 'Producto del Gobierno de EE. UU. (dominio público); se cita la fuente. El aviso de la app es informativo, no oficial',
    url: 'https://www.swpc.noaa.gov/',
    cite: 'NOAA Space Weather Prediction Center (SWPC)',
  },
  {
    id: 'glofas',
    name: 'GloFAS (Copernicus EMS) por Open-Meteo Flood',
    provides: 'Caudal pronosticado a 10 días (mediana del ensamble) del río más cercano a cada lugar con aviso, comparado por el servidor con la crecida de 5 y de 20 años calculada con la serie 2001-2025 del mismo modelo; avisa salvo donde hay una estación del INA o de la ANA con umbrales',
    license: 'non-commercial',
    licenseText: 'Datos CC BY 4.0 (Copernicus); la API gratuita de Open-Meteo es solo para uso no comercial: en una copia paga el servidor no la usa (COMMERCIAL=1)',
    url: 'https://open-meteo.com/en/docs/flood-api',
    cite: 'Open-Meteo.com; GloFAS, Copernicus Emergency Management Service (CEMS); umbrales: estimación propia',
  },
  {
    id: 'openmeteo-air',
    name: 'CAMS (Copernicus) por Open-Meteo Air Quality',
    provides: 'PM2.5, PM10 y polvo pronosticados a 4 días en cada lugar con aviso; el servidor avisa con aire insalubre (promedio de 24 horas desde 55,5 µg/m³, cortes de la EPA), que incluye el humo de los incendios',
    license: 'non-commercial',
    licenseText: 'Datos CC BY 4.0 (Copernicus); la API gratuita de Open-Meteo es solo para uso no comercial: en una copia paga el servidor no la usa (COMMERCIAL=1)',
    url: 'https://open-meteo.com/en/docs/air-quality-api',
    cite: 'Open-Meteo.com; Copernicus Atmosphere Monitoring Service (CAMS)',
  },
  {
    id: 'ioc',
    name: 'IOC Sea Level Station Monitoring Facility',
    provides: 'Nivel del mar medido casi en vivo (mareógrafos de Chile, Perú y Argentina), vía el servidor con una clave de API',
    license: 'non-commercial',
    licenseText: 'Prohíbe el uso comercial; hay que registrarse; datos sin control de calidad',
    url: 'https://www.ioc-sealevelmonitoring.org/',
    cite: 'Flanders Marine Institute (VLIZ); Intergovernmental Oceanographic Commission (IOC) (2026): Sea level station monitoring facility. doi 10.14284/482',
  },
];

/** ¿Es una copia comercial (paga, con publicidad o institucional)? Se decide al compilar. */
export const COMMERCIAL_BUILD: boolean = import.meta.env.VITE_COMMERCIAL === '1';

/** ¿Se puede usar esta fuente? En una copia comercial se apagan las de licencia no comercial. */
export function sourceEnabled(id: SourceId, commercial: boolean = COMMERCIAL_BUILD): boolean {
  const s = NAV_SOURCES.find((x) => x.id === id);
  return !!s && !(commercial && (s.license === 'non-commercial' || s.license === 'reserved'));
}

/** Las fuentes que se muestran en la lista de licencias de la pantalla (las apagadas no). */
export function visibleSources(commercial: boolean = COMMERCIAL_BUILD): NavSource[] {
  return NAV_SOURCES.filter((s) => sourceEnabled(s.id, commercial));
}
