package ar.vikarg.survtools;

/**
 * Avisos de llegada del grupo (viajes, etapa 3; decisiones del dueño, 2026-12-16). Sin Android: recibe las subidas y bajadas de un
 * vehículo (VehicleReceiver) y las posiciones (las periódicas del grupo), y dice cuándo avisar. Dos avisos:
 *
 * - Vuelo: estaba en un aeropuerto y una posición posterior cae en otro a más de 100 km, a más de 150 km/h de promedio (en auto no se
 *   llega tan rápido): «llegó del aeropuerto EZE a MDZ».
 * - Viaje largo: desde que sube a un vehículo; las paradas cortas no lo cortan. Si duró más de 3 h y después pasan 20 min sin vehículo
 *   (1 h si bajó en una estación de servicio), llegó: al lugar donde bajó (una terminal de ómnibus o la localidad más cercana).
 *
 * El estado se guarda como texto (preferencias del servicio), porque Android puede reiniciar el servicio en medio de un viaje.
 */
final class TripWatch {
    static final long LONG_TRIP_MS = 3 * 3_600_000L;
    static final long STOP_MS = 20 * 60_000L;
    static final long FUEL_STOP_MS = 60 * 60_000L;
    static final double AIRPORT_M = 3000, TERMINAL_M = 300, FUEL_M = 150, TOWN_M = 30_000;
    static final double FLIGHT_MIN_M = 100_000, FLIGHT_MIN_KMH = 150;
    /** Un aeropuerto visto hace más de esto ya no cuenta como el de salida. */
    static final long FLIGHT_MAX_MS = 24 * 3_600_000L;

    /** PLACE: llegó a un lugar de la app; CITY: a una ciudad del mundo (place: ciudad, to: país); FLIGHT: vuelo dentro de un país (de, a); LANDED: aterrizó en otro país (from: aeropuerto, to: país, place: ciudad). */
    static final int PLACE = 1, FLIGHT = 2, LANDED = 3, CITY = 4;
    /** Hasta dónde se busca una ciudad del mundo (de más de 5.000 habitantes) para nombrar la llegada. */
    static final double CITY_M = 50_000;

    /** Lo que hay que avisar: un lugar («Hurlingham, Buenos Aires», «Terminal de Ómnibus Mendoza») o un vuelo (de, a). */
    static final class Arrival {
        final int kind;
        final String place, from, to;

        private Arrival(int kind, String place, String from, String to) {
            this.kind = kind;
            this.place = place;
            this.from = from;
            this.to = to;
        }

        /** Cuerpo del mensaje ARRIVAL: un byte de tipo y el texto (vuelo: «de\na»; otro país: «aeropuerto\npaís\nciudad», la ciudad si se sabe). Igual que wire.ts. */
        byte[] body() {
            String s = kind == PLACE ? place : kind == CITY ? place + "\n" + to : kind == LANDED && !place.isEmpty() ? from + "\n" + to + "\n" + place : from + "\n" + to;
            byte[] text = s.getBytes(java.nio.charset.StandardCharsets.UTF_8);
            byte[] out = new byte[1 + Math.min(text.length, 150)];
            out[0] = (byte) kind;
            System.arraycopy(text, 0, out, 1, out.length - 1);
            return out;
        }
    }

    boolean inVehicle;
    /** Cuándo subió al vehículo del viaje en curso (0 = sin viaje). */
    long tripStart;
    /** Cuándo bajó por última vez (0 = no bajó o volvió a subir). */
    long exitAt;
    /** Dónde bajó: la primera posición después de bajar (NaN = todavía ninguna). */
    double exitLat = Double.NaN, exitLon = Double.NaN;
    /** El último aeropuerto en el que estuvo y cuándo. */
    String airport = "", airportCountry = "";
    double airportLat, airportLon;
    long airportAt;

    void onVehicle(boolean in, long now) {
        inVehicle = in;
        if (in) {
            if (tripStart == 0) tripStart = now;
            exitAt = 0;
            exitLat = exitLon = Double.NaN;
        } else if (tripStart > 0) {
            exitAt = now;
            exitLat = exitLon = Double.NaN;
        }
    }

    /** Una posición nueva (time: la hora de la posición). Devuelve un aviso o null. */
    Arrival onFix(double lat, double lon, long time, GroupPlaces places) {
        if (exitAt > 0 && Double.isNaN(exitLat) && time >= exitAt) {
            exitLat = lat;
            exitLon = lon;
        }
        GroupPlaces.Place a = places.nearest(GroupPlaces.AIRPORT, lat, lon, AIRPORT_M);
        if (a == null) return check(time, places);
        Arrival flight = null;
        if (!airport.isEmpty() && !airport.equals(a.code) && time - airportAt <= FLIGHT_MAX_MS) {
            double m = GroupPlaces.meters(airportLat, airportLon, a.lat, a.lon);
            double hours = Math.max(time - airportAt, 1) / 3_600_000.0;
            if (m >= FLIGHT_MIN_M && m / 1000 / hours >= FLIGHT_MIN_KMH) {
                boolean abroad = !a.country.isEmpty() && !a.country.equals(airportCountry);
                flight = abroad ? new Arrival(LANDED, a.name, a.code, a.country) : new Arrival(FLIGHT, "", airport, a.code);
            }
        }
        airport = a.code;
        airportCountry = a.country;
        airportLat = a.lat;
        airportLon = a.lon;
        airportAt = time;
        if (flight != null) {
            // El viaje en auto hasta el aeropuerto ya no se avisa: llegó en avión.
            tripStart = exitAt = 0;
            return flight;
        }
        return check(time, places);
    }

    /** ¿Ya se puede dar por llegado? Se llama con cada posición y con un temporizador. */
    Arrival check(long now, GroupPlaces places) {
        if (inVehicle || tripStart == 0 || exitAt == 0) return null;
        boolean known = !Double.isNaN(exitLat);
        boolean fuel = known && places.nearest(GroupPlaces.FUEL, exitLat, exitLon, FUEL_M) != null;
        if (now - exitAt < (fuel ? FUEL_STOP_MS : STOP_MS)) return null;
        boolean longTrip = exitAt - tripStart >= LONG_TRIP_MS;
        tripStart = exitAt = 0;
        if (!longTrip || !known) return null;
        // Fuera del país elegido (o sin localidad de la app cerca): la ciudad del mundo más cercana y su país, «Valparaíso, Chile».
        GroupPlaces.Place city = places.nearest(GroupPlaces.CITY, exitLat, exitLon, CITY_M);
        if (city != null && !places.home.isEmpty() && !city.country.equals(places.home)) return new Arrival(CITY, city.name, "", city.country);
        GroupPlaces.Place p = places.nearest(GroupPlaces.TERMINAL, exitLat, exitLon, TERMINAL_M);
        if (p == null) p = places.nearest(GroupPlaces.TOWN, exitLat, exitLon, TOWN_M);
        if (p != null) return new Arrival(PLACE, p.name, "", "");
        return city == null ? null : new Arrival(CITY, city.name, "", city.country);
    }

    /** Cuándo conviene volver a mirar (0 = no hace falta): al cumplirse la espera después de bajar (20 min o, en una estación, 1 h). */
    long nextCheck(long now) {
        if (inVehicle || tripStart == 0 || exitAt == 0) return 0;
        // Pasados los 20 min sin avisar, bajó en una estación de servicio: se mira de nuevo a la hora.
        return now < exitAt + STOP_MS ? exitAt + STOP_MS : exitAt + FUEL_STOP_MS;
    }

    /** ¿Va en barco? (etapa del barco: entre dos terminales de ferry). Por ahora no se sabe. */
    boolean onBoat() {
        return false;
    }

    String save() {
        return String.join("|", inVehicle ? "1" : "0", Long.toString(tripStart), Long.toString(exitAt), Double.toString(exitLat), Double.toString(exitLon),
                airport.replace("|", ""), Double.toString(airportLat), Double.toString(airportLon), Long.toString(airportAt), airportCountry.replace("|", ""));
    }

    static TripWatch load(String s) {
        TripWatch t = new TripWatch();
        String[] f = s == null ? new String[0] : s.split("\\|", -1);
        if (f.length != 9 && f.length != 10) return t; // 9: antes de saber el país del aeropuerto
        try {
            t.inVehicle = f[0].equals("1");
            t.tripStart = Long.parseLong(f[1]);
            t.exitAt = Long.parseLong(f[2]);
            t.exitLat = Double.parseDouble(f[3]);
            t.exitLon = Double.parseDouble(f[4]);
            t.airport = f[5];
            t.airportLat = Double.parseDouble(f[6]);
            t.airportLon = Double.parseDouble(f[7]);
            t.airportAt = Long.parseLong(f[8]);
            t.airportCountry = f.length == 10 ? f[9] : "";
        } catch (NumberFormatException e) {
            return new TripWatch();
        }
        return t;
    }
}
