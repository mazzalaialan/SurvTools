import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { FROM_INBOX, type GroupInfo, type Transport, type Unsubscribe } from './transport';

/**
 * Transporte real del modo grupo: Nearby Connections por el plugin nativo GroupLink (android/…/GroupLink.java). Solo en la APK de Android.
 * El nombre que se anuncia es «<nombre del día>-<sufijo al azar>»: todos los del grupo comparten el nombre del día y el sufijo decide
 * quién pide la conexión. El lado nativo acepta solo a quien anuncie uno de los nombres del día aceptados.
 */
export interface GroupLinkStatus {
  googlePlay: boolean;
  bluetooth: boolean;
  wifi: boolean;
  batteryExempt: boolean;
  permissions: boolean;
  running: boolean;
  /** En minúsculas, para los pasos del ahorro de batería de cada marca. */
  manufacturer: string;
  peers: string[];
}

export interface GroupLinkPlugin {
  status(): Promise<GroupLinkStatus>;
  requestAll(): Promise<{ granted?: boolean }>;
  start(o: { name: string; accept: string[]; lowPower: boolean; key?: string; group?: string }): Promise<void>;
  stop(): Promise<void>;
  /** Lo recibido con la app cerrada, en base64; queda vacío. */
  drain(): Promise<{ packets: string[] }>;
  forget(): Promise<void>;
  /** Apaga la alarma de los pedidos de ayuda (la pantalla Grupo ya los mostró). */
  clearHelp(): Promise<void>;
  /** Mandar o no la posición propia cada 3 minutos (etapa 3); se guarda en el servicio y vale también con la app cerrada. */
  setShareLocation(o: { share: boolean }): Promise<void>;
  /** url del relevo por internet del servidor propio (vacía = sin internet); se guarda en el servicio y vale con la app cerrada. */
  setRelay(o: { url: string }): Promise<void>;
  /** Detectar caídas y choques con el acelerómetro y avisar al grupo; se guarda en el servicio y vale con la app cerrada. */
  setImpactDetection(o: { on: boolean }): Promise<void>;
  /** Lugares para los avisos de llegada (GroupPlaces.java): se mandan solo si cambió la clave. */
  setPlaces(o: { key: string; text: string }): Promise<void>;
  setArrivals(o: { on: boolean }): Promise<void>;
  setMyPlaces(o: { text: string; on: boolean }): Promise<void>;
  setNearAlerts(o: { on: boolean }): Promise<void>;
  /** El permiso de actividad física (subir y bajar de un vehículo); true si quedó dado. */
  requestActivity(): Promise<{ granted: boolean }>;
  /** Registra las subidas y bajadas de un vehículo; activity: si hay permiso. */
  watchVehicle(): Promise<{ activity: boolean }>;
  /** Dónde bajó del vehículo por última vez (time en ms); vacío si no hay. */
  parkedVehicle(): Promise<{ lat?: number; lon?: number; time?: number; accuracy?: number }>;
  forgetParkedVehicle(): Promise<void>;
  placesKey(): Promise<{ key: string }>;
  send(o: { data: string }): Promise<{ sent: number }>;
  requestBatteryExemption(): Promise<void>;
  /** autostart: en Xiaomi, «Inicio automático»; si no, la ficha de la app en Ajustes. */
  openAppSettings(o: { autostart: boolean }): Promise<void>;
  addListener(event: 'message', cb: (e: { from: string; data: string }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'peers', cb: (e: { peers: string[] }) => void): Promise<PluginListenerHandle>;
}

export const groupLink: GroupLinkPlugin | null = Capacitor.getPlatform() === 'android' ? registerPlugin<GroupLinkPlugin>('GroupLink') : null;

export const toBase64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
export const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export class NearbyTransport implements Transport {
  private connected: string[] = [];
  private messageCbs = new Set<(packet: Uint8Array, from: string) => void>();
  private peerCbs = new Set<(peers: string[]) => void>();
  private handles: Promise<PluginListenerHandle>[] = [];

  /** lowPower: arrancar en Bluetooth de bajo consumo; el plugin escala solo al modo común si no alcanza (GroupLink.shouldEscalate). */
  constructor(
    private plugin: GroupLinkPlugin,
    private lowPower = true,
  ) {}

  async start(name: string, accept: readonly string[], info?: GroupInfo) {
    if (!this.handles.length) {
      this.handles = [
        this.plugin.addListener('message', (e) => {
          this.emit(e.data, e.from);
        }),
        this.plugin.addListener('peers', (e) => this.setPeers(e.peers)),
      ];
    }
    const suffix = Math.random().toString(36).slice(2, 6);
    await this.plugin.start({ name: `${name}-${suffix}`, accept: [...accept], lowPower: this.lowPower, ...(info && { key: toBase64(info.key), group: info.group }) });
    this.setPeers((await this.plugin.status()).peers);
    // Lo que llegó con la app cerrada, como si llegara ahora (la sesión descarta los repetidos).
    (await this.plugin.drain()).packets.forEach((p) => this.emit(p, FROM_INBOX));
  }

  private emit(data: string, from: string) {
    let packet: Uint8Array;
    try {
      packet = fromBase64(data);
    } catch {
      return;
    }
    this.messageCbs.forEach((cb) => cb(packet, from));
  }

  async stop() {
    await this.plugin.stop();
    await Promise.all(this.handles.map(async (h) => (await h).remove()));
    this.handles = [];
    this.setPeers([]);
  }

  async send(packet: Uint8Array) {
    return (await this.plugin.send({ data: toBase64(packet) })).sent;
  }

  peers() {
    return [...this.connected];
  }

  onMessage(cb: (packet: Uint8Array, from: string) => void): Unsubscribe {
    this.messageCbs.add(cb);
    return () => this.messageCbs.delete(cb);
  }

  onPeers(cb: (peers: string[]) => void): Unsubscribe {
    this.peerCbs.add(cb);
    return () => this.peerCbs.delete(cb);
  }

  private setPeers(peers: string[]) {
    if (peers.join() === this.connected.join()) return;
    this.connected = [...peers];
    this.peerCbs.forEach((cb) => cb(this.peers()));
  }
}
