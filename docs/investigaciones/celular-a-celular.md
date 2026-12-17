# Celular a celular sin señal

Análisis del 2026-12-03 (punto 13 de `docs/PENDIENTES.md`). **Solo análisis: no hay nada implementado.**

**Objetivo:** que un grupo de compañeros de ruta, sin red celular ni internet:

1. se mande mensajes de texto;
2. reciba avisos del grupo («a las 9 salimos para la cumbre»), también con la app cerrada o la pantalla apagada;
3. vea en el mapa offline la última ubicación de cada compañero, que se actualiza sola.

**Fuentes:** la investigación web la hizo el agente vikarg-investigador el 2026-12-03. Sus notas de trabajo quedaron fuera del repositorio. Cada dato lleva su confianza:

- **oficial:** documentación o código del dueño de la tecnología, leído ese día;
- **terceros:** blogs, foros, issues o paquetes de otros;
- **inferencia:** deducción nuestra;
- **sin verificar:** dato de memoria, o de una página que no se pudo abrir.

No se saltó ninguna protección: dos sitios respondieron 403 o mostraron un desafío anti-bot y se dejaron.

## Conclusión

- **Nearby Connections sirve para empezar.** Es gratis, no tiene clave y viene en los servicios de Google Play de casi todos los Android. Deja aceptar conexiones sin que nadie toque nada y la estrategia P2P_CLUSTER arma redes de muchos a muchos.
- **El alcance es corto.** Google dice «~100 m», pero es una cifra de diseño y no hay mediciones publicadas en el monte. Con el teléfono en el bolsillo y árboles en el medio hay que esperar bastante menos. Sirve dentro de un campamento, un refugio o un grupo que camina disperso, no entre dos grupos separados por una loma.
- **Lo de la app cerrada o la pantalla apagada se puede, pero no está garantizado.**
  - Hace falta un servicio en primer plano propio, con una notificación fija mientras el «modo grupo» está prendido.
  - También hay que pedir que la app quede fuera de la optimización de batería.
  - Hay reportes de que el descubrimiento se frena en Doze y de que algunas marcas (Xiaomi) cortan Bluetooth con la pantalla apagada.
  - Por eso el diseño tiene que funcionar igual cuando esto falla. Un aviso que no llegó en el momento llega cuando los teléfonos se vuelven a ver (guardar y reenviar).
- **iPhone queda afuera.** Nearby no existe para iPhone y no hay otra tecnología probada que una Android con iPhone sin hardware extra.
- **Para kilómetros, hace falta una radio LoRa (Meshtastic o MeshCore).** Ningún sistema de teléfono a teléfono da kilómetros. Es hardware extra, de unos US$25-60 por persona (sin verificar en Argentina). Meshtastic tiene licencia GPL-3.0, y eso pide una decisión del dueño o del abogado.
- **Recomendación:** primero una **prueba de campo** con un prototipo mínimo (etapa 0, ~14 h), antes de invertir en el resto. Si el alcance y el segundo plano andan en el Motorola y en un Samsung o un Xiaomi, se avanza por etapas: mensajes, avisos con la app cerrada, mapa y malla (~80-110 h). El formato de los mensajes se diseña desde el principio para que después pueda viajar también por LoRa.

## 1. Cómo funciona Nearby Connections

Biblioteca `com.google.android.gms:play-services-nearby`, versión **19.5.1 del 2026-09-28** (oficial, [notas de versión](https://developers.google.com/android/guides/releases)). Funciona sin internet: busca teléfonos cercanos que anuncian el mismo `serviceId`, los conecta y manda bytes, archivos o flujos de datos.

### Estrategias

Datos oficiales de [strategies](https://developers.google.com/nearby/connections/strategies):

| Estrategia | Forma | Ancho de banda | Para VikArg |
|---|---|---|---|
| **P2P_CLUSTER** | Muchos a muchos: cada uno se conecta con varios y acepta a varios | el menor | **La que sirve.** No depende de un teléfono central y permite la malla. Mensajes y posiciones pesan poco. |
| P2P_STAR | Uno a muchos: un centro y varios satélites | mayor | Si el centro (el guía) se aleja, se corta todo. |
| P2P_POINT_TO_POINT | Uno a uno | el mayor | Para pasar archivos grandes (un mapa, un recorrido), no para el grupo. |

### Medios

- Usa Bluetooth clásico, Bluetooth LE y Wi-Fi, y «sube» la conexión a un medio más rápido cuando puede, sin que la app haga nada (oficial, [anuncio de la versión 2.0](https://android-developers.googleblog.com/2017/07/announcing-nearby-connections-20-fully.html), 2017).
- La documentación actual **no dice** qué medio usa cada estrategia ni cuándo cambia. Un proyecto de terceros dice que descubre por BLE y pasa los datos por Wi-Fi directo (terceros, sin método).
- No menciona UWB.
- **No usa la red celular:** anda con el teléfono en modo avión si se vuelven a prender el Bluetooth y el Wi-Fi. Eso conviene en la montaña porque ahorra la batería que se gasta buscando señal.
- **Cambio de Google (oficial, [blog de Android, 2026-07-20](https://android-developers.googleblog.com/2026/07/upcoming-changes-nearby-connections-api.html)):** desde fines de 2026 la API deja de prender sola el Wi-Fi y el Bluetooth. La app tiene que verificar que estén prendidos y pedirle a la persona que los prenda.

### Alcance real

- **Oficial:** «~100 m» para las tres estrategias. Es una cifra de diseño, no una medición.
- **Mediciones en campo abierto o en el monte: no hay.** Se buscó en la documentación, en los issues de google/nearby y en artículos. Un tercero sin método habla de 30-50 m por BLE y hasta 200 m por Wi-Fi directo. Un estudio de campo con redes de teléfonos, que no es de Nearby, encontró el 90 % de los enlaces dentro de los 110 m ([arXiv 1808.04684](https://arxiv.org/pdf/1808.04684)).
- **Inferencia:** el cuerpo, la mochila, el bosque y la lluvia absorben mucho a 2,4 GHz. En campo abierto, con el teléfono a la vista, se puede esperar del orden de 50-100 m. En el bosque, con el teléfono en el bolsillo, quizás 20-40 m. **Hay que medirlo** (etapa 0).

### Cuántos teléfonos a la vez

- La documentación no da un número. Una guía de Google en Medium hablaría de «~4 conexiones Bluetooth a la vez», pero no se pudo abrir (403). Un proyecto de terceros usa 4 por teléfono. Sin verificar.
- **Inferencia:** con 3-4 conexiones por teléfono y malla (sección 3), un grupo de 6-12 personas queda cubierto si no están todos en fila. Igual hay que probarlo con 3 o 4 teléfonos.
- Google avisa que **descubrir es pesado para la radio** y puede cortar conexiones que ya están hechas. Por eso recomienda dejar de descubrir cuando ya se encontró a los que se buscaba (oficial, [discover-devices](https://developers.google.com/nearby/connections/android/discover-devices)).

### Descubrir y conectar sin tocar nada

- **Se puede** (oficial, [manage-connections](https://developers.google.com/nearby/connections/android/manage-connections)). En `onConnectionInitiated()` los dos lados llaman a `acceptConnection()`. No hay diálogo del sistema: el diálogo lo pone la app si quiere.
- Google recomienda comparar un código corto de autenticación entre los dos teléfonos. Si se acepta sola, la conexión queda sin autenticar. Esto se resuelve con la clave del grupo (sección 5, «Privacidad»): un extraño se puede conectar, pero no puede leer ni falsificar nada, y se lo desconecta enseguida.
- Un mensaje de bytes puede pesar hasta **32 KB**. Sobra para texto y posiciones.

### Batería

- **No hay cifras oficiales ni mediciones publicadas.** Lo único oficial: descubrir consume, así que hay que pararlo cuando no hace falta.
- **Propuesta para la prueba:**
  - anunciar siempre mientras el modo grupo está prendido;
  - descubrir en ráfagas (por ejemplo, 30 s cada 3 minutos) y solo si el teléfono tiene menos de 2 vecinos conectados;
  - mandar la posición cada 3-5 minutos o al moverse más de 50 m.
- La batería por hora se mide en la etapa 0, con y sin grabación de recorrido.

### Segundo plano y pantalla apagada

- Nearby **no documenta nada** sobre segundo plano.
- **Lo que da Android** (oficial, [BLE en segundo plano](https://developer.android.com/develop/connectivity/bluetooth/ble/background)):
  - un servicio en primer plano de tipo **`connectedDevice`**, con el permiso `FOREGROUND_SERVICE_CONNECTED_DEVICE` desde Android 14;
  - mientras el proceso vive, no hay límite para escanear ni conectar con la app fuera de la vista;
  - desde Android 12, el servicio no se puede arrancar desde segundo plano: se prende con la app abierta, al activar el modo grupo.
- **Lo que se reporta:**
  - en StackOverflow, el descubrimiento desde un servicio en primer plano se cortaba en Doze con la pantalla apagada. Sacar la app de la optimización de batería lo arreglaba, pero descubrir tardaba 30-45 s (terceros, sin confirmar);
  - Xiaomi/HyperOS corta los escaneos BLE en Doze profundo ([foro de Nordic](https://devzone.nordicsemi.com/f/nordic-q-a/129338/), terceros).
- **App cerrada** (deslizada de «recientes»): pasa lo mismo que con el pulso (`HeartLogPlugin`). La parte web se destruye y el proceso sigue vivo solo por el servicio. **Todo lo que tenga que andar con la app cerrada va del lado nativo:**
  - recibir;
  - descifrar;
  - reenviar;
  - guardar;
  - mostrar la notificación del aviso.

  La web lo junta al volver.
- **Google Play** pide declarar el tipo de servicio en primer plano, con una descripción y un video ([ayuda de Play Console](https://support.google.com/googleplay/android-developer/answer/16965181)). Para la APK de prueba no hace falta.

## 2. Requisitos

### Servicios de Google Play

- Nearby es parte de los servicios de Google Play. **Sin ellos no anda.** Eso incluye los Huawei nuevos, los teléfonos con sistemas «des-googleados» y las copias que se distribuyan por F-Droid.
- Huawei tiene su propio «Nearby Service», un SDK distinto que no se entiende con el de Google (inferencia).
- **Por la filosofía de VikArg** (todo lo local y propio, terceros reemplazables):
  - la función va detrás de una capa de «transporte» con Nearby como primera implementación;
  - si el teléfono no tiene servicios de Google, la pantalla lo dice y ofrece la alternativa (más adelante, Bluetooth propio o una radio LoRa);
  - nada más de la app depende de esto.
- Es una biblioteca que corre en el teléfono y no manda nada a Google para funcionar (inferencia: no usa red).
- Los términos de uso y las cuotas **no se verificaron**. No se encontró ningún cobro ni clave. Revisarlos antes de Google Play.

### Permisos

Datos oficiales de [get-started](https://developers.google.com/nearby/connections/android/get-started). La APK tiene minSdk 24 y targetSdk 36.

| Permiso | Versiones de Android | Se pide en uso |
|---|---|---|
| `ACCESS_WIFI_STATE`, `CHANGE_WIFI_STATE` | hasta 12L (API 32) | no |
| `BLUETOOTH`, `BLUETOOTH_ADMIN` | hasta 11 (API 30) | no |
| `ACCESS_COARSE_LOCATION` | hasta 12L | sí |
| `ACCESS_FINE_LOCATION` | 10-12L (API 29-32) | sí (ya lo tenemos por el GPS) |
| `BLUETOOTH_SCAN` (con `neverForLocation`), `BLUETOOTH_ADVERTISE`, `BLUETOOTH_CONNECT` | 12+ (API 31) | sí, juntos como «Dispositivos cercanos» |
| `NEARBY_WIFI_DEVICES` (con `neverForLocation`) | 13+ (API 33) | sí |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_CONNECTED_DEVICE` | 14+ para el tipo | no |
| `POST_NOTIFICATIONS` | 13+ | sí (ya se pide para los avisos) |
| `ACCESS_LOCAL_NETWORK` | solo con targetSdk 37+ y Wi-Fi LAN | futuro |

- Sin los permisos, la API no deja anunciar ni descubrir.
- **Inferencia:** hasta Android 11, escanear BLE exige además tener prendida la ubicación del sistema. Hay que avisarlo en la pantalla.
- La app ya usa `@capacitor-community/bluetooth-le` para la banda de pulso, así que parte del pedido de permisos Bluetooth ya está resuelto.

### Licencia y condiciones

- La biblioteca es parte de los servicios de Google Play, con sus términos generales. Es gratis y no tiene clave (sin verificar los términos).
- El repositorio abierto [google/nearby](https://github.com/google/nearby) es Apache-2.0, pero el propio README aclara que no es un producto con soporte oficial.
- No hay problema de licencia para usarla en una app gratuita ni en una paga (inferencia; confirmar con los términos).

### iPhone

- **No existe Nearby Connections oficial para iPhone.**
  - google/nearby tiene un port en Swift sin versionar.
  - En 2023 un mantenedor dijo que en iOS no usa BLE ni anuncia en segundo plano: solo anda por una red Wi-Fi compartida, que en el monte no hay.
  - No hay ningún reporte de que ande entre Android e iPhone.
- **Alternativas para mezclar Android y iPhone:**
  1. **Radio LoRa (Meshtastic/MeshCore):** cada persona lleva un nodo y lo conecta por Bluetooth a su teléfono, Android o iPhone. Es lo único probado hoy para grupos mixtos. Mientras VikArg no hable con el nodo, la del iPhone usa la app oficial de Meshtastic y los mensajes de texto se cruzan igual (ver la sección 4).
  2. **Bluetooth LE propio:** Android e iPhone hablan BLE estándar. Es lo que hace Bitchat. iOS deja anunciar en segundo plano, pero recortado (el identificador va a un área que solo encuentra quien lo busca por UUID). Es mucho trabajo y menos confiable con el iPhone bloqueado (sin verificar hoy).
  3. **Wi-Fi Aware en iOS 26:** Apple lo agregó por exigencia de la Unión Europea. La compatibilidad con Android **no está demostrada**: hay fallas en los foros de Apple y en septiembre de 2026 un desarrollador todavía buscaba testers (terceros).
  4. **Multipeer Connectivity:** solo entre equipos Apple.
- **Inferencia:** VikArg todavía no tiene app de iPhone (`native-app-stages`: primero Android). Lo razonable es Android primero y, para grupos mixtos, LoRa.

## 3. Malla: reenvío de teléfono en teléfono

- Nearby conecta vecinos, pero **no reenvía**: la malla la programamos nosotros.
- La idea se toma de Meshtastic ([algoritmo](https://meshtastic.org/docs/overview/mesh-algo/), oficial):
  - inundación con límite de saltos;
  - identificador de paquete;
  - no repetir lo ya oído.
- También de Bitchat (README oficial): hasta 7 saltos, cola con reintentos.
- **Lo que hay que programar:**

1. **Identificador único por mensaje:** `origen` (8 bytes al azar por teléfono y grupo) + `contador` (4 bytes). Con eso no hace falta un reloj común.
2. **Evitar duplicados:** cada teléfono guarda los identificadores vistos, con vencimiento, unas 24 h o lo que dure el mensaje. Si llega uno visto, se descarta y no se reenvía.
3. **Saltos:** `ttl` arranca en 4 y baja en cada reenvío. En 0 se entrega pero no se reenvía. Con vecinos a ~50 m, son unos 200 m de punta a punta en el mejor caso.
4. **Reenvío:** al recibir algo nuevo, se lo manda a todos los vecinos conectados menos al que lo trajo. Con 3-4 conexiones y grupos chicos no hace falta el jitter de Meshtastic, que sirve para radio compartida. Nearby usa conexiones punto a punto.
5. **Vencimiento:**
   - los avisos traen `vence` (por ejemplo, «a las 9 salimos» vence a las 9:30);
   - los mensajes de texto, a las 24 h;
   - las posiciones no vencen, pero **solo vale la más nueva de cada compañero**. Una posición más vieja que la guardada no se guarda ni se reenvía.
6. **Guardar y reenviar (lo más importante en la práctica):** cuando dos teléfonos se conectan, cada uno manda la lista corta de lo que tiene vigente (identificadores + la hora de la última posición de cada uno) y el otro le pide lo que le falta. Si el grupo se separa en la subida y se junta en el refugio, el aviso y las posiciones llegan igual, aunque nunca haya habido un camino directo.
7. **Confirmación de lectura (opcional, etapa 4):** un `ack` chico del destinatario, para mostrar «lo recibieron 3 de 5». Viaja por la malla como cualquier mensaje.

- Todo esto es lógica pura, sin radio. Se prueba con Vitest simulando una red de teléfonos en memoria (alcance, separación y reencuentro) sin teléfonos reales.

## 4. Alternativas y complementos

| Opción | Alcance | Costo | Depende de | Plataformas | Comentario |
|---|---|---|---|---|---|
| **Nearby Connections** | ~100 m según Google, sin mediciones; menos en el monte (inferencia) | gratis | servicios de Google Play | Android | La más rápida de programar. El segundo plano no está documentado. |
| **Bluetooth LE propio** | decenas de metros; con BLE 5 «Coded PHY» más, pero depende del modelo (sin verificar) | gratis | nadie | Android y iPhone | Mucho trabajo: hay que programar conexión, fragmentación y reintentos. Es lo que hace Bitchat. Sirve para salir de Google y sumar iPhone más adelante. |
| **Wi-Fi Aware** | mayor que Bluetooth (sin cifras) | gratis | el chip del teléfono | Android 8+ con soporte; iPhone 26 sin compatibilidad probada | Mensajes de hasta ~255 B sin entrega garantizada ([doc oficial](https://developer.android.com/develop/connectivity/wifi/wifi-aware)). No anda con el Wi-Fi o la ubicación apagados ni con el hotspot prendido. No se sabe qué teléfonos de gama media de la región lo tienen. |
| **Meshtastic (LoRa)** | kilómetros: entre 1 y 10 km a pie con relieve (inferencia). Récord de 331 km con línea de vista (oficial) | un nodo por persona, ~US$25-60 (sin verificar en Argentina) | hardware extra; GPL-3.0 | Android e iPhone por Bluetooth | La única opción con alcance real de montaña. |
| **MeshCore (LoRa)** | parecido a Meshtastic | igual que Meshtastic | hardware; MIT | Android e iPhone | Licencia más cómoda. No se investigó cómo habla con el teléfono. |
| Bitchat | BLE, hasta 7 saltos | gratis | otra app | Android e iPhone | Es una app, no una biblioteca. La licencia de Android es contradictoria (el README dice dominio público y GitHub, GPL-3.0). Sirve de referencia de diseño. |
| Bridgefy | BLE | pago por usuario activo | empresa | Android e iPhone | Choca con la filosofía del proyecto: descartada. |
| Briar | Bluetooth y Wi-Fi | gratis | otra app; AGPL (sin verificar) | Android | Es una app de mensajería, no se integra. |
| goTenna | radio propia | hardware propietario | empresa | — | No tiene SDK público. |

### Meshtastic en detalle

- **API del teléfono** (oficial, [client-api](https://meshtastic.org/docs/development/device/client-api/)):
  - el nodo expone un servicio BLE `6ba1b218-15a8-461f-9fa8-5dcae273eafd`, con ToRadio (escribir), FromRadio (leer) y FromNum (avisa que hay algo para leer);
  - se pide MTU 512, se manda `want_config_id`, se lee hasta que venga vacío y después se escucha FromNum;
  - los mensajes son protobufs (`mesh.proto`) y el texto puede ocupar hasta 237 B;
  - los números de puerto 256-511 son para apps privadas: VikArg podría mandar su propio formato por ahí, cifrado con la clave del grupo.
  - Técnicamente es el mismo patrón que `HeartLogPlugin` (GATT con notificaciones).
- **Licencia:**
  - firmware, app de Android y definiciones de protobufs: **GPL-3.0** (oficial).
  - Hablar por Bluetooth con un nodo no vuelve GPL a VikArg. Meter en la app los `.proto` de Meshtastic, o el código que se genera a partir de ellos, **puede** arrastrar la GPL (inferencia, alerta).
  - Para el dueño o el abogado: (a) se acepta, como el share-alike de IDEAM, en un módulo aparte; (b) se escribe un codificador propio mínimo a partir de la documentación; (c) se usa MeshCore (MIT).
  - Esto no se decide acá.
- **¿Otra app le puede pedir a la de Meshtastic que mande un mensaje?** Hoy no. En la versión 2.8.5 (2026-11-27) no hay interfaz AIDL y el servicio no acepta conexiones de otras apps (oficial, leído del código). Hay que hablarle al nodo directo, y entonces la app oficial no puede estar conectada a la vez.
- **Región y regulación:** Meshtastic pone a Argentina y Chile en la región ANZ (915-928 MHz). ENACOM declara 915-928 MHz de uso compartido sin autorización ([Res. 581/18](https://www.enacom.gob.ar/bandas-de-uso-compartido-sin-autorizacion_p680)). La potencia máxima está en la Res. 4653/19, que no se leyó. Uruguay, Bolivia y Perú no figuran en la tabla de Meshtastic.
- **Hardware:**
  - Heltec V3/V4, sin GPS y la más barata;
  - T-Echo y RAK4631, con GPS;
  - T1000-E, tipo tarjeta, con GPS.
  - Precios sueltos: una Heltec V3 sola ronda los 25 € en Europa, y en una tienda de importación argentina una «LoRa V3 + caja» figuraba a AR$ 253.944 (junio de 2026). Verificar en Mercado Libre.
- **Mientras VikArg no integre LoRa:** el grupo puede llevar nodos con la app oficial de Meshtastic para los avisos de larga distancia y usar VikArg para el mapa y los mensajes cercanos. Para la persona es incómodo, pero no cuesta desarrollo.

## 5. Diseño propuesto

### Plugin nativo `GroupLinkPlugin` (Capacitor, Java, como `HeartLogPlugin`)

**Del lado nativo**, que sigue vivo con la app cerrada:

- **`GroupLinkService`**, un servicio en primer plano de tipo `connectedDevice`. Lleva una notificación fija («Grupo Cumbre: 3 compañeros cerca») con un botón «Salir del modo grupo». Contiene:
  - Nearby (P2P_CLUSTER, `serviceId` = `ar.vikarg.survtools.grupo`);
  - la malla: duplicados, saltos y guardar y reenviar;
  - el cifrado AES-GCM con `javax.crypto`, que es compatible con el Web Crypto que ya usa la app;
  - un almacén chico, un archivo con los mensajes vigentes y la última posición de cada compañero;
  - la **notificación del sistema** cuando llega un aviso o un mensaje y la web no está.
- **La posición propia:** si se está grabando un recorrido, el servicio la toma del plugin de ubicación (`@capgo/background-geolocation`). Si no, pide una posición cada 3-5 minutos con `FusedLocation`, o con `LocationManager` si no hay servicios de Google. En ese caso el tipo del servicio es `connectedDevice|location`.

**Métodos para la web:**

- `start(grupo)` y `stop()`;
- `send(tipo, cuerpo)`;
- `drain()`: lo recibido mientras la web no estaba, como en el pulso;
- `status()`: vecinos conectados, Bluetooth y Wi-Fi prendidos, servicios de Google;
- `requestBatteryExemption()`.

**Eventos:** `message`, `position` y `peers`.

**Del lado web** (`app/src/modules/group/`):

- la capa de transporte (`transport.ts`), con Nearby como implementación y otra falsa para pruebas;
- el formato y la malla en TypeScript, probados con Vitest;
- las pantallas.

**Decisión de diseño.** La lógica de la malla tiene que vivir en Java, porque con la app cerrada no hay JavaScript. Para no programarla dos veces:

- se deja en Java lo mínimo: duplicados, saltos, vencimiento y la última posición;
- se le escriben pruebas unitarias de Java (JUnit, ya lo tiene el proyecto Android);
- la web solo muestra y manda.

### Formato de los mensajes

- Binario y compacto: **menos de 200 B**, para que el mismo paquete pueda viajar después por LoRa.
- **Cabecera en claro**, con lo que necesita un teléfono para reenviar sin leer:

| Campo | Bytes | Qué es |
|---|---|---|
| versión | 1 | 1 |
| tipo | 1 | texto, aviso, posición, resumen (para guardar y reenviar), pedido, confirmación |
| etiqueta del grupo | 4 | los primeros bytes del HMAC de la clave del grupo: descarta rápido lo de otros grupos |
| origen | 8 | identificador del teléfono en ese grupo (al azar, no el nombre del aparato) |
| contador | 4 | sube con cada mensaje del origen |
| creado | 4 | segundos Unix |
| vence | 4 | segundos Unix (0 = no vence: posiciones) |
| ttl | 1 | saltos restantes; **no** entra en la autenticación porque cambia al reenviar |

- **Cuerpo cifrado:** AES-256-GCM con la clave del grupo. Lleva un IV de 12 B y una etiqueta de 16 B. La cabecera, salvo el `ttl`, va como dato autenticado: nadie la puede cambiar sin que se note.
- **Qué va dentro de cada tipo:**
  - **texto:** el texto, de hasta ~150 B;
  - **aviso:** el texto más la hora del evento opcional (por ejemplo, 9:00), y suena aunque el teléfono esté en silencio si la persona lo eligió;
  - **posición:** latitud y longitud (en enteros de 1e-5°, 4 B cada una), altura, precisión, hora y batería, en unos 20 B;
  - **mensajes rápidos:** «Estoy bien», «Paro acá», «Necesito ayuda» (prioridad alta), «Vuelvo».
- El nombre de quien manda no viaja en cada mensaje: va en la ficha del miembro (tipo `hola`), que se manda al conectarse.

### Cómo se forma y se une un grupo

1. **Crear:** «Grupo → Nuevo», con el nombre de la salida y el nombre propio. El teléfono genera una **clave de 256 bits** al azar y el identificador del grupo.
2. **Invitar con QR:** la pantalla muestra un QR (la app ya tiene `qrcode-generator` y un escáner de códigos) con `vikarg-grupo:1:<nombre>:<clave en base32>`. Se hace en persona, antes de salir y sin red.
3. **Invitar con código** (si la cámara no anda): unos 26 caracteres en grupos de 4 (`K7QM-2XPA-…`), unos 128 bits. Es largo para dictar, pero un código corto, de 6 dígitos, se adivina. Se puede leer en voz alta en el refugio.
4. **Unirse:** escanear o tipear, y poner el nombre propio. Desde ese momento el teléfono anuncia y busca a los del grupo.
5. **Salir o cerrar:**
   - «Salir del grupo» borra la clave, los mensajes y las posiciones de ese grupo;
   - el grupo no tiene «dueño», como un canal de Meshtastic;
   - para echar a alguien se arma un grupo nuevo.

Etapa 1: un grupo activo por vez.

### Privacidad

- **La posición viaja solo cifrada con la clave del grupo.** Un teléfono ajeno puede ver que cerca hay alguien con VikArg en modo grupo, pero no puede leer nada ni hacerse pasar por un miembro.
- **Lo que se anuncia al aire no identifica a nadie:**
  - el nombre del punto en Nearby es un valor que cambia cada día (HMAC de la clave y la fecha), no el nombre del teléfono ni de la persona;
  - un extraño no puede seguir al mismo teléfono de un día al otro;
  - los compañeros reconocen el valor del día y se conectan; a los demás se los desconecta enseguida.
- **Internet complementa, no reemplaza (decisión del dueño, 2026-12-16).** El medio principal son los que andan sin red (Nearby, la malla y después LoRa), porque en la montaña no suele haber conexión, y todo tiene que funcionar sin internet. Cuando hay conexión, un relevo en el servidor propio puede sumarse como otro transporte: lleva los mismos paquetes cifrados (el servidor no puede leerlos), los repetidos se descartan igual que por Nearby y un teléfono con señal puede hacer de puente para los que están cerca sin señal (etapa 4b). Hoy no está hecho: el modo grupo todavía no usa internet.
- **Lo que el servidor podría ver, y cómo achicarlo:** no lee nada, pero sí la etiqueta del grupo, el origen, los horarios y la IP. Por eso el grupo se identificaría con un valor que cambie cada día (como el nombre que se anuncia en Nearby), los paquetes se guardarían solo unas horas y el relevo sería opcional por grupo. La «última ubicación conocida» que se manda al servidor por defecto no incluye nunca las posiciones de los compañeros.
- **Limitación conocida:** la clave es compartida, así que cualquier miembro puede hacerse pasar por otro miembro. Para un grupo de amigos alcanza. Las firmas por persona (Ed25519) quedan para más adelante si hiciera falta.

### Qué se guarda en el teléfono

- **Dexie, en la web:**
  - `grupos`: identificador, nombre y clave. La clave es secreta: va en el almacén nativo y, si el baúl está activo, cifrada como los demás secretos;
  - `miembros`: origen, nombre y color;
  - `mensajes`: hasta su vencimiento, y como máximo 7 días;
  - `posiciones`: la última de cada miembro, más una cola corta de las últimas 50 para dibujar el rastro;
  - un resumen de lo enviado.
- **Del lado nativo:** solo lo vigente y la última posición de cada uno, con un tope (por ejemplo, 500 mensajes).
- **Copias de seguridad:** los mensajes y las posiciones del grupo **no** entran en el backup `.vikarg`. La clave tampoco, salvo que se decida otra cosa.
- **Al salir del grupo:** se borra todo lo de ese grupo.

### Mapa y pantalla de mensajes

- **Mapa:**
  - una capa «Compañeros» en `MapView`, con un punto de color por persona y sus iniciales;
  - debajo, «hace 4 min»;
  - el punto queda gris después de 30 minutos y lleva el círculo de precisión;
  - al tocar el punto se ven el nombre, la hora, la batería, la distancia y el rumbo, con el botón «Ir hacia acá», que usa la pantalla de ir a un punto que ya existe;
  - un botón «Centrar en el grupo» encuadra a todos;
  - todo anda con el mapa offline, porque es una capa GeoJSON local.
- **Pantalla «Grupo»**, un módulo nuevo:
  - arriba, el estado: «3 de 5 cerca · Bluetooth y Wi-Fi prendidos · servicio activo», o el problema y cómo resolverlo;
  - la lista de mensajes con hora y autor;
  - los avisos destacados y fijados arriba hasta que vencen;
  - botones grandes de mensajes rápidos (para usar con una mano);
  - el campo de texto con el interruptor «Aviso».
- **Un aviso** se convierte en notificación del sistema en el teléfono que lo recibe, también con la app cerrada. Si trae hora, además se programa un recordatorio local 10 minutos antes.

## 6. Recomendación por etapas

Las horas son de desarrollo con pruebas, sin contar las pruebas de campo del dueño.

| Etapa | Qué | Horas | Necesita |
|---|---|---|---|
| **0. Prueba de campo** | Plugin mínimo: anunciar, descubrir, conectar solo, un «ping» cada 10 s con la posición GPS y un registro (distancia en la que se cortó, cuánto tardó en reconectar, batería por hora). Pantalla de prueba escondida. Probar con los teléfonos en el bolsillo en campo abierto y en el bosque, con la pantalla apagada y el servicio en primer plano, y con 3-4 teléfonos a la vez. | 12-16 | **2 teléfonos como mínimo** (ideal 3-4, uno Samsung o Xiaomi) y una salida |
| 1. Grupo y mensajes (app abierta) | QR y código, cifrado, formato, Dexie, pantalla Grupo, mensajes rápidos, capa de transporte con su versión falsa y pruebas | 22-30 | — |
| 2. App cerrada y pantalla apagada | Servicio en primer plano, almacén nativo, notificación nativa de avisos, `drain`, exclusión de batería, verificación de Bluetooth y Wi-Fi (el cambio de fines de 2026) | 18-26 | otra prueba en teléfonos |
| 3. Compañeros en el mapa | Posición periódica desde el servicio, capa del mapa, detalle e «Ir hacia acá» | 10-14 | — |
| 4. Malla y guardar y reenviar | Reenvío con saltos, duplicados, resumen e intercambio al reencontrarse, confirmaciones de lectura, simulación en Vitest | 16-24 | prueba con 3+ teléfonos |
| 4b. Internet como complemento | Relevo de paquetes cifrados en el servidor propio, transporte web y nativo (aviso por push para la app cerrada), puente entre Nearby e internet en el teléfono con señal; opcional por grupo | 15-25 | etapa 4 y el servidor |
| **Subtotal 0-4** | | **~80-110** | |
| 5. LoRa (opcional) | Plugin BLE para un nodo Meshtastic o MeshCore, mismo formato en el puerto privado | 30-50 | **decisión de licencia**, 2 nodos (~US$50-120) |

**Riesgos:**

1. **Alcance menor que el esperado en el monte.** Es la razón de la etapa 0: si en el bosque se corta a 20 m, la función sirve solo para el campamento y conviene ir antes a LoRa.
2. **Marcas que matan el servicio** (Xiaomi, algunos Samsung) aunque esté fuera de la optimización de batería. Mitigación: guardar y reenviar, más un aviso en la pantalla con los pasos de cada marca.
3. **Dependencia de Google.** No anda sin servicios de Google, y Google ya cambió la API este año y retiró Nearby Messages en 2023 (de memoria, sin verificar hoy). Mitigación: la capa de transporte, para poder cambiar a BLE propio sin tocar el resto.
4. **Batería:** sin cifras. Se mide en la etapa 0.
5. **Google Play:** declarar el servicio `connectedDevice` con un video. No afecta la APK de prueba.
6. **iPhone:** fuera de alcance hasta que haya app de iPhone. Para grupos mixtos, LoRa.
7. **Pruebas automáticas:** la radio no se puede probar en la e2e. Formato, cifrado y malla van con Vitest y JUnit, y la radio, a mano en teléfonos.

**Para probar en teléfonos:** hacen falta dos con la APK (el Motorola del dueño y otro). Antes de instalar se pide el puerto de adb si cambió. No se pregunta si se está grabando un recorrido: no es lo normal (regla del dueño).

## 7. Resultados de la etapa 0 (2026-12-15 y 16)

Motorola edge 30 neo (Android 14) y Redmi Note 7 (Android 10, MIUI 12.5), APK `0.177.0+13`, registros `nearby-prueba.csv` de los dos teléfonos.

- **Conexión y mensajes:** se encuentran y se conectan solos en segundos; llegan todos los pings (13, 256 y 232 en las pruebas largas), ida y vuelta de ~80-130 ms (picos aislados de 6-10 s).
- **Alcance (2026-12-15, al aire libre, pantalla prendida):** unos 40 pasos (~30 m; el GPS dio hasta 40 m con 15-30 m de precisión) sin cortarse; se cortó al quedar sin vista directa entre los teléfonos (cuerpo, casa) y reconectó sola en 17 s. **Falta medir en campo abierto con vista directa y en el bosque.**
- **Pantallas apagadas, adentro, Redmi desenchufado y con el ahorro de batería de MIUI por defecto:** aguantó 14 minutos y se cortó; durante 26 minutos ninguno vio al otro, aunque la app del Redmi seguía viva y buscando (estado cada minuto; Doze recién a los 16 minutos del corte). Se reconectaron solos a los 26 minutos, sin tocar nada. El GPS del Redmi se congela al apagar la pantalla.
- **Lo mismo con la app en «Sin restricciones» y con inicio automático en el Redmi:** 39 minutos sin un solo hueco de más de 15 s. **Conclusión: los cortes los causa MIUI, no Nearby** (ver la corrección de abajo).
- **Corrección (2026-12-16, registro del sistema del Redmi):** aun con «Sin restricciones», a los 64 minutos MIUI cerró la app (`PowerChecker.Controller: autoKillApp` → `ProcessManager: AutoPowerKill`, a las 01:18:56). Android volvió a levantar el servicio en 1 s (`reinicio_servicio`) y se reconectaron en ~2 minutos (113 s sin conexión). El mismo `autoKillApp` aparece a las 20:46, 20:57, 23:10 y 23:43 del 2026-12-15: explica la reconexión fallida de la primera prueba y el corte de las 23:14. Es el control de consumo de la app Seguridad de MIUI, aparte del ahorro de batería de Android (la app ya estaba en la lista blanca de Doze). Falta probar con la app **bloqueada en recientes** (el candado) y con el control de consumo de Seguridad → Batería apagado. Para la etapa 1: el servicio tiene que poder morir y volver (estado en disco, guardar y reenviar).
- **Reconexión:** anduvo en las pruebas del 15 y 16 (17-30 s). En la primera prueba (2026-12-15, 20:54) falló cuatro veces con `8007: STATUS_RADIO_ERROR` cuando el Redmi, con MIUI restringiendo la app, no atendía.
- **Batería:** Motorola 3-5 % por hora con la búsqueda siempre prendida; Redmi ~5 % por hora.
- **Arreglos de la prueba:** la distancia del registro ya no repite la última medida sin GPS (`a5702abc`) y la pantalla dice «se mide estando conectados» en vez de «distancia sin GPS» (`01f47377`).
- **Prueba larga (2026-12-16, 10:14 a 12:17, los dos desenchufados, pantallas apagadas el 98 % del tiempo, wakelock prendido, «bajo consumo» apagado):** una sola conexión a los 5 s y ningún corte en 2 h; 737 pings en cada sentido sin huecos de más de 15 s; ida y vuelta de 49 ms (Redmi) y 128 ms (Motorola), nunca más de 1 s, con la conexión en calidad «alta» a los 2 s. Doze activo en el Redmi en 74 de 123 controles y los mensajes siguieron llegando. MIUI no cerró la app esta vez (en la prueba anterior la cerró a los 64 min; falta saber qué cambió: candado en recientes, inicio automático o el wakelock). Batería: Redmi ~2,9 %/h, Motorola ~3,4 %/h.
- **Solicitud de vinculación Bluetooth:** apareció en los dos teléfonos al conectar por Bluetooth clásico, y en el Redmi el Motorola quedó vinculado con un nombre que lleva adentro el nombre anunciado en Nearby («motorola edge 30 neo»): **Nearby expone el nombre anunciado en el nombre Bluetooth**. Por eso el modo grupo anuncia el nombre del día con un sufijo al azar y usa por defecto solo Bluetooth de bajo consumo (falta confirmar que así no aparece). Borrar el vinculado en el Redmi al terminar.
- **Para la etapa 1:** al activar el modo grupo, la app tiene que pedir la exclusión del ahorro de batería con los pasos de cada marca (en Xiaomi: Ahorro de batería → «Sin restricciones» e «Inicio automático»). Sigue sin probar: 3-4 teléfonos a la vez y un Samsung.

## 8. Prueba de la etapa 1 en los teléfonos (2026-12-16, Motorola y Redmi Note 7)

- **Solo Bluetooth de bajo consumo (lowPower) no alcanza:** el saludo cifrado tardó 16 s; el enlace se trabó dos veces (30 s sin poder escribir y Nearby cortó, a los 3,5 min y a los ~1 min); a veces uno veía al otro y el otro no (errores de lectura GATT del anuncio). En uno de esos trabados se perdió un «Necesito ayuda» que el otro teléfono dio por enviado.
- **Pedidos cruzados:** los dos reintentaban con la misma regla y se pedían la conexión a la vez; con BLE el cruce cortaba los dos. Arreglado: reintenta en cada vuelta solo el de nombre menor, el otro de respaldo cada 2 min (`03b84d51`). Después de un corte no se reconectaban porque se borraba al compañero y Nearby no vuelve a avisar onEndpointFound (`b14d0fa5`).
- **Modo común (Bluetooth clásico, y Wi-Fi si lo comparten):** 13 min sin cortes con los dos en el Wi-Fi de la casa (la conexión se pasó a ENCRYPTED_WIFI_LAN) y **12 min sin cortes en modo avión con solo Bluetooth** (ENCRYPTED_BLUETOOTH); al volver el Wi-Fi pasó a la red sin cortarse. **No apareció la «Solicitud de vinculación Bluetooth».**
- **Decisión (dueño):** arrancar en BLE, lo que menos gasta, y escalar al común al primer corte o a los 45 s de ver a alguien sin conectar (`a51f4e44`, `7769d973`). Nearby no deja elegir los medios uno por uno: son esos dos escalones.
- **App cerrada:** el servicio nativo sigue conectado, pero sin la web no se descifra ni guarda nada. Mitigación: al recibir el «hola» de quien se reconecta o reabre la app, se le reenvía lo propio de los últimos 30 min (probado: el pedido llegó al abrir la app). Lo de fondo es la etapa 2.
- **GPS:** bajo techo y en modo avión el GPS no dio posición en 30 s; «Necesito ayuda» manda primero la última conocida (si tiene ≤ 15 min) y después la nueva.


## 9. Etapa 2: app cerrada (2026-12-16, probada en el Motorola y el Redmi)

- **E1, recibir con la app cerrada:** la web le pasa al servicio la clave AES del grupo y su nombre al arrancar. Sin la web (app deslizada de «recientes» o proceso recreado), `GroupLinkService` guarda cada paquete en `GroupInbox` (archivo, tope 500) y la web lo levanta al abrirse (`drain`) como si llegara en ese momento: duplicados, contadores y la base siguen siendo de la web. El servicio abre los paquetes (`GroupInbox.open`, AES-GCM igual que `cipher.ts`, probado en JUnit con paquetes armados por la web) para: los nombres (de los «hola», siempre) y una notificación por mensaje nuevo (los comunes se reemplazan; avisos y pedidos de ayuda, cada uno aparte). Lo ya notificado no se repite (identificadores vistos, también con la web abierta). Al conectarse un compañero nuevo con la app cerrada, le repite el último «hola» de la web, para que él reenvíe lo suyo de los últimos 30 min. Salir del grupo borra la clave, los nombres y lo guardado (`forget`).
- **E2, alarma para «Necesito ayuda»:** la avisa siempre el servicio nativo (también con la app abierta, que puede estar con la pantalla apagada), por un canal propio «Grupo: pedidos de ayuda (alarma)» con el sonido de alarma del teléfono por el canal de alarmas (suena en silencio y en vibración), vibración larga y `FLAG_INSISTENT`: repite hasta que se la toca, se la descarta, se abre la pantalla Grupo o se toca «Visto» (`clearHelp`). «No molestar» la deja pasar solo si la persona le da a la app ese acceso (el canal lo pide con `setBypassDnd`). La web ya no arma su notificación del pedido de ayuda en la APK.
- **Para probar en los teléfonos:** con la app cerrada en uno (deslizada de recientes), mandar desde el otro un texto, un aviso y «Necesito ayuda» con el teléfono en silencio; abrir la app y ver que estén los tres sin repetir notificaciones; volver a mandar después de cortar y reconectar (el «hola» que repite el nativo).
- **Prueba en los teléfonos (2026-12-16, Motorola y Redmi):** con la app cerrada llegaron los mensajes como notificaciones y «Necesito ayuda» sonó como alarma. **Falta probar** la reconexión con la app cerrada (alejarse o modo avión, mandar y volver a juntarse: el «hola» que repite el nativo).

## 10. Etapa 3: compañeros en el mapa (2026-12-16)

- **E1, el mapa (hecha, sin probar en teléfonos):** tipo nuevo `beacon` (9), la posición periódica: mismo cuerpo de 17 B que `position`, pero no va a la lista de mensajes ni suma «nuevos»; solo mueve el punto. La `position` que acompaña a «Necesito ayuda» también lo mueve. La base del grupo suma la tabla `positions` (versión 2): la última de cada compañero y un rastro de 50 puntos; una que llega tarde no pisa a una más nueva; salir del grupo la borra. En Mapas, capa siempre prendida (`group/mates.ts`): punto con el color del teléfono y sus iniciales, «nombre · hace N min», círculo de precisión en metros, rastro y gris después de 30 min. Tocar el punto abre la ficha (`MateCard`): cuándo, precisión, altura, batería, distancia y rumbo desde uno, «Ir hacia acá» (Ir a un punto, vuelve al mapa) y «Ver a todos», que encuadra a los compañeros con uno mismo; el mismo botón está en una tarjeta debajo del mapa. e2e en `group.spec.ts`.
- **E2, la posición desde el servicio (hecha, APK instalada en el Motorola y el Redmi):** con alguien conectado, `GroupLinkService` pide una posición cada 3 minutos (y enseguida al conectarse alguien nuevo): una sola lectura del GPS (o de la red), y si no llega en 30 s, la última conocida si tiene 15 minutos o menos. La sella en Java como `beacon` (`GroupInbox.seal` y `positionBody`; la etiqueta del grupo y el origen salen del «hola» que ya guardaba; contador = segundos Unix, que no choca con el de la web; batería del teléfono), con la app abierta o cerrada. Sin nadie conectado no prende el GPS. El servicio pasa a ser también de ubicación si hay permiso (si Android no lo deja al recrearlo desde segundo plano, sigue solo con los mensajes). El almacén nativo guarda solo la última posición de cada compañero (con la app cerrada no queda el rastro). Probado: JUnit con el mismo paquete armado por Web Crypto (Java sella byte por byte igual) y `cipher.test.ts` lo abre; en los dos teléfonos el servicio arranca (Motorola: tipos `connectedDevice|location`) y pide la posición.
- **Compartir mi ubicación (pedido del dueño, 2026-12-16):** interruptor en la pantalla Grupo, prendido por defecto y guardado en el grupo (`shareLocation`). Apagado, el servicio no prende el GPS ni manda la posición periódica (`setShareLocation` del plugin, guardado en el servicio: vale con la app cerrada y sin cortar la conexión). «Necesito ayuda» manda la ubicación igual.
- **Ocultar mensajes (pedido del dueño, 2026-12-16):** cada mensaje tiene «Ocultar» (el ojo tachado) y la lista, «Ocultar todos» y «Ver N ocultos» para recuperarlos. No se borran (`hidden` en el mensaje): si se borraran, el reenvío de un compañero al reconectarse los volvería a traer. Un pedido urgente oculto deja de estar destacado arriba.
- **Para probar en los teléfonos:** con los dos en el grupo, abrir Mapas en uno y ver al otro (punto con iniciales, «hace N min», ficha con batería, «Ir hacia acá»); caminar unos minutos con el otro, con la app cerrada, y ver que el punto se mueva y que al abrir la app esté la última posición; alejarse más de 30 min y ver el punto gris.

## 11. Etapa 4: malla y guardar y reenviar (2026-12-16)

Con dos teléfonos no se puede probar la malla: se prueba con simulación (JUnit `GroupMeshTest` y Vitest con `FakeAir({ mesh: true })`) hasta tener un tercero.

- **E1, reenvío con saltos (hecha):** la malla vive en Java (`GroupMesh`), porque con la app cerrada no hay JavaScript; anda igual con la app abierta. `GroupLink` reenvía todo paquete nuevo a los demás conectados, menos al que lo trajo, con el `ttl` uno menos; con `ttl` 0 o vencido se entrega pero no se reenvía. Con `DEFAULT_TTL` = 3 llega a 4 saltos. Nuevo = origen + contador no visto (recuerda los últimos 5.000; un grupo de 5 suma unos 2.400 por día); una posición periódica más vieja que la última del mismo compañero tampoco se reenvía. Lo propio se anota al mandarlo, para no reenviar su eco. Lee solo la cabecera en claro: no descifra para reenviar (solo se conectan los que saben el nombre del día, que sale de la clave). Los repetidos igual pasan a la web y al servicio, que ya los descartaban. Pruebas: en fila llega hasta donde alcanzan los saltos; en anillo y todos con todos cada uno lo recibe una vez y no da vueltas; 4 sesiones web en fila (A–D) reciben el aviso y la posición.
- **E2, guardar y reenviar (hecha):** cada teléfono guarda lo vigente que pasó por él (propio y ajeno: hasta 500 paquetes de las últimas 24 h, sin los vencidos; del «hola» y de la posición periódica de cada compañero, solo el último) en `group-mesh.txt`, y se lo da entero a cada compañero que se conecta; el otro descarta lo que ya tiene. Si el grupo se separa y se junta en el refugio, el aviso llega aunque nunca haya habido un camino directo, y también el nombre de quien está a varios saltos. Al recrearse el servicio, lo guardado vuelve a contar como visto; salir o cambiar de grupo lo borra. Con esto los repetidos ya no pasan a la web ni al buzón de la app cerrada, y se borraron los dos reenvíos que había (la web reenviaba lo propio de 30 min al recibir un «hola»; el servicio repetía el «hola» con la app cerrada). **Atajo:** se manda todo lo guardado, sin el resumen y el pedido de lo que falta de §3.6: por Nearby alcanza (como mucho 100 KB); para LoRa hay que hacerlo.
- **E3, confirmaciones (hecha):** tipo `ack` (8), con el origen y el contador del mensaje que llegó (12 B). La web lo manda al recibir un texto, un aviso o un mensaje rápido nuevo, también lo que llegó con la app cerrada (al abrirse: confirma que llegó al teléfono, no que se leyó). Viaja por la malla como cualquier paquete; no se muestra ni avisa. En lo propio, la lista dice «Lo recibieron N de M» (los nombres en el `title`) o «Todavía no le llegó a nadie». **Atajo:** con la app cerrada no se confirma hasta abrirla (el servicio podría sellarlo como la posición, si hiciera falta).
- **Para probar con 3 teléfonos:** en fila (A y C sin alcance entre sí, B en el medio) que el aviso de A llegue a C y que A vea «Lo recibieron 2 de 2»; separar a C, mandar desde A, y al volver C que le llegue lo perdido. Con 2 teléfonos se puede probar el guardar y reenviar: cortar (alejarse o apagar el Bluetooth de uno), mandar y volver a juntarse.

## 12. Etapa 4b: internet como complemento (2026-12-16)

- **E1, el relevo del servidor (hecho):** `POST` y `GET /api/group-relay/<sala>` (`server/src/routes/groupRelay.ts`). Guarda paquetes ya cifrados 6 h en memoria (sin tocar la base: un reinicio lo borra y los teléfonos los vuelven a subir), hasta 500 por sala y sin repetidos (mismo origen y contador). La sala es un valor de 32 caracteres que la app saca de la clave y del día. Límite por IP `RATE_GROUP_RELAY_PER_MIN` (120). Lo que ve el servidor, en `docs/SERVIDOR.md`.
- **E2, el puente nativo (hecho, sin APK nueva):** `GroupRelay` (en `GroupLinkService`, anda con la app cerrada). Con señal sube al relevo cada paquete nuevo de la malla, propio o traído por Nearby (al instante: un pedido de ayuda no espera), y cada minuto baja lo nuevo de la sala de hoy y de ayer. Lo bajado entra a la malla como si lo trajera un vecino: se guarda, se reenvía por Nearby y pasa a la web o a la notificación; no se vuelve a subir. Al arrancar sube lo vigente (el servidor pudo reiniciarse). Sala = 16 B del HMAC-SHA256 de la clave del grupo con `vikarg-relay|<días desde 1970>`, en hexadecimal. **Consulta periódica y no push:** el servicio ya está prendido por Nearby, y así Google no ve ni cuándo llega algo. Interruptor por grupo en la pantalla Grupo, «Internet si hay señal» / «Sin internet», **prendido por defecto** (como compartir la ubicación); usa el servidor de Ajustes → Conexiones. JUnit `GroupRelayTest` (la sala, con un valor calculado aparte); e2e del interruptor.
- **E3, la PWA por internet (hecha):** sin la APK (por ejemplo, en un iPhone) el transporte del grupo es `RelayTransport` (`modules/group/relay.ts`): sube lo propio al relevo (si no hay señal queda pendiente y se reintenta) y, con la app abierta, baja lo nuevo cada 30 s, con la misma sala que la APK. La pantalla dice «Por internet…»; con «Sin internet» o sin servidor vuelve a «Solo la app de Android…». La sesión manda el «hola» también al arrancar (por internet no hay vecinos que lo disparen; en la APK queda guardado en la malla para el primero que llegue). Vitest `relay.test.ts`: la sala da lo mismo que en Java y dos sesiones web se hablan por un servidor falso, con un corte de señal en el medio; la e2e usa un relevo falso y nunca toca el servidor real.
- **Para probar:** desplegar el servidor (el relevo es nuevo). Con los dos teléfonos lejos (o uno con el Bluetooth apagado) y con datos, un mensaje tiene que llegar en un minuto como mucho, también con la app cerrada; con uno sin datos al lado de otro con datos, que le llegue a través del otro; y desde la PWA en una computadora, que se vea en los teléfonos.

## 13. Llamadas a emergencias y caídas o choques (pedidos del dueño, 2026-12-16)

- **Llamar desde «Pedir ayuda» avisa al grupo:** los botones de emergencias, salud y bomberos mandan, con un grupo activo, un mensaje rápido nuevo (`calledEmergency` 5, `calledHealth` 6, `calledFire` 7) y atrás la ubicación, como «Necesito ayuda» (`sendQuick` en `active.ts`, que ahora usan las dos pantallas). Llega como pedido de ayuda: alarma en la APK, «Alan llamó a emergencias» (o «a una ambulancia», «a los bomberos») y la pantalla Grupo se abre sola.
- **Caídas y choques (APK):** interruptor por grupo «Detección de caídas y choques», **apagado por defecto**. El servicio lee el acelerómetro (50 Hz por lotes de 10 s, el sensor que despierta al procesador si existe) y `ImpactDetector` busca un golpe de más de 3,5 g seguido de 10 s de quietud (después de 2 s de rebotes); si se mueve, no cuenta, y después de una detección espera 2 min. Ante una detección suena una alarma «¿Estás bien?» con «Estoy bien» y «Pedir ayuda ya»; si nadie responde en un minuto, sale `impact` (8), «posible caída o choque (no respondió)», como pedido de ayuda, y atrás la ubicación (la última conocida de 15 min o menos y la del GPS). Con el acelerómetro solo no se distingue bien una caída de un choque: es un solo aviso. **Atajos:** los umbrales salen de la literatura y hay que ajustarlos con pruebas reales; el aviso propio no aparece en la lista de la web de quien se cayó (lo dice la notificación). JUnit `ImpactDetectorTest` (caída y quietud, golpe y seguir caminando, salto, quieto poco tiempo, espera después de avisar).
- **Para probar:** con la detección prendida, tirar el teléfono sobre una cama o un sillón desde 1 m y dejarlo quieto: a los ~12 s tiene que sonar «¿Estás bien?»; «Estoy bien» lo corta, y sin tocar nada el otro teléfono recibe el aviso con la ubicación al minuto. Caminar, correr y saltar con el teléfono en el bolsillo no tienen que disparar nada.


## 14. Viajes: vehículo, avisos de llegada, velocidad y dónde bajaste (pedidos del dueño, 2026-12-16)

- **Internet sin nadie cerca (arreglo):** la posición periódica solo salía con algún compañero conectado por Nearby; ahora sale también con el relevo andando (`69ddb5a9` y el arreglo de `requestBeacon` en la etapa 1).
- **E1, vehículo:** `VehicleReceiver` (transiciones IN_VEHICLE de Google Play, `play-services-location` 21.4.0, permiso de actividad física; con la app cerrada). En un vehículo la posición del grupo sale cada 30 s en vez de cada 3 min. No distingue auto, micro ni tren.
- **E2, lugares para el servicio:** `group/arrivalPlaces.ts` arma una lista del país actual (localidades de pueblo para arriba, aeropuertos con código, terminales de ómnibus y estaciones de servicio) y la pasa al servicio (`GroupPlaces.java`, archivo `group-places.txt`) solo si cambió. Aeropuertos y terminales salen de Cercanos → «Aeropuertos y terminales» (`transport-<país>.json`).
- **E3, avisos de llegada:** `TripWatch.java`. Vuelo: estaba a menos de 3 km de un aeropuerto y una posición posterior cae a menos de 3 km de otro, a más de 100 km y a más de 150 km/h de promedio → «Alan llegó del aeropuerto EZE a MDZ» (el código es el de OpenStreetMap: Mendoza es MDZ). Viaje largo: desde que sube; si bajó y vuelve a subir antes de 20 min (1 h en una estación de servicio, a menos de 150 m), sigue el mismo viaje; si duró más de 3 h, llegó a la terminal de ómnibus a menos de 300 m de donde bajó o a la localidad más cercana (30 km) → «Alan llegó a Hurlingham, Buenos Aires». Mensaje `arrival` (10): un byte (1 lugar, 2 vuelo) y el texto (vuelo: «de\na»). El estado sobrevive a un reinicio del servicio. JUnit `TripWatchTest`.
- **E4:** interruptor «Avisos de llegada» por grupo, **prendido por defecto** (solo la APK; pide el permiso de actividad física). Velocidad de los compañeros en su ficha del mapa («Va a 85 km/h»), desde 10 km/h y con posición de 5 min o menos (dos últimas posiciones, `speedKmh`).
- **E5, dónde bajaste:** al bajar de un vehículo, `VehicleReceiver` guarda la posición (haya grupo o no; se registra al abrir la app). En Buscar cercanos: «Dónde bajaste del vehículo» con hora, precisión, distancia, «Ir hacia acá» y «Borrar». Con la app cerrada necesita el permiso de ubicación «todo el tiempo»: la tarjeta lo pide (botón «Permitir la ubicación todo el tiempo» mientras falte, y seguido del de actividad física al activarla), con el mismo plugin que la grabación.
- **Vuelos a cualquier país (pedido del dueño):** los aeropuertos salen de la lista mundial de OurAirports que trae la APK (`assets/airports.txt`, 4134 con código IATA y vuelos regulares; no del país elegido). Si el aeropuerto de llegada es de otro país que el de salida: «Alan aterrizó en Madrid (MAD), España» (tipo 3 del mensaje: «aeropuerto\npaís\nciudad»; el país se traduce en el teléfono que recibe). Sin ciudad: «Alan aterrizó en España (MAD)». En el mismo país sigue «llegó del aeropuerto EZE a MDZ». **Por tierra a otro país:** la APK trae las ciudades de GeoNames de más de 5.000 habitantes (`assets/cities.txt`); si la ciudad más cercana a donde bajó (50 km) es de otro país que el elegido, o no hay localidad de la app a 30 km, «Alan llegó a Valparaíso, Chile» (tipo 4: «ciudad\npaís»). La web le pasa el país elegido al servicio (línea `h`).
- **Barco (pedido del dueño):** Android no tiene una actividad «en barco»; sale de las terminales de ferry de Cercanos → Transporte (`amenity=ferry_terminal`, línea `p` al servicio). De una terminal a otra a más de 10 km en menos de 48 h, con las posiciones del medio a menos del 10 % del largo (mínimo 1 km) de la línea recta → «Alan llegó en barco a Colonia del Sacramento, Uruguay» (tipo 5: «lugar[\npaís]»). Sin posiciones en el medio (sin señal en el barco) se da por bueno: puede confundir un viaje en auto entre dos puertos sin señal en el camino. Las terminales son solo de los países de la app.
- **Íconos en el mapa:** la posición lleva un byte 17 con el modo (1 vehículo, 2 avión desde 60 m/s, 3 barco: `TripWatch.onBoat`, a más de 1 km de la terminal y a más de 8 km/h sin vehículo); a pie no va (17 B, compatible con la 0.178.0). El mapa dibuja el auto, el avión o el barco de Lucide dentro del punto de color en vez de las iniciales.
- **Atajos:** la llegada usa solo las posiciones periódicas (sin ubicación compartida no hay aviso); la terminal es «donde bajó» (si tomó un taxi enseguida, el viaje sigue y avisa al llegar a destino); un vuelo con escala avisa cada tramo; la tarjeta de dónde bajaste también marca la parada del colectivo.
- **Para probar:** un viaje en auto o micro de más de 3 h con un grupo activo (el otro teléfono recibe «llegó a…» unos 20 min después de bajar); en un auto, que el compañero vea la velocidad y el punto se mueva cada 30 s; bajar del auto y abrir Buscar cercanos; un vuelo cuando se pueda.
