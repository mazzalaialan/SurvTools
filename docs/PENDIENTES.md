# Pendientes de VikArg

> **Para arrancar una sesión se lee solo este archivo y `git log --oneline -15`.** No se lee el histórico ni se verifica cada pendiente contra el código: se verifica **solo el que elija el dueño**, cuando se empieza a trabajar en él. Este archivo tiene que quedar **por debajo de ~8 KB** (unos 2.500 tokens). El porqué y las cuentas están en `docs/COLABORAR.md` §9.

## RELEVO (2026-12-10, 0.166.0)

- **Última publicada: 0.166.0** (`408718a3`, 2026-12-10; servidor desplegado y healthy, APK en la release): Tucumán sin conexión, farmacias «solo hoy» (`/api/pharmacy/today`, verificado con las 3 listas) y geología de Chile (base 1:1 M en la app; detalle de las cartas desde `/data/geology/cl-detail.json.gz`, ya copiado al volumen de producción y verificado en Chañaral). La carpeta de trabajo de las cartas quedó en 171 MB (sin las descargas).
- **Sin publicar: capa «Farmacias de turno» del mapa principal** (punto 22, etapa 5; 2026-12-11): de turno ahora y de 24 horas, con ficha, «Cómo llegar» y «Otra app». E2e: `maps.spec.ts -g "farmacias de turno"`.
- **Sin publicar: Tandil (13), San Luis (15, de 8 a 24) y San Fernando (17)** sin conexión (2026-12-11; `TANDIL`, `SAN_LUIS`, `SAN_FERNANDO` en tools/pharmacy-duty). La app suma `exceptions` (días fuera del ciclo) y `endHour` (de 0 a 8 San Luis no tiene de turno). San Luis: solo 15 de 74 ubicadas; renovar el DOCX en enero.
- **Farmacias, fuentes que siguen** (`investigaciones/farmacias-relevamiento-ba-2026-12-11.md` y `…-provincias-…`): La Plata (16, PDF mensual), Zárate y Lima (26, imagen), Rawson (8), Rada Tilly (6); por mes: Río Negro (24 localidades), Chubut, Ushuaia, Balcarce, Trenque Lauquen, Florencio Varela. «Derechos reservados» al pie: se usan con crédito. Escobar afuera (robots.txt).
- **Farmacias en espera:** filial Morón, Colegio provincial y filial Merlo (2026-12-10, `pedidos-farmacias.md` §7 a §9); CABA por TAD (EX-2026-118636522- -APN-DNPAIP#AAIP, plazo ~2027-01-04). Rosario vence el **2026-12-31**. Hacia el **2027-01-20**, analizar si los grupos del histórico se repiten.
- **Otros pedidos:** SOHMA (Uruguay, 2026-12-07) en espera; sin enviar: Marinha de Brasil (`avisos-marinos-brasil.md`).
- **Servidor:** `gdacs` da timeout en cada reinicio de producción (mirar si el plazo es corto). `cyano-pba` caída en el origen desde el 2026-12-05: se sirve lo del 26/11 y vuelve sola (`FUENTES-DE-DATOS.md`).
- **Guardia pausada:** `.claude/hooks/guardia.pausada` (local); borrarlo la reactiva.
- **Para publicar:** después de la release, `cd app && bash scripts/publish-apk.sh` (el último commit tiene que ser «Versión X»). Antes, sacar `app/test-results/` y `app/e2e-results/` (no tiene que haber archivos sin seguimiento).

## Abiertos (lista numerada para elegir)

Cada punto dice qué es y qué falta. Entre comillas, el título para buscar el detalle en `docs/PENDIENTES-HISTORICO.md` con `grep -n` (leé solo esas líneas).

**Probar en el Motorola** (el código ya está; falta verlo andar en un teléfono real):
1. **Banda de pulso (JetBlack):** grabar un entrenamiento, cerrar la app y ver que el pulso se siga guardando; después, una salida real de 20-30 min. Si no hace contacto, la banda manda 0.
3. **Varios ya publicados:** que el radar no borre una lluvia grande, la lluvia estimada con radar, «Borrar todos mis datos», restaurar un backup sumando, ficha médica («Deshacer», llamar desde la pantalla de bloqueo) y que a las 00 se cierre el día. De la 0.138.0: pasos en el resumen, cianobacterias, planificador, Plagas, avisos de hidroponía con la app cerrada y fotos.
8. **Navegación:** altura de ríos del INA (Rosario o Corrientes), focos de calor, ríos de Uruguay, aviso de crecida y descarga parcial. «Hay que probar en un celular real».
11. **Reloj (Health Connect):** grabar una salida con teléfono y reloj a la vez y probar «Traer del reloj».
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

**Trabajo por hacer en el código o los datos:**
4. **Nudos:** revisar un trabajo guardado a medias (`git stash`: dinámico, mula, cornamusa), rehacer bien la silla de bombero, dibujar los pasos del ocho de dos gazas y las ataduras diagonal y de frapeo. «PRIMERA TAREA al reiniciarse».
5. **Geología de Chile:** publicado en la 0.166.0. Base 1:1.000.000 oficial de SERNAGEOMIN en la app; cartas 1:100.000 y 1:250.000 (102, casi todas del norte) servidas como detalle desde `<DATA_DIR>/geology/cl-detail.json.gz` (se arma con `tools/geology-data/build-cl-sheets.mjs`). Falta: verlo en el mapa con una zona del norte bajada. Falta mandar los pedidos de datos de los otros países (`~/vikarg-fishing-work/geologia/pedidos.md`).
6. **Huerta:** confirmar con INTA/ProHuerta datos sin fuente (36 plagas, polilla de la papa, calorías de 9 cultivos, norma de la langosta).
7. **Refugios y Anclajes en nieve:** que un guía argentino revise los números marcados «sin confirmar».
9. **Datos sueltos:** temperaturas límite de burro, mula, pato, ganso, pavo, llama y alpaca; caza de Mendoza y Formosa; zonas de Tucumán sin ubicar; fotos de frutos comestibles.
10. **Ideas de Navegación:** pronóstico de altura de ríos del INA, caudales y marea del Río de la Plata con viento.
15. **Otros países:** las serpientes peligrosas y las palabras con que se distingue ciudad de campo siguen pensadas para Argentina; faltan obras sociales de BO, PE, PY y BR y la radio pública de Bolivia (`cobertura-por-pais.md`).
18. **Zonas peligrosas:** CABA está; faltan el resto de Argentina por departamento, Uruguay, Rio de Janeiro y Chile (`zonas-peligrosas.md`).
21. **Propagación de HF por banda** en Radio: qué bandas andan a cada hora (sin analizar).
22. **Farmacias de turno:** hechas y sin publicar: la capa del mapa, y Tandil, San Luis y San Fernando (falta verlas en el Motorola). Lo que sigue, en orden: (a) **Rawson/Playa Unión (8) y Rada Tilly (6)**, ciclo fijo del XLS mensual de Chubut (`…-provincias-…` §A2); (b) **Jujuy «solo hoy»** con coordenadas, en el servidor (§B1); (c) **La Plata con ciclo de 16** sin conexión, cruzando el PDF mensual con la lista del día (`…-ba-…` §1.2); (d) por mes en el servidor: Río Negro (24 localidades, §A4), Trelew/Madryn/Esquel/Comodoro (§A3), Ushuaia (§A5), Balcarce, Trenque Lauquen, Florencio Varela y Tres Arroyos; (e) Zárate y Lima (26, PDF en imagen: falta OCR) y Santa Rosa (12, sin fuente oficial en línea); (f) Neuquén y Gualeguaychú «solo hoy». **Santa Fe y Santo Tomé:** OCR del afiche mensual y guardar el histórico (decisión del dueño, 2026-12-11). Mendoza y Salta esperan un pedido.
23. **Apicultura en Granja:** colmenas, revisiones, cosecha de miel y enfermedades (sin analizar). «Granja: apicultura».
24. **Rutas para auto sin internet:** se puede hacer por provincia (`tools/route-graph/`). «Rutas por calles sin conexión».

## Cómo mantener este archivo

- Al terminar un pendiente, sacalo de la lista y anotá en el RELEVO una línea con el commit. El detalle largo (archivos, datos, fuentes, decisiones) va **al principio del histórico**, no acá.
- Un pendiente nuevo es **una línea** acá, con su detalle en el histórico.
- El RELEVO es corto: qué se publicó, qué quedó a medias y qué agentes dejaron archivos.
