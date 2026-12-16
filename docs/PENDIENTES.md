# Pendientes de VikArg

> **Para arrancar una sesión se lee solo este archivo y `git log --oneline -15`.** No se lee el histórico ni se verifica cada pendiente contra el código: se verifica **solo el que elija el dueño**, cuando se empieza a trabajar en él. Este archivo tiene que quedar **por debajo de ~8 KB** (unos 2.500 tokens). El porqué y las cuentas están en `docs/COLABORAR.md` §9.

## RELEVO (2026-12-16, 0.177.0)

- **Redmi:** quedó con adb por Wi-Fi abierto en el puerto 5555 (192.168.100.230) hasta reiniciarlo.
- **Última publicada: 0.177.0** (2026-12-15, APK en la release, servidor desplegado). Avisos de actualización de la 0.168.0 en adelante sin mandar (faltan los textos es/en). El RELEVO hasta acá está en el histórico («RELEVO hasta el 2026-12-15»).
- **Sin publicar (e2e completa 2026-12-16: 248 de 249; «mapas offline» falló una vez y pasó sola, intermitente):** apicultura en Granja y su pasada de UX (punto 23), botones «Volver» en Granja, recomendación de Fuego (`d2357195`) celular a celular etapa 1 probada en los dos teléfonos y el arreglo del logo de la APK (punto 13, logo confirmado en el Redmi); «Llegaste» ya no esconde el mapa en Ir a un punto.
- **Celular a celular, etapa 2 (punto 13), probada en los dos teléfonos (falta la reconexión con la app cerrada):** E1 recibir con la app cerrada (almacén nativo, `drain`, notificación nativa) y E2 alarma para «Necesito ayuda» (suena en silencio, repite hasta verla). Qué probar: `docs/investigaciones/celular-a-celular.md` §9.
- **Celular a celular, etapa 3 (punto 13), hecha, falta probarla en los teléfonos:** E1 compañeros en el mapa (capa, ficha, «Ir hacia acá», «Ver a todos») y E2 la posición propia cada 3 min desde el servicio nativo, también con la app cerrada, con interruptor «Compartir mi ubicación». APK instalada en el Motorola y el Redmi; qué probar en `docs/investigaciones/celular-a-celular.md` §10.
- **Farmacias:** Rosario y San Luis vencen el **2026-12-31** (bajar los de 2027). Pedidos en espera y sin enviar: ver el histórico.
- **Servidor:** `gdacs` da timeout en cada reinicio de producción; `cyano-pba` caída en el origen desde el 2026-12-05.
- **Guardia pausada:** `.claude/hooks/guardia.pausada` (local); borrarlo la reactiva.
- **Para publicar:** después de la release, `cd app && bash scripts/publish-apk.sh` (el último commit tiene que ser «Versión X»). Antes, sacar `app/test-results/` sin seguimiento y `app/e2e-results/`.

## Abiertos (lista numerada para elegir)

Cada punto dice qué es y qué falta. Entre comillas, el título para buscar el detalle en `docs/PENDIENTES-HISTORICO.md` con `grep -n` (leé solo esas líneas).

**Probar en el Motorola** (el código ya está; falta verlo andar en un teléfono real):
1. **Banda de pulso:** que arranque sola, sin abrir la app original (`de327e22`, escaneo antes de reconectar). «Banda de pulso JetBlack: probada».
3. **Varios ya publicados:** que el radar no borre una lluvia grande, la lluvia estimada con radar, «Borrar todos mis datos», restaurar un backup sumando, ficha médica («Deshacer», llamar desde la pantalla de bloqueo) y que a las 00 se cierre el día. De la 0.138.0: pasos en el resumen, cianobacterias, planificador, Plagas, avisos de hidroponía con la app cerrada y fotos.
8. **Navegación:** altura de ríos del INA (Rosario o Corrientes), focos de calor, ríos de Uruguay, aviso de crecida y descarga parcial. «Hay que probar en un celular real».
12. **Radio AM/FM:** que siga sonando con la pantalla apagada y que «Abrir la radio» abra la app de radio del teléfono.
16. **Ozono y UV:** ver la capa del mapa del clima y revisar cómo queda el crédito de Copernicus. Opcional: aviso cuando el UV esté alto.
17. **Alertas por waypoint:** crecida, aire y humo, y tsunami en el mapa.
19. **Senderos y pasos de frontera:** verlos en el mapa y el buscador. Opcional: achicar los senderos de Perú (8,8 MB).
25. **«Mañana en casa»** en el resumen del día: «Probar en 1 minuto», con y sin internet. «Resumen del día».
26. **Balanza Xiaomi:** pesarse y ver la composición (grasa, músculo). «Balanza Xiaomi».
27. **Desnivel con el terreno:** perfil y altímetro con la altura del suelo. «Etapa C1».
28. **Línea de tiempo en el mapa:** reproducir una salida (vista desde atrás y panorámica 3D). Al final de «Desnivel con el terreno».
29. **Vehículo en una caminata:** que avise si subís a un colectivo, con la pantalla apagada. «Vehículo durante un entrenamiento».
21. **Propagación de HF por banda** (publicada): verla en el Motorola (también en modo rojo) y compararla con lo que se escucha; desde el 14/12 revisar el ciclo medido; confirmar qué reconocimiento piden GIRO e INGV.
22. **Farmacias de turno:** lo relevado está hecho (ver RELEVO); falta verlo en el Motorola. Los meses con OCR los arma solo el servidor (`pharmacy/laPlata.ts`, `zarate.ts`, `santaFe.ts`, `ushuaiaOcr.ts`); a mano solo San Luis (DOCX en enero). Si llega el correo de la vigilancia, revisar esa fuente. **Sin hacer:** Mendoza y Salta esperan un pedido; Escobar afuera (robots.txt).
13. **Celular a celular sin señal:** etapas 0 y 1 hechas; resultados en `docs/investigaciones/celular-a-celular.md` §7 y §8. **Etapa 1 probada en el Motorola y el Redmi (2026-12-16):** crear y unirse con QR, mensajes, avisos, «Necesito ayuda» con ubicación y mapa, barra fina con «N nuevos» (roja si es importante), notificación, Pausar, nombres repetidos con marca, reenvío de lo propio de los últimos 30 min al reconectarse o reabrir la app. Conexión: arranca en BLE y escala al modo común al primer corte o a los 45 s sin conectar (BLE se traba); en el común, 12 min sin cortes en modo avión y sin «Solicitud de vinculación». **Sigue:** la etapa 2 (falta la reconexión con la app cerrada, §9), la etapa 3 (hecha, falta probarla en los teléfonos, §10), alcance en campo abierto, 3+ teléfonos, malla (etapa 4) e internet como complemento cuando haya conexión (etapa 4b, decisión del 2026-12-16, §5 «Privacidad»). Al terminar, «Olvidar» el Motorola en el Bluetooth del Redmi.

**Con fecha o esperando a alguien:**
2. **Alertas biológicas:** el **18/12/2026** revisar que vuelvan las playas de Rio Grande do Sul (FEPAM) y la capa de Paraná (IAT).
14. **Lo decidís vos o un tercero:** mandar los correos de permiso de datos, probar alguna vez la copia paga (`VITE_COMMERCIAL=1`), consultar al abogado y escribir en español el texto de las versiones en GitHub. «Riesgos que decidir».
5. **Pedidos de datos de geología:** mandar los borradores de Uruguay, Perú, Brasil y Chile (`~/vikarg-fishing-work/geologia/pedidos.md`, nada enviado).
7. **Refugios y Anclajes en nieve:** que un guía argentino revise los números marcados «sin confirmar».

**Trabajo por hacer en el código o los datos:**
4. **Nudos:** revisar un trabajo guardado a medias (`git stash`: dinámico, mula, cornamusa), rehacer bien la silla de bombero, dibujar los pasos del ocho de dos gazas y las ataduras diagonal y de frapeo. «PRIMERA TAREA al reiniciarse».
9. **Datos sueltos:** caza de Formosa (Disp. 28/2012) sin norma nueva ni confirmación (falta el pedido al organismo, `fauna/faltantes-2026-11-29/pedidos.md` §4).
10. **Ideas de Navegación:** pronóstico de altura de ríos del INA, caudales y marea del Río de la Plata con viento.
15. **Otros países:** las serpientes peligrosas y las palabras con que se distingue ciudad de campo siguen pensadas para Argentina; faltan obras sociales de BO, PE, PY y BR y la radio pública de Bolivia (`cobertura-por-pais.md`).
18. **Zonas peligrosas:** CABA está; faltan el resto de Argentina por departamento, Uruguay, Rio de Janeiro y Chile (`zonas-peligrosas.md`).
23. **Apicultura en Granja** (decisiones del dueño, 2026-12-15): **hecha, sin publicar** (E1 datos, E2 revisión y tratamiento, E3 avisos dentro de la app, E4 cuaderno en CSV, nota de NOA, NEA y Cuyo en el calendario). Falta la e2e completa y verla en el Motorola. Afuera por decisión: floración, otros países, lista de acaricidas, cera y propóleos. «Granja: apicultura».
24. **Rutas en auto:** etapas 1 a 5 hechas y publicadas (las autopistas no cuentan al esquivar barrios, decisión del dueño). Falta probar manejando de verdad en el Motorola (pantalla completa en dos pasos, «Ir al inicio, auto» en montaña) y medir memoria al unir varias provincias; tiempos medidos en «Rutas en auto: velocidad y actualización».

## Cómo mantener este archivo

- Al terminar un pendiente, sacalo de la lista y anotá en el RELEVO una línea con el commit. El detalle largo (archivos, datos, fuentes, decisiones) va **al principio del histórico**, no acá.
- Un pendiente nuevo es **una línea** acá, con su detalle en el histórico.
- El RELEVO es corto: qué se publicó, qué quedó a medias y qué agentes dejaron archivos.
