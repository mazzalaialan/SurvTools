import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Car, Navigation, Trash2 } from 'lucide-react';
import { distanceMeters, type LatLon } from '@/core/geo/geo';
import { groupLink } from '@/modules/group/nearby';
import { ageText } from '@/modules/group/mates';
import { formatDistance } from './parts';

interface Parked {
  lat: number;
  lon: number;
  time: number;
  accuracy: number;
}

/**
 * «Dónde bajaste del vehículo» (solo la APK): el lugar que guarda VehicleReceiver.java al detectar que bajaste de un auto, un micro o un
 * tren (Android no los distingue). Se reemplaza cada vez que bajás; «Borrar» lo saca. Sin permiso de actividad física, ofrece darlo.
 */
export function ParkedVehicle({ here }: { here: LatLon | null }) {
  const { t, i18n } = useTranslation();
  const [parked, setParked] = useState<Parked | null>(null);
  const [activity, setActivity] = useState(true);
  useEffect(() => {
    if (!groupLink) return;
    void groupLink.watchVehicle().then((r) => setActivity(r.activity), () => undefined);
    void groupLink.parkedVehicle().then((p) => setParked(p.lat != null && p.lon != null && p.time ? (p as Parked) : null), () => undefined);
  }, []);
  if (!groupLink) return null;
  if (!parked) {
    return activity ? null : (
      <button className="btn" type="button" data-testid="parked-enable" onClick={() => void groupLink!.requestActivity().then((r) => setActivity(r.granted), () => undefined)}>
        <Car size={18} aria-hidden /> {t('emergency.parked.enable')}
      </button>
    );
  }
  const at = new Date(parked.time).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });
  const name = t('emergency.parked.title');
  const go = `/orientation/go?lat=${parked.lat.toFixed(6)}&lon=${parked.lon.toFixed(6)}&name=${encodeURIComponent(name)}&view=map&back=/first-aid/contacts/nearby`;
  const forget = () => void groupLink!.forgetParkedVehicle().then(() => setParked(null), () => undefined);
  return (
    <section className="card stack" style={{ gap: 4 }} data-testid="parked">
      <strong>
        <Car size={18} aria-hidden /> {name}
      </strong>
      <p className="hint" style={{ margin: 0 }}>
        {t('emergency.parked.when', { ago: ageText(t, (Date.now() - parked.time) / 1000), time: at })}
        {` · ±${parked.accuracy} m`}
        {here && ` · ${formatDistance(distanceMeters(here, parked), i18n.language)}`}
      </p>
      <div className="row-end" style={{ flexWrap: 'wrap', gap: 8 }}>
        <button className="btn" type="button" onClick={forget} data-testid="parked-forget">
          <Trash2 size={16} aria-hidden /> {t('emergency.parked.forget')}
        </button>
        <Link className="btn btn-primary" to={go}>
          <Navigation size={16} aria-hidden /> {t('emergency.parked.go')}
        </Link>
      </div>
    </section>
  );
}
