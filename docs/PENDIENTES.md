# Pendientes de VikArg

> **Para arrancar una sesión se lee solo este archivo y `git log --oneline -15`.** No se lee el histórico ni se verifica cada pendiente contra el código: se verifica **solo el que elija el dueño**, cuando se empieza a trabajar en él. Este archivo tiene que quedar **por debajo de ~8 KB** (unos 2.500 tokens). El porqué y las cuentas están en `docs/COLABORAR.md` §9.

## RELEVO (2026-12-11, 0.167.0)

- **Última publicada: 0.167.0** (`c97ca049`, 2026-12-11; servidor desplegado y healthy, APK en la release): capa «Farmacias de turno» del mapa (punto 22), sin conexión (`tools/pharmacy-duty`) y en el servidor («solo hoy» y calendarios del mes, `pharmacy/month.ts`). Detalle en `FUENTES-DE-DATOS.md`.
- **Revisado en producción (2026-12-11):** sirve La Plata, Berazategui, Jujuy (15), Neuquén (16 de 18), Río Negro (21 de 24), Chubut (4), Balcarce, Trenque Lauquen, Florencio Varela y Tres Arroyos. **Faltan, por la fuente:** Aluminé y Villa Pehuenia (el Colegio no trae el mes) y Chichinales, Dina Huapi y Valcheta (turnero vacío). Moreno (solo histórico) sigue con HTTP 500.
- **Sin publicar (2026-12-11, hay que desplegar el servidor):** del mes en el servidor, con OCR: Ushuaia, La Plata, Zárate, Lima, Santa Fe, Santo Tomé y Formosa capital (con sus 24 h); sin OCR: Santa Rosa y General Pico (La Pampa). La imagen Docker suma Tesseract, poppler y qpdf (+106 MB). **Vigilancia** (`pharmacy/watch.ts`): correo al administrador si un listado queda desactualizado o un calendario de la app vence en <21 días; radares, mapa de lluvia y ozono polar también avisan. App: farmacias de 24 h (listas `allDayOnly` + OSM 24/7) en Buscar cercanos y en la capa del mapa, filtro «Solo abiertas las 24 horas». Falta: e2e del lote y APK al Motorola.
- **Farmacias, siguiente:** interior de Formosa (PDF del Ministerio, 14 localidades, celdas de varios renglones); Rosario y San Luis vencen el **2026-12-31** (bajar los de 2027); La Mendieta (Jujuy) sin farmacias en la fuente.
- **Farmacias en espera:** filial Morón, Colegio provincial y filial Merlo (2026-12-10, `pedidos-farmacias.md` §7 a §9); sin enviar: filial Lanús (§10, borrador `pedidos-farmacias-lanus.json`), Colegio de Córdoba (§11, `pedidos-farmacias-cordoba.json`), 8 Colegios de provincias (§12, `pedidos-farmacias-provincias.json`); CABA por TAD (EX-2026-118636522- -APN-DNPAIP#AAIP, plazo ~2027-01-04). Hacia el **2027-01-20**, analizar si los grupos del histórico se repiten.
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
5. **Geología de Chile** (publicada en la 0.166.0; base 1:1 M y detalle desde `<DATA_DIR>/geology/cl-detail.json.gz`): falta verla en el mapa con una zona del norte bajada y mandar los pedidos de los otros países (`~/vikarg-fishing-work/geologia/pedidos.md`).
6. **Huerta:** confirmar con INTA/ProHuerta datos sin fuente (36 plagas, polilla de la papa, calorías de 9 cultivos, norma de la langosta).
7. **Refugios y Anclajes en nieve:** que un guía argentino revise los números marcados «sin confirmar».
9. **Datos sueltos:** temperaturas límite de burro, mula, pato, ganso, pavo, llama y alpaca; caza de Mendoza y Formosa; zonas de Tucumán sin ubicar; fotos de frutos comestibles.
10. **Ideas de Navegación:** pronóstico de altura de ríos del INA, caudales y marea del Río de la Plata con viento.
15. **Otros países:** las serpientes peligrosas y las palabras con que se distingue ciudad de campo siguen pensadas para Argentina; faltan obras sociales de BO, PE, PY y BR y la radio pública de Bolivia (`cobertura-por-pais.md`).
18. **Zonas peligrosas:** CABA está; faltan el resto de Argentina por departamento, Uruguay, Rio de Janeiro y Chile (`zonas-peligrosas.md`).
21. **Propagación de HF por banda** en Radio: qué bandas andan a cada hora (sin analizar).
22. **Farmacias de turno:** todo lo relevado está hecho y sin publicar (ver RELEVO); falta verlo en el Motorola. **Automatizado (2026-12-11, sin publicar):** los meses de La Plata, Zárate, Lima, Santa Fe, Santo Tomé y Ushuaia escaneado los arma solo el servidor (OCR con Tesseract y qpdf en la imagen Docker: `pharmacy/laPlata.ts`, `zarate.ts`, `santaFe.ts`, `ushuaiaOcr.ts`); ya no hay tarea a mano por mes salvo San Luis (DOCX en enero). Si el registro dice «calendarios de farmacias de turno del mes: fuentes que fallaron», revisar esa fuente. **Sin hacer:** Santa Rosa (la lista de cada grupo solo está en diarios privados: decide el dueño); Mendoza y Salta esperan un pedido; Escobar afuera (robots.txt).
23. **Apicultura en Granja:** colmenas, revisiones, cosecha de miel y enfermedades (sin analizar). «Granja: apicultura».
24. **Rutas para auto sin internet:** se puede hacer por provincia (`tools/route-graph/`). «Rutas por calles sin conexión».

## Cómo mantener este archivo

- Al terminar un pendiente, sacalo de la lista y anotá en el RELEVO una línea con el commit. El detalle largo (archivos, datos, fuentes, decisiones) va **al principio del histórico**, no acá.
- Un pendiente nuevo es **una línea** acá, con su detalle en el histórico.
- El RELEVO es corto: qué se publicó, qué quedó a medias y qué agentes dejaron archivos.
