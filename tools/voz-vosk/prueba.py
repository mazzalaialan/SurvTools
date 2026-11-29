# Prueba de Vosk (modelo chico de español) con gramática cerrada: aciertos, falsos aceptados y ruido.
import json, subprocess, sys, wave, os, random, hashlib
import numpy as np
from vosk import Model, KaldiRecognizer, SetLogLevel

M, OUT = '/models', '/out'
GRAM = ["sí", "no", "confirmo", "más rápido", "más lento", "a la pregunta", "saltear",
        "más fuerte", "más bajo", "repetir", "atrás", "poca", "mucha", "brazo o pierna", "cabeza", "[unk]"]
DENTRO = [g for g in GRAM if g != "[unk]"]
FUERA = ["tengo miedo", "ayudame por favor", "está sangrando mucho", "no sé qué hacer", "esperá un momento",
         "llamá a la ambulancia", "dale", "bueno", "mmm", "uno dos tres"]
VOCES = ['daniela', 'davefx']
VEL = [0.8, 1.0, 1.25]  # length_scale de piper: menor = más rápido

def tts(voz, texto, ls):
    h = hashlib.md5(texto.encode()).hexdigest()[:10]
    f = f"{OUT}/{voz}_{ls}_{h}.wav"
    if not os.path.exists(f):
        subprocess.run([sys.executable, '-m', 'piper', '-m', f'{M}/{voz}.onnx', '-f', f, '--length-scale', str(ls)],
                       input=texto.encode(), check=True, capture_output=True)
    with wave.open(f) as w:
        return np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32), w.getframerate()

def ruido(x, snr, tipo, sr):
    pad = np.concatenate([np.zeros(sr // 2), x, np.zeros(sr // 2)])
    if snr is None: return pad
    n = len(pad)
    if tipo == 'blanco':
        r = np.random.randn(n)
    else:  # «gente hablando»: mezcla de otras frases, re-muestreadas al mismo sr
        r = np.zeros(n)
        for _ in range(4):
            y, sy = tts(random.choice(VOCES), random.choice(FUERA), 1.0)
            if sy != sr: y = np.interp(np.arange(0, len(y), sy / sr), np.arange(len(y)), y)
            k = random.randint(0, max(0, n - len(y))); m = min(len(y), n - k); r[k:k + m] += y[:m]
    px = np.mean(x ** 2); pr = np.mean(r ** 2) + 1e-9
    return pad + r * np.sqrt(px / (pr * 10 ** (snr / 10)))

def reconocer(model, audio, sr):
    rec = KaldiRecognizer(model, sr, json.dumps(GRAM, ensure_ascii=False)); rec.SetWords(True)
    a = np.clip(audio, -32768, 32767).astype(np.int16).tobytes()
    for i in range(0, len(a), 8000): rec.AcceptWaveform(a[i:i + 8000])
    r = json.loads(rec.FinalResult())
    words = [w for w in r.get('result', []) if w['word'] != '[unk]']
    conf = min([w['conf'] for w in words], default=0)
    return r.get('text', '').replace('[unk]', '').split(), conf

SetLogLevel(0)
model = Model(f'{M}/vosk-model-small-es-0.42')
SetLogLevel(-1)
random.seed(1); np.random.seed(1)
CONDS = [('limpio', None, 'blanco'), ('blanco 10dB', 10, 'blanco'), ('blanco 5dB', 5, 'blanco'), ('blanco 0dB', 0, 'blanco'),
         ('gente 10dB', 10, 'gente'), ('gente 5dB', 5, 'gente'), ('gente 0dB', 0, 'gente')]
res = []
for nombre, snr, tipo in CONDS:
    for voz in VOCES:
        for ls in VEL:
            for t in DENTRO + FUERA:
                x, sr = tts(voz, t, ls); txt, c = reconocer(model, ruido(x, snr, tipo, sr), sr)
                res.append(dict(cond=nombre, voz=voz, vel=ls, frase=t, dentro=t in DENTRO, oido=' '.join(txt), conf=c))
    print('hecho', nombre, flush=True)
json.dump(res, open(f'{OUT}/resultados.json', 'w'), ensure_ascii=False)

for umb in [0.0, 0.6, 0.8, 0.9]:
    print(f'\n== umbral de confianza {umb} ==')
    for nombre, _, _ in CONDS:
        r = [x for x in res if x['cond'] == nombre]
        d = [x for x in r if x['dentro']]; f = [x for x in r if not x['dentro']]
        acepta = lambda x: x['oido'] and x['conf'] >= umb
        ok = sum(1 for x in d if acepta(x) and x['oido'] == x['frase'])
        mal = sum(1 for x in d if acepta(x) and x['oido'] != x['frase'])
        fa = sum(1 for x in f if acepta(x))
        print(f'{nombre:12} aciertos {ok}/{len(d)}  confundidos {mal}  ajenas tomadas como comando {fa}/{len(f)}')
print('\nErrores (umbral 0, limpio y 5dB):')
for x in res:
    if x['cond'] in ('limpio', 'gente 5dB', 'blanco 5dB') and x['oido'] and x['oido'] != x['frase']:
        print(f"  {x['cond']:11} {x['voz']:7} {x['vel']}  {x['frase']!r} -> {x['oido']!r} ({x['conf']:.2f})")
