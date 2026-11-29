# Guía de primeros auxilios: responder en voz alta (análisis, 2026-11-20)

**Pedido del usuario:** que en la guía paso a paso la persona pueda **responder en voz alta** (en vez de tocar un botón) y se seleccione la opción. **Decisión (2026-11-20): hacerlo con un modelo propio sin conexión (Vosk o similar); no se hace ahora, queda en pendientes.** Los tamaños y tiempos de abajo son estimaciones, **no verificadas** el día del análisis: hay que medirlos en el prototipo.

## Por qué sirve
Es útil justo cuando las manos están ocupadas (RCP, presionar una herida, sostener a alguien). Es probablemente la mejora más práctica de la guía en esas situaciones.

## Opciones consideradas

| Opción | Sin conexión | Cuándo sirve | Esfuerzo estimado |
|---|---|---|---|
| Reconocimiento del navegador (Web Speech API) | **No** (en Chrome el audio va a servidores de Google; choca con la filosofía «todo local» de `docs/ARQUITECTURA.md`) | Solo web instalada y con datos | Bajo (~1 día) |
| Reconocedor de Android (plugin de Capacitor sobre `SpeechRecognizer`) | A veces (depende del paquete de idioma del teléfono) | Solo la APK; varía según el celular | Medio (1 a 2 días) |
| **Modelo propio sin conexión (Vosk, código abierto, o similar)** | **Sí, siempre** (~40 a 50 MB por idioma, se bajan como los paquetes de países) | APK y web (en la web, más pesado) | Alto (4 a 6 días con pruebas) |

**Elegida: modelo propio sin conexión.** (`whisper.cpp` tiny/base es la alternativa si Vosk no alcanza, pero pesa y gasta más batería; no se evaluó a fondo.)

## Criterios de diseño (a respetar al implementarlo)
- **Gramática cerrada:** en cada paso hay 2 a 6 respuestas posibles («sí», «no», «brazo o pierna»…). Vosk permite limitar el vocabulario a esas palabras: mucho más confiable y liviano que un dictado libre.
- **Nunca seleccionar a ciegas:** con estrés, viento o ruido una respuesta mal entendida puede llevar a un paso médico equivocado. Repetir lo entendido («Entendí: **sí**») y dar unos segundos para corregir. Los botones y «Volver al paso anterior» siguen siempre disponibles; la voz es un agregado, no un reemplazo.
- **Turnos de voz:** la guía ya lee los pasos en voz alta (`core/speech`); el micrófono escucharía esa voz. Cortar la lectura → pitido → escuchar 5 a 8 segundos → repetir lo entendido.
- **Idiomas:** es, en y pt, un modelo por idioma (como los paquetes de países: descarga con peso visible y se puede borrar). En portugués y en acentos regionales puede fallar más.
- **Batería y permisos:** permiso de micrófono; escuchar solo con la pantalla encendida y esperando una respuesta.
- **Interfaz:** función **experimental** en Ajustes («Responder con la voz»), apagada por defecto, primero solo en la APK.

## Plan sugerido
1. Prototipo sin conexión con gramática cerrada en español, en la APK, y probarlo en el Motorola con ruido y con el teléfono a distancia (lo que más importa: tasa de aciertos y de falsos positivos).
2. Si funciona, sumar inglés y portugués y el paquete descargable por idioma.
3. Pruebas: unitarias de la gramática por paso (a partir de las opciones de `content.ts`) y de la lógica de confirmación; la prueba real es en el teléfono.

## Riesgos abiertos
- Ambiente ruidoso o con viento: probablemente no será perfecto; solo se sabe probando.
- Tamaño del modelo en la APK/descarga y consumo de batería: a medir.
- Licencias: Vosk es Apache-2.0; verificar la licencia de cada modelo de idioma antes de redistribuirlo (anotar fuente, licencia y fecha según CLAUDE.md).

## Actualización 2026-11-28: datos verificados y comandos de voz

**Modelos chicos de Vosk** (fuente: <https://alphacephei.com/vosk/models>, consultada el 2026-11-28; todos **Apache-2.0**, «lightweight wideband model for Android and RPi», con vocabulario reconfigurable en tiempo de ejecución, o sea que admiten **gramática cerrada**):

| Idioma | Modelo | Tamaño | Error de palabras (WER) publicado |
|---|---|---|---|
| Español | `vosk-model-small-es-0.42` | 39 MB | 16,0 (Common Voice), 16,7 (mTEDx), 11,2 (MLS) |
| Inglés | `vosk-model-small-en-us-0.15` | 40 MB | 9,9 (LibriSpeech clean), 10,4 (TED-LIUM) |
| Portugués | `vosk-model-small-pt-0.3` | 31 MB | 32,6 (Common Voice), **68,9 (CORAA, habla espontánea de Brasil)** |

**Conclusión:** los tres son redistribuibles (Apache-2.0, crédito en Fuentes) y entran como descarga por idioma (~30 a 40 MB). Con **gramática cerrada** (solo las palabras de la pantalla: «sí», «no», los textos de las opciones y los comandos) el error baja mucho respecto de esas cifras de dictado libre, porque el reconocedor elige entre pocas frases. **El portugués es el riesgo**: con habla espontánea brasileña falla en 2 de cada 3 palabras en dictado libre. **Recomendación: empezar por español** (como pide el dueño), sumar inglés casi sin costo extra y dejar el portugués para cuando haya prueba real con hablantes de Brasil.

**Lo que ya existe y se reutiliza** (`app/src/core/speech/`): `speak(lines, voice, rate)` lee la pantalla por líneas, y la versión nativa (`nativeSpeech.ts`, `@capacitor-community/text-to-speech`) acepta `rate` y `volume`. Los comandos salen casi gratis:

| Comando (es) | en / pt | Qué hace | Cómo |
|---|---|---|---|
| «más rápido» / «más lento» | faster, slower / mais rápido, mais devagar | cambia la velocidad (0,8 → 1,0 → 1,25 → 1,5) y la recuerda | `rate` de `speak` |
| «a la pregunta» / «saltear» | skip / pular | corta la lectura y lee solo la pregunta con sus opciones | `stopSpeaking()` + `speak([última línea + opciones])` |
| «más fuerte» / «más bajo» | louder, quieter / mais alto, mais baixo | volumen de la voz | `volume` en la APK; en la web solo la voz, no el volumen del teléfono |
| «repetir» | repeat / repetir | vuelve a leer la pantalla | `speak` |
| «atrás» | back / voltar | el botón «Volver al paso anterior» | ya existe |
| respuesta («sí», «no», texto de una opción) | | **no avanza solo**: dice «Entendí: sí. ¿Confirmás?» y espera «confirmo» (o «sí» otra vez) o «no» | estado «por confirmar» con 8 s de espera; si no hay respuesta, vuelve a preguntar una vez y después espera el toque |

**Reglas para el ruido:** escuchar solo mientras la app no habla (el micrófono capta la propia voz de la app); descartar resultados con confianza baja (Vosk da `conf` por palabra); si se entiende una palabra que no está en la gramática, Vosk devuelve `[unk]` y no se hace nada; los botones siguen andando siempre (la voz es un agregado, nunca reemplaza el toque).

**Integración:** APK con `com.alphacephei:vosk-android` (Maven, Apache-2.0) detrás de un plugin Capacitor propio y chico (`start(grammar)`, `stop()`, evento `result`); web con `vosk-browser` (WASM) más adelante, porque pesa más y anda peor en celulares bajos. **Verificar antes de usar:** la versión vigente de ambas bibliotecas y que corran en la CPU de esta máquina para las pruebas (no tiene AVX). **Decisión del dueño (2026-11-28): cada modelo de Vosk es una descarga aparte por idioma** (es, en, pt por separado; nada viene dentro de la APK ni de la web), como los paquetes de país y el de plantas silvestres: se baja desde Ajustes con su peso a la vista y se puede borrar; sin el paquete del idioma, la guía funciona igual con botones; función **experimental, apagada por defecto** en Ajustes.

**Plan por etapas:** (1) comandos de lectura (rápido, saltear, volumen, repetir) **a botón** en la guía, sin micrófono: sirven ya y no dependen de Vosk (~medio día); (2) prototipo de Vosk en español en la APK con gramática por pantalla y confirmación, probado en el Motorola con ruido (radio o calle) (~2 días); (3) inglés; (4) portugués solo con prueba real.

## Prueba real del modelo de español (2026-11-28)

**Qué se probó** (herramienta en `tools/voz-vosk/`): `vosk-model-small-es-0.42` (Vosk 0.3.x en Python, la misma biblioteca que usa `vosk-android`) con **gramática cerrada** de 15 frases: «sí», «no», «confirmo», «más rápido», «más lento», «a la pregunta», «saltear», «más fuerte», «más bajo», «repetir», «atrás», «poca», «mucha», «brazo o pierna», «cabeza». Audio sintético con dos voces de Piper (rioplatense `es_AR-daniela-high` y española `es_ES-davefx-medium`) a tres velocidades. Además se pasaron 10 frases **ajenas** que alguien puede decir en una urgencia («tengo miedo», «no sé qué hacer», «llamá a la ambulancia», «bueno», «mmm»…), para medir cuántas toma por comandos. Ruido blanco y «gente hablando» (mezcla de otras frases) a 10, 5 y 0 dB de relación señal/ruido.

**Resultado con la regla recomendada** (aceptar solo si lo oído es **exactamente una** de las frases de la pantalla y la confianza de cada palabra es ≥ 0,8):

| Condición | Aciertos (de 90) | Confundidos | Frases ajenas aceptadas (de 60) |
|---|---|---|---|
| Sin ruido | 86 (95 %) | 0 | 4 |
| Ruido blanco 10 dB | 79 (87 %) | 0 | 9 |
| Ruido blanco 5 dB | 79 (87 %) | 0 | 10 |
| Ruido blanco 0 dB | 66 (73 %) | 0 | 5 |
| Gente hablando 10 dB | 54 (60 %) | 2 | 9 |
| Gente hablando 5 dB | 26 (28 %) | 3 | 4 |
| Gente hablando 0 dB | 9 (10 %) | 8 | 12 |

Sin el filtro de frase exacta, Vosk arma secuencias sueltas con las palabras de la gramática («a la», «no saltear», «no más lento»). Así, sin ruido toma **42 de 60** frases ajenas como comando y confunde 3 respuestas. **El filtro es obligatorio.**

**Conclusiones para el diseño:**
1. **Sirve en silencio y con ruido parejo** (viento suave, motor, lluvia: el ruido blanco es lo más parecido). Con el filtro no confundió ninguna respuesta; lo que no entiende, no lo toma.
2. **Con gente hablando cerca, falla** (60 % a 10 dB, 28 % a 5 dB) y a veces confunde. En una urgencia con gente alrededor, el **botón** sigue siendo la vía principal. La voz es un agregado.
3. **La confirmación es obligatoria**: aun sin ruido, 4 de 60 frases ajenas pasaron el filtro («tengo miedo» → «no», «uno dos tres» → «atrás», «esperá un momento» → «más lento»). La respuesta nunca avanza sin «confirmo». Que dos errores coincidan (frase ajena tomada como respuesta y además tomada como «confirmo») es mucho menos probable. Los comandos de lectura (velocidad, volumen, repetir) no confirman, porque equivocarse ahí no hace daño; **«atrás» sí confirma**.
4. **Palabras de la gramática:** no usar frases que dejen palabras cortas sueltas. «a la pregunta» metió «la» en el vocabulario, y la voz rioplatense oyó «no» como «la» las 3 veces. Usar **«pregunta»** o **«saltear»** solos. Evitar comandos de una sílaba parecidos a «sí» y «no». En cada pantalla, solo sus opciones y los comandos: cuantas menos frases, mejor.
5. **Escuchar solo después de que la app termina de hablar**, con un tono corto que avise «te escucho», durante ~8 s. Opcionalmente, tocar el micrófono para hablar (es lo más robusto con gente alrededor).
6. **Límites de esta prueba:** voces sintéticas, no personas reales (con estrés, acento, llanto o el teléfono lejos va a ser peor), y ruido simulado. **Falta probar en el Motorola con personas reales**, con radio de fondo y en la calle. Esa prueba decide si se publica.

**Bibliotecas (verificado el 2026-11-28):** `com.alphacephei:vosk-android` **0.3.75** (Maven Central, actualizada en diciembre de 2025; Apache-2.0), apta para la APK (Capacitor 8.6.2, minSdk 24). La web dependería de `vosk-browser` **0.0.8**, sin cambios desde **diciembre de 2022**: abandonada. **La voz va solo en la APK**; la web queda con botones salvo que aparezca una alternativa mantenida. La APK todavía no declara `RECORD_AUDIO`: hay que sumarlo y pedirlo recién cuando la persona activa la función.
