# Radio AM/FM con el sintonizador del teléfono

Análisis del 2026-12-03 (punto 12 de `docs/PENDIENTES.md`).

**Decisión del dueño (2026-12-03): se hicieron A y B dentro de la app. C (SDR) queda como proyecto de investigación a futuro, para cuando el dueño lo traiga.**

- **A, «Abrir la radio del teléfono»:** `PhoneRadioPlugin.java` busca y abre la app de radio de la marca. La lista de paquetes también tiene que estar en el bloque `<queries>` del manifiesto. Debajo de la lista, la web muestra el botón y «sintonizá FM X (emisora más cercana con FM)». Si es la APK y no encuentra ninguna app de radio, explica que el teléfono no trae radio o no deja usarla; en la web y en el iPhone no muestra nada. Falta probarlo en un teléfono que tenga la app de radio: en el edge 30 neo solo se ve el texto de que no hay radio.
- **B, «Escuchar por internet»:** en vez de un enlace, se reproduce dentro de la app. Cada emisora de Argentina con transmisión tiene un botón ▶ que la reproduce con `<audio>`, una sola a la vez. Se corta al salir de la pantalla, no se ofrece sin conexión y lleva el crédito visible. La tabla de URLs está en `app/src/modules/emergency/radioListen.ts`, con la fuente en `docs/FUENTES-DE-DATOS.md`. Después se sumaron Uruguay, Paraguay y Chile (detalle por país en `docs/FUENTES-DE-DATOS.md`).

**Objetivo:** en Emergencia → Radio (`app/src/modules/emergency/RadioPage.tsx`), junto a la emisora de Radio Nacional más cercana (`nearestRadio` en `./data`), poner un botón «Escuchar» que sintonice esa frecuencia con el receptor FM/AM del teléfono, en los teléfonos que lo tengan.

**Fuentes:** la investigación web la hizo el agente vikarg-investigador el 2026-12-03. Sus notas de trabajo quedaron fuera del repositorio. La revisión del teléfono la hice yo por adb el mismo día, solo con consultas de lectura y sin instalar nada. En cada dato va la confianza: alta, media o baja.

## Conclusión

**Una app común (APK o Google Play) no puede sintonizar el chip FM del teléfono.** No hay manera soportada de hacerlo. Android no tiene una API pública. Las APIs de cada marca exigen ser app de sistema, tener la firma del fabricante o ser socio de Samsung. El único ejemplo masivo de acceso de terceros, NextRadio, se terminó en 2018-2019. Por eso **«Escuchar Radio Nacional en 870 AM con el receptor del teléfono» no se puede hacer**, ni siquiera en el teléfono de prueba.

Lo que sí se puede hacer, de menor a mayor costo:

1. Abrir la app de radio del fabricante (sin pasarle la frecuencia) y mostrar la frecuencia bien grande para sintonizarla a mano.
2. Ofrecer el streaming de Radio Nacional, solo con red y como opción aparte.
3. Usar un receptor SDR por USB-OTG, como opción avanzada.

## 1. Qué teléfonos tienen receptor

- **La radio FM está en extinción en Android.** En 2025 solo Motorola (gama de entrada: moto e15, g05, g15, g35) y algo de Xiaomi la seguían trayendo. Samsung ya no la trae y los moto g 2025 la empiezan a sacar. Es una mirada del mercado español, sin datos propios de Argentina. Confianza media. Fuente: [Xataka Android, 2025-04-29](https://www.xatakandroid.com/conectividad/radio-fm-especie-casi-extinta-android-xiaomi-dos-excepciones-actualidad). Ver también [BGR](https://www.bgr.com/2241091/why-did-smartphone-brands-stop-making-phones-with-fm-radio-support/).
- **Motorola vende en Argentina los moto g15, g05 y e15**, que traen FM ([ITSitio](https://www.itsitio.com/ar/dispositivos/motorola-presenta-en-argentina-los-nuevos-moto-g15-moto-g05-y-moto-e15/)). El moto g (2026) y el moto g play (2026) figuran con FM y con conector de 3,5 mm ([Kalvo](https://en.kalvo.com/motorola-moto-g-2026-192497.html)). Confianza media.
- **AM:** ningún teléfono actual trae AM. Las emisoras de Radio Nacional que solo transmiten en AM, como LRA1 en 870 kHz, no se pueden escuchar con el receptor de ningún teléfono.
- **Antena:** el cable de los auriculares hace de antena. No encontramos teléfonos modernos con antena interna. Tampoco hay evidencia de que un adaptador de USB-C a 3,5 mm sirva como antena (sin confirmar). Si el teléfono no tiene conector de 3,5 mm, en la práctica no tiene radio.

### El Motorola edge 30 neo del dueño

Es el modelo XT2245, con Android 14 y Snapdragon 695 (`SM6375`, plataforma `holi`). Revisado por adb el 2026-12-03:

- **Tiene restos del FM de Qualcomm**, el que viene en el mismo chip del Wi-Fi y el Bluetooth: `qcom.fmradio.jar`, `fm_helium.so`, `libqcomfm_jni.so`, `vendor.qti.hardware.fm@1.0.so` y `motorola.hardware.fmradio@1.0.so`. También tiene el servicio de sistema `com.motorola.android.fmradio`, que no tiene pantalla (`/system_ext/app/FMRadioService`).
- **No tiene la app de radio** que usaría la persona (`com.motorola.fmplayer`), ni instalada ni desinstalada. Tampoco tiene conector de 3,5 mm. Las fichas técnicas dicen «sin FM» ([EE](https://deviceguides.ee.co.uk/motorola/edge-30-neo-android-12-0/specifications/), [Smartprix](https://us.smartprix.com/mobiles/motorola-moto-edge-30-neo-ppd1qc69odg3), [Kalvo](https://en.kalvo.com/motorola-edge-30-neo-2197.html), [Kimovil](https://www.kimovil.com/en/where-to-buy-motorola-edge-30-neo-global-8gb-256gb)). Confianza alta. **No sirve para probar la radio:** haría falta un moto g o e con conector de auriculares.
- El servicio declara el permiso `com.motorola.android.permission.USEFMRADIO` con `prot=signature|privileged`. Una app nuestra no puede obtenerlo. Además, la biblioteca `qcom.fmradio` no se ofrece a las apps comunes: no figura en `pm list libraries`.

## 2. ¿Puede usarlo una app de terceros?

| Vía | Qué exige | ¿Nos sirve? |
|---|---|---|
| AOSP: `RadioManager` y el Broadcast Radio HAL | Permiso `ACCESS_BROADCAST_RADIO` (el viejo era `ACCESS_FM_RADIO`), de tipo `signature\|privileged`. El manifiesto dice «not a third-party API (intended for system apps)». Está pensado para Android Automotive. Confianza alta. Fuentes: [manifiesto de frameworks/base](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/res/AndroidManifest.xml), [documentación de Automotive](https://source.android.com/docs/automotive/broadcast-radio) | No |
| Qualcomm (`qcom.fmradio`, `/dev/radio0`, app `com.caf.fmradio`) | `sharedUserId=android.uid.system`. Su acción `com.caf.fmradio.FMRADIO_ACTIVITY` no recibe la frecuencia. Fuente: [manifiesto de LineageOS](https://raw.githubusercontent.com/LineageOS/android_hardware_qcom_fm/lineage-17.0/fmapp2/AndroidManifest.xml) | No |
| MediaTek (`com.android.fmradio`, `/dev/fm` con ioctl propios) | Permisos de sistema. Confianza media-alta ([bayton](https://sysapps.bayton.org/packages/com.android.fmradio)) | No |
| Samsung Galaxy FM Radio SDK | Hay que ser socio de Samsung. Además, Samsung ya casi no hace teléfonos con FM. Fuente: [Samsung Developers](https://developer.samsung.com/galaxy-fm-radio/overview.html) | No (en la práctica) |
| Motorola (`com.motorola.fmplayer` con el servicio `com.motorola.android.fmradio`) | El permiso `USEFMRADIO`, de tipo `signature\|privileged` (verificado en el teléfono). No hay ninguna acción documentada que reciba la frecuencia. Habría que descompilar el APK para buscar una no documentada, y sería frágil. | No |
| Xiaomi (`com.miui.fm`) y la app FM de AOSP | No tienen acciones documentadas con frecuencia. | Solo para abrir la app |

**Apps que lo lograron:**

- **NextRadio** tenía un acuerdo de la industria (Sprint y NAB) con los fabricantes para que el chip quedara habilitado. Cortó en 2018-2019 y la app quedó abandonada ([Droid Life, 2019-01-07](https://www.droid-life.com/2019/01/07/so-much-for-those-fm-chips-in-your-phones-nextradio-shuts-down-live-streams/), [Radio World](https://www.radioworld.com/news-and-business/nextradio-outcome-leaves-a-void)).
- **Spirit1 y Spirit2** (de Mike Reid) y **RFM Radio** ([código](https://github.com/vladislav805/RFM-Radio)) piden root o una ROM modificada.
- **RevampedFMRadio** ([código](https://www.github.com/iusmac/RevampedFMRadio)) se compila dentro de la ROM.
- No encontramos ninguna app de Play que use el chip en Android 13-15 sin modificar.

## 3. Cómo detectar si el teléfono tiene receptor

- No hay una señal oficial: no encontramos que los teléfonos declaren una «feature» de FM, y `/dev/radio0` no se puede leer desde una app común.
- Lo práctico es **buscar si está instalada una app de radio conocida**, con `getLaunchIntentForPackage` y los paquetes declarados en `<queries>` del manifiesto (desde Android 11 hace falta para verlos). Paquetes vistos: `com.motorola.fmplayer`, `com.android.fmradio`, `com.caf.fmradio`, `com.hmdglobal.app.fmradio`, `com.android.mmifm` y `com.miui.fm`. Es una heurística: la lista es incompleta y hay que confirmar cada paquete en un teléfono real.
- En el edge 30 neo la búsqueda no encontraría nada (no tiene la app), así que el botón no aparecería, y está bien que no aparezca.
- Para escuchar hace falta enchufar los auriculares con cable, que hacen de antena. Lo avisa la app del fabricante.

## 4. Alternativas

### a) Abrir la app de radio del teléfono (sin la frecuencia)

- Agrega un plugin nativo chico: «¿qué app de radio hay?» y «abrila». El botón «Abrir la radio del teléfono» aparece solo si encuentra una.
- Al lado del botón se muestra la frecuencia en grande («Sintonizá 95,7 FM»), que ya está en la tarjeta. Así se puede sintonizar a mano.
- Solo sirve para FM, y solo en los teléfonos que tienen la app. Sin red funciona.

### b) Receptor SDR por USB-OTG (RTL-SDR)

- **Equipo:** un RTL-SDR Blog V4 (unos USD 40) con un adaptador OTG y una antena de alambre. El V4 recibe AM de onda media sin conversor ([rtl-sdr.com](https://www.rtl-sdr.com/v4/)). Sirve para AM, FM, la banda aérea, la marina y VHF/UHF.
- **Driver:** «SDR driver» `marto.rtl_tcp_andro`, de Martin Marinov, con licencia **GPL-2.0+** ([GitHub](https://github.com/martinmarinov/rtl_tcp_andro-), [F-Droid](https://f-droid.org/en/packages/marto.rtl_tcp_andro/)). Se instala aparte y se le pide la señal con un Intent `iqsrc://...`; devuelve las muestras (IQ) por un socket TCP local. Lo usan SDR Touch, RF Analyzer y welle.io.
- **Licencia:** si la app **habla con el driver instalado aparte** (Intent y socket), no enlaza código GPL y la licencia doble queda a salvo. **Meter `librtlsdr` dentro de la APK obligaría a usar GPL**, y eso choca con el acuerdo de `CONTRIBUTING.md`. Conviene que lo confirme un abogado.
- Del lado nuestro habría que hacer la demodulación de FM y AM y la reproducción, en Kotlin. Son algoritmos conocidos: diezmado, discriminador, de-énfasis y AudioTrack.
- **Sin medir:** el consumo de batería (el dongle gasta bastante) y el tamaño.
- Es para personas con interés técnico, no para el público general.

### c) Streaming de Radio Nacional (solo con red)

- El reproductor oficial carga `https://sa.mp3.icecast.magma.edge-access.net/sc_rad1` (LRA1, 870 AM). Respondió 200, `audio/mpeg` a ~75 kbps el 2026-12-03. Otros: `sc_rad2` (LRA2), `sc_rad5` (LRA5), `sc_rad7` (LRA7), `sc_rad72` (LRA25) y `sc_rad39` (Nacional Rock). Páginas del reproductor: `https://www.radionacional.com.ar/reproductor/reproductor_lraN_n.php` ([ejemplo](https://www.radionacional.com.ar/reproductor/reproductor_lra1_n20.php)).
- **Riesgos:**
  - el sitio no publica condiciones de uso;
  - el stream está en un CDN de terceros y puede cambiar sin aviso;
  - no hay una tabla oficial de qué emisora corresponde a cada `sc_radN`.
- Reproducir el audio adentro de la app es retransmitir contenido. Según nuestra política de datos, se haría con atribución o, mejor, **con autorización** (contacto del sitio: `comercial@radionacional.gov.ar`). La opción más barata y prolija es un **enlace al reproductor oficial**, que se abre en el navegador.
- No cumple la filosofía de «sin red», así que va **aparte y aclarado**: «Escuchar por internet».

## 5. Recomendación, costo y riesgos

| Opción | Costo estimado | Riesgos |
|---|---|---|
| **A. «Abrir la radio del teléfono»** con la frecuencia en grande. Plugin Capacitor con la lista de paquetes y `<queries>`, el botón solo si encuentra la app, y pruebas. | **4-6 h**, más la prueba en un moto g o e con conector de auriculares, que el dueño no tiene | Lista de paquetes incompleta. No pasa la frecuencia. Pocos teléfonos nuevos la traen. Para Play, declarar `<queries>` es aceptable (no es `QUERY_ALL_PACKAGES`). |
| **B. Enlace «Escuchar por internet»** al reproductor oficial de la emisora, cuando lo haya | **1-2 h**, más armar la tabla de emisoras con su reproductor (otras 2-3 h, a cargo del investigador) | Los enlaces pueden cambiar. Hace falta red. |
| B'. Reproductor propio dentro de la app con el stream | 6-10 h, más el pedido de autorización | Retransmisión sin permiso declarado, URLs de un CDN de terceros |
| **C. RTL-SDR por `iqsrc://`** (AM y FM sin red, con el equipo aparte) | **30-50 h**, más el equipo (~USD 40), sin contar la revisión legal | Licencia (no embeber GPL), batería, nicho, dependencia del driver de un tercero |

**Recomendación:**

- Si se quiere algo ya: **A y B juntas**, unas 8-10 h. Dan una respuesta honesta para cada teléfono:
  - si hay app de radio, abrirla y sintonizar a mano;
  - si no hay, el texto explica que «este teléfono no trae radio FM o no deja usarla desde otra app»;
  - con red, el enlace al reproductor de Radio Nacional.
- **C** queda como proyecto aparte, si al dueño le interesa la radio sin red con equipo propio. Encaja con la filosofía, pero es caro y de nicho.
- **Descartar** el acceso directo al chip, por cualquier camino.

## Lo que no se encontró o quedó sin confirmar

- Si alguna app de radio de marca (Motorola o Xiaomi) acepta una frecuencia por una acción no documentada. Habría que descompilarla.
- Datos del mercado argentino: qué porcentaje de los teléfonos vendidos trae FM.
- Si un adaptador de USB-C a 3,5 mm sirve como antena.
- El consumo y el tamaño del camino SDR.
- Radios FM externas por Bluetooth o USB: no se investigaron.
- En F-Droid, la versión del driver SDR aparece inconsistente (3.2 y 3.16).
