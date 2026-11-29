# Prueba de reconocimiento de voz (Vosk) para la guía de primeros auxilios

Mide cuánto acierta el modelo chico de Vosk con **gramática cerrada** (solo las frases de una pantalla y los comandos). Prueba frases dentro y fuera de la gramática, con dos voces sintéticas, tres velocidades y ruido (blanco y «gente hablando») a 10, 5 y 0 dB. Los resultados y las conclusiones están en `docs/investigaciones/guia-respuesta-por-voz.md`.

Nada de esto va en la app: es una herramienta de medición. Las voces de Piper se usan solo para generar el audio de prueba.

```sh
D=/ruta/de/trabajo; mkdir -p $D/models $D/out $D/pip
# En $D/models: vosk-model-small-es-0.42/ (https://alphacephei.com/vosk/models, Apache-2.0)
# y dos voces de Piper renombradas daniela.onnx(.json) y davefx.onnx(.json)
# (https://huggingface.co/rhasspy/piper-voices: es_AR-daniela-high, es_ES-davefx-medium).
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -e PIP_CACHE_DIR=/pip \
  -v $D/models:/models:ro -v $D/out:/out -v "$PWD/tools/voz-vosk":/scripts:ro -v $D/pip:/pip python:3.12-slim \
  sh -c 'pip install -q --user --no-warn-script-location vosk piper-tts numpy; python -P /scripts/prueba.py'
```

Deja `out/resultados.json`, con una fila por frase y condición: lo que se oyó y la confianza mínima.
