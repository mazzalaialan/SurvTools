# Servidor VikArg — Guía de instalación

El servidor es **opcional**. La app funciona completa sin él; el servidor agrega:

- **Notificaciones push confiables:** avisos de vencimiento aunque la app esté cerrada.
- **Avisos de lluvia y rayos con la app cerrada:** en tus waypoints con aviso y donde estás.
- **Avisos de peligros naturales** (sismos, incendios, inundaciones, ciclones, erupciones) cerca de esos lugares y de donde guardás reserva.
- **Avisos de la huerta con la app cerrada:** helada, riego y tareas.
- **Biblioteca privada** *(fase Biblioteca)*: tus libros, solo en tu servidor y con clave.
- **Transferencia con código o QR:** pasar el backup a otro dispositivo sin cables.
- **Servir la propia app:** una instalación que no depende de GitHub.

El servidor nunca ve tu inventario. Solo recibe:
- nombre del artículo y fechas de las alertas, para poder notificar;
- para los avisos de lluvia y rayos: nombre y lugar de los waypoints con aviso y, salvo que lo apagues en **Ajustes → Notificaciones**, tu última ubicación conocida. Todo va redondeado a ~1 km y se borra al apagarlo;
- para los peligros cerca de tu reserva: un punto (~1 km) y el nombre de cada ubicación del inventario con waypoint donde hay algo guardado;
- para la huerta: un punto por lugar (~1 km; los canteros a menos de 1 km son un solo lugar), los nombres de los cultivos al aire libre y desde qué mínima se queman, los datos del riego y el texto de las tareas;
- backups que llegan **ya cifrados** y se borran al descargarlos o a las 24 h.

---

## Requisito: HTTPS

Los navegadores solo permiten notificaciones push y conexiones desde una app HTTPS hacia un servidor también HTTPS. El servidor necesita:

1. **Una máquina siempre encendida con Docker:** un VPS, una mini PC en tu casa, una Raspberry Pi 4/5, etc.
2. **Un dominio o subdominio** que apunte a esa máquina (ej.: `vikarg.tudominio.com`).
3. **Los puertos 80 y 443 abiertos** hacia la máquina. Si está en tu casa, redirigilos en el router.

Con eso, el `docker-compose.yml` incluido obtiene y renueva el certificado HTTPS solo, con Caddy y Let's Encrypt.

> **¿Sin IP pública o sin poder abrir puertos?** Se puede exponer con un túnel, como Cloudflare Tunnel o Tailscale Funnel. Funciona, pero agrega un intermediario externo. Esta guía cubre la opción directa.

---

## Instalación

```bash
git clone https://github.com/mazzalaialan/SurvTools.git
cd SurvTools/deploy
cp .env.example .env
nano .env            # completar DOMAIN (el mail es opcional)
docker compose up -d --build
```

Verificación: abrí `https://TU_DOMINIO/api/health`. Tiene que responder algo como:

```json
{ "ok": true, "version": "0.1.0", "vapidPublicKey": "B…" }
```

La app queda servida en `https://TU_DOMINIO/` y se puede instalar desde ahí.

## Conectar la app

1. En la app: **Ajustes → tocá 7 veces el número de versión** (la sección «Conexiones» está oculta a propósito: es configuración interna) o abrí `#/settings?conexiones=1`. Después **Conexiones → Servidor VikArg**, poné `https://TU_DOMINIO` y tocá **Probar conexión**.
2. **Guardar.**
3. **Ajustes → Notificaciones → Activar notificaciones** y aceptá el permiso.
4. Tocá **Probar**: tiene que llegar una notificación.

---

## Variables de entorno

| Variable | Por defecto | Descripción |
|---|---|---|
| `PORT` | `8080` | Puerto interno del servidor |
| `DATA_DIR` | `/data` | Dónde se guarda la base SQLite |
| `VAPID_SUBJECT` | `https://DOMAIN` (con el compose) | Contacto que exige Web Push (`mailto:` o `https:`). Sin mail se usa la URL del servidor; Let's Encrypt tampoco lo necesita |
| `ALLOWED_ORIGINS` | `*` | Orígenes permitidos (CORS), separados por coma |
| `TRANSFER_MAX_MB` | `50` | Tamaño máximo de un backup transferido |
| `TRANSFER_TTL_HOURS` | `24` | Validez de un código de transferencia |
| `SCHEDULER_INTERVAL_MINUTES` | `10` | Cada cuánto revisa si hay avisos para enviar |
| `APP_DIR` | `/srv/public` | Carpeta de la PWA a servir; vacío = no servirla |
| `WEATHER_URL` | `https://api.open-meteo.com` | Pronóstico para los avisos de lluvia (API compatible con Open-Meteo; puede ser una instancia propia) |
| `RAIN_INTERVAL_MINUTES` | `15` | Cada cuánto revisa la lluvia en los lugares con aviso |
| `RAIN_HERE_MAX_AGE_HOURS` | `24` | Hasta qué antigüedad usa la última ubicación conocida para "donde estoy" (lluvia y rayos) |
| `HAZARDS_ENABLED` | `true` | Avisos de peligros naturales cerca (sismos de USGS y eventos de GDACS). |
| `COMMERCIAL` | (vacío) | Con `1` (copia paga, con publicidad o institucional) el servidor no usa las fuentes de uso no comercial: hoy, la crecida pronosticada de GloFAS (`server/src/flood/`) y la calidad del aire de CAMS (`server/src/airquality/`), las dos por Open-Meteo. |
| `RAIN_OBSERVED` | `true` | Lluvia estimada con el infrarrojo del GOES-19 en los avisos (además del pronóstico) |
| `RADAR_SINARAME` | `true` | Imágenes de los 19 radares argentinos (SINARAME) para el mapa (`/api/radar`) y para el doble chequeo de avisos de lluvia; **siempre**, sin esperar a que alguien las pida: una imagen nueva por radar cada 10 minutos (~0,5 MB por vuelta con los 19), que descarta avisos sin eco cerca (`rain/radarCheck.ts`, `/api/radar/check`) |
| `RADAR_REFRESH_MIN` | `10` | Cada cuántos minutos se busca una imagen nueva de cada radar (sale una cada 10; mínimo 5) |
| `RADAR_PAUSE_MS` | `300` | Pausa entre pedidos al servicio de radares, en milisegundos (cortesía con un servicio público) |
| `RADAR_BASE_URL` | `https://radares.hidricosargentina.gob.ar` | Dirección del visor de radares |
| `RATE_RADAR_PER_MIN` | `120` | Tope de pedidos por minuto y por IP a `/api/radar` |
| `LIGHTNING_ENABLED` | `true` | Avisos de rayos (GOES-19 GLM); `false` los apaga |
| `LIGHTNING_INTERVAL_SECONDS` | `20` | Cada cuánto busca rayos nuevos (el satélite saca un archivo cada 20 s) |
| `LIGHTNING_FILES_PER_POLL` | `3` | Archivos que lee como mucho por pasada (si se atrasa, se pone al día) |
| `LIGHTNING_PARTIAL` | `true` | Bajar solo las coordenadas de los rayos de cada archivo (~36 KB, ~155 MB por día con los tres por minuto); `false` baja el archivo completo (~380 KB, ~1,6 GB por día) |
| `LIGHTNING_RADIUS_KM` | `30` | Distancia para avisar de rayos |
| `LIGHTNING_NOTIFY_EVERY_MIN` | `30` | Como mucho un aviso de rayos por lugar en estos minutos mientras la tormenta sigue (antes 10: insistía demasiado) |
| `LIGHTNING_APPROACH_KM` | `10` | Si la tormenta se acercó al menos esto desde el último aviso, avisa de nuevo aunque no hayan pasado los minutos de arriba (pero no antes de 10 minutos) |
| `MAPS_DIR` | `/maps` (con el compose; si no, `DATA_DIR/maps`) | Carpeta con `vector.pmtiles` y `elevation.pmtiles`; vacío = sin mapas |
| `OSM_INDEX_PATH` | `./osm` | (Solo compose) carpeta del host con `around.sqlite`, la base de calles y números (ver «Base de calles y números»), que se monta en `/osm` de solo lectura |
| `OSM_INDEX` | `$DATA_DIR/osm/around.sqlite` | Ruta de esa base dentro del contenedor; vacío, se apaga |
| `MAPS_PATH` | `./maps` | (Solo compose) carpeta del host que se monta en `/maps`, de solo lectura |
| `MAPS_MAX_CONCURRENT` | `48` | Teselas que entrega a la vez; con más responde 503 y la app usa las fuentes públicas un rato |
| `MAPS_MAX_ZONE_TILES` | `60000` | Teselas máximas de una zona que la app baja del servidor |
| `MAPS_MAX_ZONE_MB` | `1500` | MB máximos de una zona que la app baja del servidor |
| `SMTP_URL` | (vacío) | Servidor de correo para avisarte cuando una fuente externa no responde, por ejemplo `smtps://contacto.vikarg%40gmail.com:CONTRASEÑA_DE_APLICACION@smtp.gmail.com:465`. Sin esto, el aviso queda solo en el log y en `/api/health` (`sourcesDown`) |
| `ADMIN_EMAIL` | `contacto.vikarg@gmail.com` | A quién avisar; vacío = a nadie |
| `MAIL_FROM` | el usuario de `SMTP_URL` | Remitente de los avisos |
| `PUBLIC_URL` | (vacío) | Dirección pública del servidor, para el enlace al estado en los mails |

## Mapas offline (opcional)

Con los mapas en el servidor, la app baja de acá las zonas offline en vez de OpenFreeMap y AWS. Así no depende de terceros, y las zonas pueden ser mucho más grandes: los servicios públicos permiten hasta 3.000 teselas o 50 MB por zona, y el servidor deja hasta `MAPS_MAX_ZONE_TILES` y `MAPS_MAX_ZONE_MB`. Sin los archivos, todo sigue como antes.

**Archivos.** En la carpeta `deploy/maps/` (o la que diga `MAPS_PATH`):
- `vector.pmtiles`: el mapa, con el esquema OpenMapTiles, el mismo de OpenFreeMap.
- `elevation.pmtiles`: la elevación en formato Terrarium, la misma de Terrain Tiles (AWS). Sirve para el relieve, las curvas de nivel y la capa de avalanchas.

Puede haber uno solo. Para lo que falte, la app usa las fuentes públicas. Para actualizar el mapa, se reemplaza el archivo: el servidor lo vuelve a abrir solo, sin reiniciar.

**Armar el paquete de Argentina, Chile y Uruguay** (desde una copia del repo, con Node 24+):
```bash
cd server
# Elevación hasta zoom 12: ~160.000 teselas bajadas de AWS Open Data, que permite descarga masiva.
# Se puede cortar y volver a correr; sigue desde donde quedó.
npm run maps:elevation -- --out ../deploy/maps/elevation.pmtiles
# Mapa: Planetiler en Docker. Baja el extracto de Sudamérica de Geofabrik y recorta los tres países.
# Necesita ~10 GB de RAM libres y ~30 GB de disco temporal; tarda de una a varias horas.
npm run maps:vector -- ../deploy/maps
```
Para otra zona: `--bounds oeste,sur,este,norte` en la elevación, y `AREA=` y `BOUNDS=` en el mapa (ver `server/src/maps/build-vector.sh`).
Si `osmdata.openstreetmap.de` (polígonos de agua) no responde, `WATER_URL=` permite usar otra copia, por ejemplo la del Wayback Machine.

**Actualizar el mapa una vez por mes** (era cada 3 meses hasta el 2026-11-13: OpenStreetMap cambia todo el tiempo y con el criterio de 30 días no se reconstruye de más). `server/src/maps/update-maps.sh` compara la fecha del extracto de Geofabrik con la del `vector.pmtiles` y, si hay datos de más de 30 días más nuevos (`MIN_DAYS=`), vuelve a armar el mapa. El archivo se reemplaza recién cuando está completo. La elevación no se regenera, porque Terrain Tiles es un conjunto fijo. Con cron:
```
0 4 1 * * sh /ruta/SurvTools/server/src/maps/update-maps.sh /ruta/SurvTools/deploy/maps
```
El registro queda en `deploy/maps/update.log`. Cada reconstrucción cuesta unas 3 horas de procesador, unos 7 GB de memoria (`MEMORY=7g`) y bajar el extracto de Geofabrik (unos 2 GB): conviene que no coincida con un respaldo ni con otra tarea pesada del servidor.

**Cómo lo usa la app.** En *Ajustes → Conexiones (oculta: 7 toques en la versión) → Bajar los mapas de* se elige entre tres opciones:
- **Automático** (por defecto): pide cada tesela a este servidor. Si no responde, está sobrecargado (503) o no tiene esa zona, la pide a las fuentes públicas, y deja de lado al servidor por un rato (lo que diga `Retry-After`, o 5 minutos). Una zona más grande que el límite público se baja solo del servidor: si falla a mitad de camino, quedan teselas sin bajar y se completa repitiendo la descarga más tarde.
- **Solo mi servidor.**
- **Solo servidores públicos**, como antes.

API: `GET /api/maps` informa los archivos (zooms, zona, fecha) y los límites, y `GET /api/maps/{vector|elevation}/z/x/y` entrega una tesela (204 si no hay datos en ese lugar). Las teselas del mapa salen comprimidas tal como están en el archivo (`Content-Encoding: gzip`).

## Base de calles y números (opcional, para «Mi ubicación»)

Con esta base, «Mi ubicación» da la dirección con la altura, las entrecalles, la ruta y el kilómetro en milisegundos, desde tu servidor, en vez de esperar a los servicios públicos de OpenStreetMap (Overpass), que son lentos o se caen. La app consulta primero `GET /api/osm/around?lat=&lon=` (y, para «Buscar cercanos», `GET /api/osm/nearby?lat=&lon=&radius=&service=`) de tu servidor; si no responde (503 sin base, o sin servidor), usa los servicios públicos como antes.

Se arma con osmium en Docker (no hay que instalar nada) a partir del extracto de Sudamérica que ya baja el mapa:

```sh
sh tools/osm-index/build.sh deploy/maps/planetiler/sources/south_america.osm.pbf deploy/osm
```

Deja `deploy/osm/around.sqlite` (se escribe aparte y se renombra al terminar) y el servidor lo abre al reiniciar. Conviene rehacerla una vez por mes, después de actualizar el mapa (`update-maps.sh` baja el extracto nuevo). Los datos son © colaboradores de OpenStreetMap (ODbL). Detalle en `tools/osm-index/README.md`.

## Mantenimiento

**Actualizar a una versión nueva:**
```bash
cd SurvTools && git pull
cd deploy && docker compose up -d --build
```

> **Actualizá el servidor cada vez que se actualiza la app.** Las versiones nuevas pueden mandar tipos de aviso nuevos (por ejemplo, los faltantes de recomendaciones desde la v0.7.0). Un servidor viejo rechaza la lista completa de avisos y deja de notificar hasta que se lo actualice.

**Backup del servidor:** todo está en el volumen `vikarg-data`, en el archivo `vikarg.db`. Ahí están las claves VAPID; si se pierden, cada dispositivo tiene que volver a activar las notificaciones. Los datos de la app **no** están en el servidor: el backup de la app se hace desde la app.

**Respaldo diario cifrado (desde el 2026-12-07):** `server/src/backup/backup.sh` copia la base (con `VACUUM INTO`, sin parar el servidor) y las carpetas de trabajo que se le pasen (hoy `~/vikarg-fishing-work`, material bajado a mano) a un repositorio de **restic** (cifrado, con versiones: 7 diarias, 4 semanales y 6 mensuales) en un remoto de **rclone** (Google Drive del dueño, alcance `drive.file`: solo ve lo que sube rclone). Lo que se regenera (mapas, calles, paquetes) no se respalda. Configuración en `~/.config/vikarg-backup/` (`restic-pass` es la clave: **sin ella el respaldo no sirve, hay que tener una copia fuera del equipo**; registro en `backup.log`). rclone 1.76 está en `~/.local/bin` (binario oficial). Restaurar:

```sh
export RESTIC_REPOSITORY=rclone:gdrive:vikarg-backup RESTIC_PASSWORD_FILE=~/.config/vikarg-backup/restic-pass
restic -o rclone.program=$HOME/.local/bin/rclone snapshots
restic -o rclone.program=$HOME/.local/bin/rclone restore latest --target /tmp/restaurado
```

Corre todos los días a las 3 con cron (`flock` evita que arranque si el anterior sigue):

```
0 3 * * * flock -n $HOME/.config/vikarg-backup/.lock sh $HOME/vikarg/server/src/backup/backup.sh $HOME/vikarg-fishing-work $HOME/vikarg-library $HOME/EAAM
```

**client_id propio de Drive (desde el 2026-12-07):** con el compartido de rclone, Drive cortaba por límite de pedidos (`RATE_LIMIT_EXCEEDED`) y el respaldo no llegaba a guardar la copia. Se creó uno propio en Google Cloud (proyecto «vikarg-backup», Google Drive API habilitada, app **publicada en producción** para que el permiso no venza a los 7 días, cliente «App de escritorio») y se cargó con `rclone config update gdrive client_id … client_secret …` (pide autorizar en el navegador de esta máquina). Si vuelve a fallar por autorización: `rclone config reconnect gdrive:`.
