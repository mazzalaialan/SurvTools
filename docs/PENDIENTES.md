# Pendientes de VikArg

> **Para arrancar una sesión se lee solo este archivo y `git log --oneline -15`.** No se lee el histórico ni se verifica cada pendiente contra el código: se verifica **solo el que elija el dueño**, cuando se empieza a trabajar en él. Este archivo tiene que quedar **por debajo de ~8 KB** (unos 2.500 tokens). El porqué y las cuentas están en `docs/COLABORAR.md` §9.

## RELEVO (2026-12-11, 0.168.0)

- **Última publicada: 0.168.0** (`e8912c4f`, 2026-12-11; servidor desplegado y healthy con Tesseract/poppler/qpdf, APK en la release): calendarios del mes en el servidor con OCR (Ushuaia, La Plata, Zárate, Lima, Santa Fe, Santo Tomé, Formosa) y sin OCR (Santa Rosa, General Pico); vigilancia por correo (`pharmacy/watch.ts`); farmacias de 24 h en Buscar cercanos y el mapa. En producción armó 9 meses sin fallas; `moreno` sigue con HTTP 500. Aviso de actualización sin mandar (faltan los textos es/en).
- **Servidor desplegado el 2026-12-11** (`5735aaf7` y después `bc9b8edc`, sin versión nueva): «Avisos recibidos», avisos cifrados y HF. e2e 235/238 (`maps.spec.ts:1092`, barrios de Chile, intermitente: falla 1 de cada 2). La APK de prueba está instalada en el Motorola; la release lleva la APK vieja hasta la próxima versión.
- **Punto 30 hecho** (avisos cifrados de la APK; servidor desplegado, falta publicar la APK con la próxima versión): `7fdc8a07` (servidor, clave por teléfono y `pushNotice` compartido) y `abd2d3ad` (`PushCipherService`). Probado en el Motorola (2026-12-11). Detalle en el histórico.
- **Sin publicar (APK):** «Traer del reloj» une las partes de una salida y crea actividades con salidas que grabó solo el reloj (`a248a3a7`, `e9d9d7fb`, probado); banda de pulso con escaneo antes de reconectar (`de327e22`, sin probar). Falta la e2e completa antes de publicar.
- **Verificar el 12/12:** que corra la vigilancia de farmacias por correo y la advertencia de pesca de `dgbyf.gob.ar`.
- **Interior de Formosa** (13 localidades; `71c14070`, `92e17380`): PDF con texto, sin OCR; 48 de 90 ubicadas. Sin publicar.
- **Farmacias, siguiente:** Rosario y San Luis vencen el **2026-12-31** (bajar los de 2027); La Mendieta (Jujuy) sin farmacias en la fuente.
- **Farmacias en espera:** Morón, Colegio provincial y Merlo (`pedidos-farmacias.md` §7 a §9); sin enviar: Lanús, Córdoba y 8 provincias (§10 a §12); CABA por TAD (EX-2026-118636522- -APN-DNPAIP#AAIP, plazo ~2027-01-04). Hacia el **2027-01-20**, analizar si los grupos del histórico se repiten.
- **Otros pedidos:** SOHMA (Uruguay, 2026-12-07) en espera; sin enviar: Marinha de Brasil (`avisos-marinos-brasil.md`).
- **Servidor:** `gdacs` da timeout en cada reinicio de producción (mirar si el plazo es corto). `cyano-pba` caída en el origen desde el 2026-12-05 (vuelve sola).
- **HF (punto 21):** servidor desplegado el 2026-12-11 (`bc9b8edc`, base en la 19; `/api/hf` con 5 ionosondas). Etapa 2 (grilla por banda en Radio, cerca y lejos, sin conexión) hecha y sin publicar; e2e propia en `weather.spec.ts`. El ciclo del día propio aparece a los 3 días de lecturas.
- **Guardia pausada:** `.claude/hooks/guardia.pausada` (local); borrarlo la reactiva.
- **Para publicar:** después de la release, `cd app && bash scripts/publish-apk.sh` (el último commit tiene que ser «Versión X»). Antes, sacar `app/test-results/` y `app/e2e-results/` (no tiene que haber archivos sin seguimiento).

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

**Con fecha o esperando a alguien:**
2. **Alertas biológicas:** el **18/12/2026** revisar que vuelvan las playas de Rio Grande do Sul (FEPAM) y la capa de Paraná (IAT).
13. **Celular a celular sin señal:** espera que consigas un segundo teléfono para probar.
14. **Lo decidís vos o un tercero:** mandar los correos de permiso de datos, probar alguna vez la copia paga (`VITE_COMMERCIAL=1`), consultar al abogado y escribir en español el texto de las versiones en GitHub. «Riesgos que decidir».
5. **Pedidos de datos de geología:** mandar los borradores de Uruguay, Perú, Brasil y Chile (`~/vikarg-fishing-work/geologia/pedidos.md`, nada enviado).

**Trabajo por hacer en el código o los datos:**
4. **Nudos:** revisar un trabajo guardado a medias (`git stash`: dinámico, mula, cornamusa), rehacer bien la silla de bombero, dibujar los pasos del ocho de dos gazas y las ataduras diagonal y de frapeo. «PRIMERA TAREA al reiniciarse».
6. **Huerta:** confirmar con INTA/ProHuerta datos sin fuente (36 plagas, polilla de la papa, calorías de 9 cultivos, norma de la langosta).
7. **Refugios y Anclajes en nieve:** que un guía argentino revise los números marcados «sin confirmar».
9. **Datos sueltos:** temperaturas límite de burro, mula, pato, ganso, pavo, llama y alpaca; caza de Mendoza y Formosa; zonas de Tucumán sin ubicar; fotos de frutos comestibles.
10. **Ideas de Navegación:** pronóstico de altura de ríos del INA, caudales y marea del Río de la Plata con viento.
15. **Otros países:** las serpientes peligrosas y las palabras con que se distingue ciudad de campo siguen pensadas para Argentina; faltan obras sociales de BO, PE, PY y BR y la radio pública de Bolivia (`cobertura-por-pais.md`).
18. **Zonas peligrosas:** CABA está; faltan el resto de Argentina por departamento, Uruguay, Rio de Janeiro y Chile (`zonas-peligrosas.md`).
21. **Propagación de HF por banda:** etapas 1 y 2 hechas (ver RELEVO); falta verla en el Motorola, crédito en `FUENTES` (hecho) y confirmar qué piden GIRO e INGV.
22. **Farmacias de turno:** lo relevado está hecho (ver RELEVO); falta verlo en el Motorola. Los meses con OCR los arma solo el servidor (`pharmacy/laPlata.ts`, `zarate.ts`, `santaFe.ts`, `ushuaiaOcr.ts`); a mano solo San Luis (DOCX en enero). Si llega el correo de la vigilancia, revisar esa fuente. **Sin hacer:** Mendoza y Salta esperan un pedido; Escobar afuera (robots.txt).
23. **Apicultura en Granja:** colmenas, revisiones, cosecha de miel y enfermedades (sin analizar). «Granja: apicultura».
24. **Rutas para auto sin internet:** se puede hacer por provincia (`tools/route-graph/`). «Rutas por calles sin conexión».

## Cómo mantener este archivo

- Al terminar un pendiente, sacalo de la lista y anotá en el RELEVO una línea con el commit. El detalle largo (archivos, datos, fuentes, decisiones) va **al principio del histórico**, no acá.
- Un pendiente nuevo es **una línea** acá, con su detalle en el histórico.
- El RELEVO es corto: qué se publicó, qué quedó a medias y qué agentes dejaron archivos.
