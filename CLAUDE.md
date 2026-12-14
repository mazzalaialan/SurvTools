# Herramientas de Supervivencia por VikArg: guía para Claude Code

Este archivo se carga solo al abrir el proyecto. Lo largo está en `docs/COLABORAR.md` (léelo antes de tocar nada importante).

## Reglas que no se discuten

- **Idioma:** español rioplatense (voseo) con la persona; textos de la app, comentarios y commits, en español. Los nombres de la app son «Herramientas de Supervivencia por VikArg» (es) y «Survival Tools By VikArg» (en); el ícono dice «SurvTools».
- **Aportes de otras personas:** van con el acuerdo de contribución de `CONTRIBUTING.md` (borrador pendiente de un abogado; no se toca su texto sin esa revisión). Es la puerta de entrada de los colaboradores externos.
- **Nunca publiques sin aprobación explícita** de quien dirige el proyecto («publicalo», «sí, publicá»). Commitear y probar en local está bien; empujar una versión, no. Detalle en `docs/COLABORAR.md` §4.
- **Nunca pongas el mail personal de nadie** en la app, los documentos, la configuración del servidor ni los commits. El único correo permitido es `contacto.vikarg@gmail.com` (`CONTACT_EMAIL`).
- **Filosofía:** todo lo que pueda ser local y propio, lo es. Los servicios de terceros son opcionales, configurables y reemplazables. Ninguna función puede depender de la red. Decisiones completas en `docs/ARQUITECTURA.md`.
- **Migraciones del servidor** (`server/src/db.ts`): siempre al final de la lista, jamás en el medio. Rompió producción una vez (v0.41.0).
- **Desafíos anti-bot (Cloudflare y similares): se pueden pasar** para leer datos públicos (decisión del dueño, 2026-12-11), con un navegador automatizado y a ritmo bajo. Siguen prohibidos: logins o cuentas ajenas, claves de API ajenas (aunque estén incrustadas en la página) o de pago, y saltear límites de uso o bloqueos explícitos. Detalle en `docs/COLABORAR.md`.
- **No copies datos ni textos con licencia dudosa.** Anotá fuente, licencia y fecha de cada dato que cargues.
- **Datos sin licencia declarada: se tratan como CC BY, es decir, se usan con retribución** (crédito visible a la fuente en la app y en `docs/FUENTES-DE-DATOS.md`: organismo, enlace y fecha del dato). Solo cuenta como «derechos reservados» lo que **lo declara de forma explícita sobre los datos** (una licencia o un aviso que prohíba redistribuir el contenido); si no hay declaración, es BY. El «Todos los derechos reservados» genérico al pie de un sitio protege la página (diseño, textos), no los datos: se usan con crédito (decisión del dueño, 2026-12-11). Licencia no comercial: se usa mientras la app sea gratuita y sin publicidad, con interruptor para apagarla en una copia paga. Si dice «Creative Commons» sin aclarar cuál, se asume CC BY (Atribución): se usa con el crédito. **CC BY-ND (sin derivadas): se usa**, con el crédito: mostrar el dato de otra manera (mapa, lista, gráfico, filtrado por cercanía) no es modificarlo; lo que no se hace es alterar sus valores ni presentarlos como si fueran de otra fuente. «Derechos reservados» declarado explícitamente, o que prohíba redistribuir: no, salvo autorización. Share-alike (CC BY-SA, ODbL fuera de OSM): decisión caso por caso; hoy está aceptada para los datos hidrológicos de Colombia (IDEAM), como conjunto separado y con atribución completa, y para las provincias del Catálogo de las Plantas Vasculares del Cono Sur (Darwinion, CC BY-NC-SA 4.0, decisión del dueño del 2026-11-29), en un campo aparte de cada ficha de planta que se apaga en una copia paga, y para la ficha de Anasa scorbutica de BioDAR (UNLP, CC BY-SA 4.0, decisión del dueño del 2026-12-12) como fuente de la chinche del zapallo en Huerta, y para Huerta → plagas: el libro «Control biológico de plagas en horticultura» (INTA 2020), la Revista de la Facultad de Agronomía de LUZ (cañihua) y la Revista Colombiana de Entomología (gorgojo de la oca), todas CC BY-NC-SA (decisión del dueño del 2026-12-12): solo el dato con crédito, y se apagan en una copia paga.
- **Las alertas son «informativas»**, nunca oficiales (aclaración exigida por el SMN: `legal.smn`).

## Cómo se trabaja

- La carpeta `app/` es la app (React + TypeScript + Vite, PWA); `server/` es el servidor opcional (Fastify + SQLite); `tools/` genera paquetes de datos y diagramas; `docs/` es la documentación.
- Pruebas: `npx vitest run` y `npx tsc --noEmit -p .` por cada cambio (baratas); la e2e (`npm run e2e:full` en `app/`) se corre **una vez al final de un lote** y antes de publicar, no por cada cambio. Con **un solo proceso de Playwright por vez** (`--workers=1`, nunca dos corridas juntas): con varios se cuelga el escritorio remoto.
- Lo pendiente y lo hecho está en `docs/PENDIENTES.md`: actualizalo al terminar algo (el RELEVO arriba, corto; lo viejo pasa a `docs/PENDIENTES-HISTORICO.md`).
- **Una sesión por tema** (por ejemplo, una para terminar una sección y otra para publicar): las sesiones largas de varios temas son las que más tokens gastan. Cuando la sesión deje de rendir, avisale al dueño y dale un prompt corto para una sesión nueva.
- Subagentes en `.claude/agents/`: ver tabla y regla de costo en `docs/COLABORAR.md` §6.

## Documentos

- `CONTRIBUTING.md`: acuerdo de contribución (doble licencia) y mínimos para enviar un aporte.
- `docs/COLABORAR.md`: cómo se trabaja, se publica y se prueba; entorno y servidor; agentes; decisiones que no conviene revertir.
- `docs/PENDIENTES.md`: el estado vigente. **Antes de arrancar, leé el RELEVO de arriba** (qué se hizo, qué sigue y qué agentes dejaron archivos) y `git log --oneline -15`. Los bloques viejos están en `docs/PENDIENTES-HISTORICO.md` (solo para buscar detalle; no es la lista de pendientes).
- `docs/NUEVOS-PAISES.md`: investigación (2026-11-19) de Ecuador, Colombia, Venezuela y Brasil: qué datos hay, decisiones de política, orden recomendado y pedidos formales pendientes. Informes completos en `docs/investigaciones/`. Nada implementado todavía.
- `docs/PAISES-E-IDIOMAS.md`: qué hay que tocar para sumar un país o un idioma (lista completa de lugares del código y las herramientas) y los casos pendientes de Paraguay y portugués.
- `docs/FUENTES-DE-DATOS.md`: lluvia, radar del SMN, alertas y teléfonos de Bolivia y Perú, calendarios de huerta: qué se probó y qué no sirve.
- `docs/ENTRENAMIENTO.md`: requisitos originales de Entrenamiento.
- `docs/ARQUITECTURA.md` y `docs/SERVIDOR.md`: arquitectura y servidor.
