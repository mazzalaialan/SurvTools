import { useCallback, useEffect, useState } from 'react';
import { Play, RefreshCw, Share2, Square, Trash2 } from 'lucide-react';
import { useBatterySaver } from '@/core/power/saver';
import { shareNative } from '@/ui/nativeFiles';
import { nearbyProbe, type ProbeStatus, type SettingsTarget } from './nativeProbe';
import { summarize, type ProbeSummary } from './summary';

/**
 * Prueba de campo de celular a celular (etapa 0, docs/investigaciones/celular-a-celular.md §6). Pantalla escondida (Ajustes → Conexiones,
 * solo en la APK) para medir Nearby Connections con 2 a 4 teléfonos: alcance, cortes, reconexión, pantalla apagada y batería.
 *
 * Es temporal y para quien dirige el proyecto: los textos van solo en español y no pasan por las traducciones. La función final (grupo,
 * mensajes, mapa) tendrá su propia pantalla.
 */
const NAME_KEY = 'vikarg.groupProbe.name';

export function ProbePage() {
  const [status, setStatus] = useState<ProbeStatus | null>(null);
  const [error, setError] = useState('');
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '');
  const [discoverAlways, setDiscoverAlways] = useState(true);
  const [lowPower, setLowPower] = useState(false);
  // Con el tema de ahorro de batería, siempre bajo consumo (solo Bluetooth LE; pedido del dueño, 2026-12-15).
  const saver = useBatterySaver();
  const [wakeLock, setWakeLock] = useState(false);
  const [summary, setSummary] = useState<ProbeSummary | null>(null);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    if (!nearbyProbe) return;
    try {
      const s = await nearbyProbe.status();
      setStatus(s);
      if (!loaded) {
        setLoaded(true);
        if (!name && s.name) setName(s.name);
        setDiscoverAlways(s.discoverAlways);
        setLowPower(s.lowPower);
        setWakeLock(s.wakeLock);
      }
    } catch (e) {
      setError(String(e));
    }
  }, [loaded, name]);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), 2000);
    return () => clearInterval(id);
  }, [refresh]);

  if (!nearbyProbe) {
    return (
      <div className="stack">
        <h1 className="page-title">Prueba celular a celular</h1>
        <p className="hint">Solo funciona en la app de Android (APK).</p>
      </div>
    );
  }
  const probe = nearbyProbe;

  async function run(f: () => Promise<unknown>) {
    setError('');
    try {
      await f();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    await refresh();
  }

  const start = () =>
    run(async () => {
      const r = await probe.requestAll();
      if (r.granted === false) throw new Error('Faltan permisos: sin «Dispositivos cercanos» y ubicación la prueba no puede andar.');
      localStorage.setItem(NAME_KEY, name.trim());
      await probe.start({ name: name.trim(), discoverAlways, lowPower: lowPower || saver, wakeLock });
    });

  const analyze = () =>
    run(async () => {
      const { text } = await probe.readLog();
      setSummary(summarize(text));
    });

  const share = () =>
    run(async () => {
      const { text } = await probe.readLog();
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
      try {
        await shareNative(new TextEncoder().encode(text), `prueba-celular-${(status?.name || 'telefono').replace(/\s+/g, '-')}-${stamp}.csv`);
      } catch (e) {
        if (!(e instanceof DOMException && e.name === 'AbortError')) throw e;
      }
    });

  const clear = () =>
    run(async () => {
      if (!window.confirm('¿Borrar el registro de la prueba?')) return;
      await probe.clearLog();
      setSummary(null);
    });

  const open = (which: SettingsTarget) => run(() => probe.openSettings({ which }));
  const s = status;
  const running = s?.running ?? false;

  return (
    <div className="stack" data-testid="group-probe">
      <h1 className="page-title">Prueba celular a celular</h1>
      <p className="hint" style={{ margin: 0 }}>
        Etapa 0: mide Nearby Connections sin red. Prendé la prueba en 2 a 4 teléfonos con nombres distintos: se conectan solos, se mandan un ping cada 10 s
        con la posición y anotan todo. Después alejate, apagá la pantalla, cerrá la app, y mirá el resumen.
      </p>

      {s && (
        <section className="card stack">
          <h2 className="section-title" style={{ marginTop: 0 }}>Este teléfono</h2>
          <p className="hint" style={{ margin: 0 }}>
            {s.model} · Android API {s.android}
          </p>
          <ul className="list">
            <Check ok={s.googlePlay} label="Servicios de Google Play" bad="No hay: Nearby no anda en este teléfono." />
            <Check ok={s.permissions} label="Permisos (dispositivos cercanos, ubicación, avisos)" bad="Se piden al tocar «Empezar»." />
            <Check ok={s.bluetooth} label="Bluetooth prendido" bad="Prendelo." action={() => void open('bluetooth')} />
            <Check ok={s.wifi} label="Wi-Fi prendido (no hace falta estar conectado a una red)" bad="Prendelo." action={() => void open('wifi')} />
            <Check ok={s.location} label="Ubicación (GPS) prendida" bad="Sin GPS no se mide la distancia." action={() => void open('location')} />
            <Check
              ok={s.batteryExempt}
              label="Fuera del ahorro de batería"
              bad="Para probar con la pantalla apagada, sacá VikArg de la optimización. También se puede probar así, para comparar."
              action={() => void open('battery')}
            />
          </ul>
        </section>
      )}

      <section className="card stack">
        <div className="field">
          <label htmlFor="probe-name">Nombre de este teléfono en la prueba</label>
          <input id="probe-name" value={name} onChange={(e) => setName(e.target.value)} disabled={running} maxLength={24} />
        </div>
        <label className="check">
          <input type="checkbox" checked={discoverAlways} onChange={(e) => setDiscoverAlways(e.target.checked)} disabled={running} />
          Buscar siempre (si no, busca 30 s cada 3 min cuando ya hay alguien conectado)
        </label>
        <label className="check">
          <input type="checkbox" checked={lowPower || saver} onChange={(e) => setLowPower(e.target.checked)} disabled={running || saver} />
          Bajo consumo (solo Bluetooth LE: gasta menos, alcanza menos){saver && ' — siempre, con el tema de ahorro de batería'}
        </label>
        <label className="check">
          <input type="checkbox" checked={wakeLock} onChange={(e) => setWakeLock(e.target.checked)} disabled={running} />
          Mantener el procesador despierto con la pantalla apagada (gasta más)
        </label>
        {running ? (
          <button className="btn" type="button" onClick={() => void run(() => probe.stop())}>
            <Square size={18} /> Parar la prueba
          </button>
        ) : (
          <button className="btn btn-primary" type="button" onClick={() => void start()} disabled={!s?.googlePlay || !name.trim()}>
            <Play size={18} /> Empezar la prueba
          </button>
        )}
        {error && <p className="warning-box" style={{ margin: 0 }}>{error}</p>}
      </section>

      {running && s && (
        <section className="card stack">
          <h2 className="section-title" style={{ marginTop: 0 }}>
            En vivo {s.discovering ? '· buscando' : ''}
          </h2>
          {s.peers.length === 0 ? (
            <p className="hint" style={{ margin: 0 }}>Todavía no apareció ningún teléfono.</p>
          ) : (
            <ul className="list">
              {s.peers.map((p) => (
                <li key={p.name} className="list-row">
                  <span className="list-main">
                    <span className="list-title">
                      {p.name} — {p.connected ? 'conectado' : p.pending ? 'conectando…' : 'visto'}
                    </span>
                    <span className="list-sub">
                      {p.distance >= 0 ? `${p.distance} m` : p.connected ? 'distancia: falta la ubicación del otro teléfono' : 'distancia: se mide estando conectados'}
                      {p.lastRxAgo >= 0 ? ` · último mensaje hace ${p.lastRxAgo} s` : ''}
                      {p.rtt >= 0 ? ` · ida y vuelta ${p.rtt} ms` : ''}
                      {p.quality ? ` · ancho de banda ${p.quality}` : ''}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="card stack">
        <h2 className="section-title" style={{ marginTop: 0 }}>Registro</h2>
        <div className="row" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" type="button" onClick={() => void analyze()}>
            <RefreshCw size={18} /> Resumen
          </button>
          <button className="btn" type="button" onClick={() => void share()}>
            <Share2 size={18} /> Compartir el registro
          </button>
          <button className="btn" type="button" onClick={() => void clear()} disabled={running}>
            <Trash2 size={18} /> Borrar
          </button>
        </div>
        {summary && <Summary s={summary} />}
        {s && s.recent.length > 0 && (
          <pre style={{ fontSize: '0.7rem', whiteSpace: 'pre-wrap', maxHeight: 240, overflow: 'auto', margin: 0 }}>{s.recent.slice(-30).reverse().join('\n')}</pre>
        )}
      </section>
    </div>
  );
}

function Check({ ok, label, bad, action }: { ok: boolean; label: string; bad: string; action?: () => void }) {
  return (
    <li className="list-row">
      <span aria-hidden>{ok ? '✅' : '⚠️'}</span>
      <span className="list-main">
        <span className="list-title">{label}</span>
        {!ok && <span className="list-sub">{bad}</span>}
      </span>
      {!ok && action && (
        <button className="btn" type="button" onClick={action}>
          Abrir
        </button>
      )}
    </li>
  );
}

function Summary({ s }: { s: ProbeSummary }) {
  return (
    <div className="stack">
      <p style={{ margin: 0 }}>
        {s.inicio} a {s.fin} ({s.minutos} min){s.modelo ? ` · ${s.modelo}` : ''}
      </p>
      <p style={{ margin: 0 }}>
        Batería: {s.bateriaInicio ?? '?'} % → {s.bateriaFin ?? '?'} %
        {s.bateriaPorHora !== null ? ` (${s.bateriaPorHora} puntos por hora)` : ' (sin cálculo por hora: cargando o menos de 10 min)'}
      </p>
      {s.reiniciosServicio > 0 && <p className="warning-box" style={{ margin: 0 }}>Android recreó el servicio {s.reiniciosServicio} veces.</p>}
      {s.peers.length === 0 && <p className="hint" style={{ margin: 0 }}>No hubo mensajes con otros teléfonos.</p>}
      {s.peers.map((p) => (
        <div key={p.name} className="stack" style={{ gap: 2 }}>
          <strong>{p.name}</strong>
          <span className="hint">
            {p.pings} pings recibidos ({p.pingsPantallaApagada} con la pantalla apagada, {p.pingsDoze} en Doze)
          </span>
          <span className="hint">Mayor distancia con mensajes: {p.maxDist !== null ? `${p.maxDist} m` : 'sin GPS'}</span>
          {p.maxHueco !== null && <span className="hint">Silencio más largo entre dos pings: {p.maxHueco} s (lo normal son 10 s)</span>}
          {p.rttMediana !== null && <span className="hint">Ida y vuelta (mediana): {p.rttMediana} ms</span>}
          {p.cortes.map((c, i) => (
            <span key={i} className="hint">
              Corte a las {c.hora}: {c.dist !== null ? `a ${c.dist} m` : 'distancia sin GPS'}
              {c.silencio !== null ? `, ${c.silencio} s sin mensajes antes del corte` : ''}
            </span>
          ))}
          {p.reconexiones.length > 0 && <span className="hint">Reconexiones: {p.reconexiones.map((r) => `${r} s`).join(', ')}</span>}
        </div>
      ))}
      {s.errores.length > 0 && (
        <details>
          <summary>{s.errores.length} errores</summary>
          <pre style={{ fontSize: '0.7rem', whiteSpace: 'pre-wrap', margin: 0 }}>{s.errores.join('\n')}</pre>
        </details>
      )}
    </div>
  );
}
