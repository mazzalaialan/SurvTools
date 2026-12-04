import { describe, expect, it } from 'vitest';
import { parseLog, summarize } from './summary';

const H = 'ms,hora,evento,par,dist_m,rtt_ms,bateria,pantalla,doze,conectados,detalle';
const row = (s: number, evento: string, par = '', dist = '', rtt = '', bat = '80', pantalla = 'on', doze = 'no', con = '1', det = '') =>
  [s * 1000, `10:00:${String(s % 60).padStart(2, '0')}`, evento, par, dist, rtt, bat, pantalla, doze, con, det].join(',');

describe('resumen de la prueba de celular a celular', () => {
  it('lee las filas y deja el detalle entero', () => {
    const rows = parseLog([H, row(1, 'estado', '', '', '', '80', 'off', 'si', '0', 'gps_hace_s=3 precision_m=5')].join('\n'));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ evento: 'estado', pantalla: 'off', doze: true, dist: null, bateria: 80, detalle: 'gps_hace_s=3 precision_m=5' });
  });

  it('sin «inicio» no hay corrida', () => {
    expect(summarize(H)).toBeNull();
  });

  it('mira solo la última corrida y calcula distancias, cortes, reconexiones y batería', () => {
    const text = [
      H,
      row(0, 'inicio', '', '', '', '90', 'on', 'no', '0', 'nombre=A buscar=siempre bajo_consumo=false wakelock=false modelo=motorola edge 30 neo android=35'),
      row(5, 'ping_rx', 'B', '40'),
      row(100, 'fin'),
      // Corrida nueva.
      row(1000, 'inicio', '', '', '', '80', 'on', 'no', '0', 'nombre=A buscar=siempre bajo_consumo=false wakelock=false modelo=motorola edge 30 neo android=35'),
      row(1010, 'conectado', 'B'),
      row(1020, 'ping_rx', 'B', '20'),
      row(1030, 'pong_rx', 'B', '25', '80'),
      row(1040, 'ping_rx', 'B', '60', '', '80', 'off'),
      row(1070, 'ping_rx', 'B', '', '', '80', 'off', 'si'),
      row(1080, 'pong_rx', 'B', '90', '120'),
      row(1100, 'desconectado', 'B', '90', '', '79', 'off', 'no', '0', 'conectado_s=90 ultimo_rx_hace_s=20'),
      row(1300, 'conectado', 'B', '', '', '79', 'on', 'no', '1', 'reconexion_s=200'),
      row(1310, 'ping_rx', 'B', '10'),
      row(1320, 'error', '', '', '', '79', 'on', 'no', '1', 'buscar: falla'),
      row(4600, 'estado', '', '', '', '75'),
    ].join('\n');
    const s = summarize(text)!;
    expect(s.minutos).toBe(60);
    expect(s.modelo).toBe('motorola edge 30 neo');
    expect(s.bateriaInicio).toBe(80);
    expect(s.bateriaFin).toBe(75);
    expect(s.bateriaPorHora).toBe(5);
    expect(s.errores).toHaveLength(1);
    const b = s.peers[0]!;
    expect(b.name).toBe('B');
    expect(b.pings).toBe(4);
    expect(b.pingsPantallaApagada).toBe(2);
    expect(b.pingsDoze).toBe(1);
    expect(b.maxDist).toBe(90);
    // 1040 → 1070; el hueco del corte (1070 → 1310) no cuenta.
    expect(b.maxHueco).toBe(30);
    expect(b.rttMediana).toBe(100);
    expect(b.cortes).toEqual([{ hora: '10:00:20', dist: 90, silencio: 20 }]);
    expect(b.reconexiones).toEqual([200]);
  });

  it('si estuvo cargando no calcula la batería por hora', () => {
    const text = [H, row(0, 'inicio', '', '', '', '50', 'on', 'no', '0', ''), row(3600, 'estado', '', '', '', '60', 'on', 'no', '0', 'sin_gps cargando')].join('\n');
    expect(summarize(text)!.bateriaPorHora).toBeNull();
  });
});
