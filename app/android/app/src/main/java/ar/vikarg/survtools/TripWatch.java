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

    /** BOAT: llegó en barco (place: ciudad o terminal, to: país o vacío). PLACE: llegó a un lugar de la app; CITY: a una ciudad del mundo (place: ciudad, to: país); FLIGHT: vuelo dentro de un país (de, a); LANDED: aterrizó en otro país (from: aeropuerto, to: país, place: ciudad). */
    static final int PLACE = 1, FLIGHT = 2, LANDED = 3, CITY = 4, BOAT = 5;
    /** Barco: a menos de esto de una terminal de ferry está en ella; el viaje es entre dos a más de BOAT_MIN_M, en menos de BOAT_MAX_MS. */
    static final double FERRY_M = 400, BOAT_MIN_M = 10_000;
    static final long BOAT_MAX_MS = 48 * 3_600_000L;
    /** Las posiciones del medio tienen que quedar cerca de la línea recta entre las terminales: un barco va casi derecho, un auto sigue las rutas. */
    static final double BOAT_DEVIATION = 0.10, BOAT_DEVIATION_MIN_M = 1000;
    static final int BOAT_POINTS = 40;
    /** Hasta dónde se busca una ciudad del mundo (de más de 5.000 habitantes) para nombrar la llegada. */
    static final double CITY_M = 50_000;

    /**
     * Subte (punto 31, etapa 2): llegó a una boca o estación de subte (a menos de SUBWAY_M, con un GPS de GOOD_FIX_M o mejor) viniendo de
     * otro lado (la posición buena anterior, a más de SUBWAY_M y de hace menos de 15 min: en casa al lado de una boca no cuenta) y después
     * no hay otra posición buena por SUBWAY_GAP_MS, o reaparece cerca de otra boca a más de SUBWAY_HOP_M. Termina con una posición buena lejos de las bocas.
     */
    static final double SUBWAY_M = 150, SUBWAY_HOP_M = 500, GOOD_FIX_M = 60;
    static final long SUBWAY_GAP_MS = 2 * 60_000L, SUBWAY_MAX_MS = 90 * 60_000L, SUBWAY_ARRIVE_MS = 15 * 60_000L;
    /**
     * Tren (etapa 2b): en un vehículo y, de las últimas RAIL_FIXES posiciones buenas, al menos tres y el 80 % a menos de RAIL_M de una vía
     * (paquete rails-<zona>.json). Un auto por una avenida pegada a las vías puede dar falso: lo corta la primera cuadra que se aparte.
     */
    static final double RAIL_M = 40;
    static final int RAIL_FIXES = 5;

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
            String s = kind == PLACE ? place : kind == CITY || (kind == BOAT && !to.isEmpty()) ? place + "\n" + to : kind == BOAT ? place : kind == LANDED && !place.isEmpty() ? from + "\n" + to + "\n" + place : from + "\n" + to;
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

    /** La última terminal de ferry en la que estuvo, cuándo, y las posiciones desde que salió de ella («lat,lon,ms» separadas por «;»). */
    String ferry = "";
    double ferryLat, ferryLon;
    long ferryAt;
    String boatPoints = "";

    /** La última posición buena (con un GPS de GOOD_FIX_M o mejor) y, si cae en el subte, la boca: posición y hora (0 = no está en el subte). */
    double goodLat, goodLon, subwayLat, subwayLon;
    long goodAt, subwayAt;
    /** Reapareció cerca de otra boca: viajó en subte aunque no hubo hueco sin GPS. */
    boolean subwayHop;
    /** Las últimas posiciones buenas en un vehículo: «1» cerca de una vía, «0» lejos (la más nueva al final). */
    String railHits = "";

    void onVehicle(boolean in, long now) {
        inVehicle = in;
        railHits = "";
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
        Arrival boat = onFerryFix(lat, lon, time, places);
        if (boat != null) return boat;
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

    /** Una posición con su precisión (m), para el subte. Las malas (red celular) y las repetidas (la última conocida) no cambian nada. */
    void onRailFix(double lat, double lon, double accuracy, long time, GroupPlaces places) {
        if (accuracy <= 0 || accuracy > GOOD_FIX_M || time <= goodAt) return;
        if (inVehicle) {
            railHits += places.nearRail(lat, lon, RAIL_M) ? "1" : "0";
            if (railHits.length() > RAIL_FIXES) railHits = railHits.substring(railHits.length() - RAIL_FIXES);
        }
        GroupPlaces.Place s = places.nearest(GroupPlaces.SUBWAY, lat, lon, SUBWAY_M);
        if (s == null) {
            subwayAt = 0;
            subwayHop = false;
        } else if (subwayAt > 0) {
            if (GroupPlaces.meters(lat, lon, subwayLat, subwayLon) > SUBWAY_HOP_M) subwayHop = true;
            subwayLat = lat;
            subwayLon = lon;
            subwayAt = time;
        } else if (goodAt > 0 && time - goodAt <= SUBWAY_ARRIVE_MS && GroupPlaces.meters(lat, lon, goodLat, goodLon) > SUBWAY_M) {
            subwayLat = lat;
            subwayLon = lon;
            subwayAt = time;
        }
        goodLat = lat;
        goodLon = lon;
        goodAt = time;
    }

    /** ¿Va en tren o en subte? GroupInbox.ON_SUBWAY, ON_TRAIN o 0. */
    int railMode(long now) {
        if (subwayAt > 0 && now - subwayAt <= SUBWAY_MAX_MS && (subwayHop || now - subwayAt >= SUBWAY_GAP_MS)) return GroupInbox.ON_SUBWAY;
        int near = railHits.replace("0", "").length();
        return inVehicle && near >= 3 && near * 5 >= railHits.length() * 4 ? GroupInbox.ON_TRAIN : 0;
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

    private Arrival onFerryFix(double lat, double lon, long time, GroupPlaces places) {
        GroupPlaces.Place f = places.nearest(GroupPlaces.FERRY, lat, lon, FERRY_M);
        if (f == null) {
            // Salió de una terminal: se juntan las posiciones del viaje (hasta 40; si sobran, una de cada dos).
            if (!ferry.isEmpty() && time - ferryAt <= BOAT_MAX_MS && GroupPlaces.meters(lat, lon, ferryLat, ferryLon) > FERRY_M) {
                String[] pts = boatPoints.isEmpty() ? new String[0] : boatPoints.split(";");
                StringBuilder b = new StringBuilder();
                boolean thin = pts.length >= BOAT_POINTS;
                for (int i = 0; i < pts.length; i++) if (!thin || i % 2 == 0) b.append(pts[i]).append(';');
                boatPoints = b.append(lat).append(',').append(lon).append(',').append(time).toString();
            }
            return null;
        }
        Arrival arrival = null;
        double m = GroupPlaces.meters(ferryLat, ferryLon, f.lat, f.lon);
        if (!ferry.isEmpty() && !ferry.equals(f.name) && m >= BOAT_MIN_M && time - ferryAt <= BOAT_MAX_MS && straight(f, m)) {
            GroupPlaces.Place city = places.nearest(GroupPlaces.CITY, f.lat, f.lon, CITY_M);
            arrival = city != null ? new Arrival(BOAT, city.name, "", city.country) : new Arrival(BOAT, f.name, "", "");
            // Llegó en barco: el viaje en auto hasta el puerto ya no se avisa aparte.
            tripStart = exitAt = 0;
        }
        ferry = f.name;
        ferryLat = f.lat;
        ferryLon = f.lon;
        ferryAt = time;
        boatPoints = "";
        return arrival;
    }

    /** ¿Las posiciones del viaje quedan cerca de la línea recta hasta la terminal b? Sin posiciones (sin señal en el barco), se da por bueno. */
    private boolean straight(GroupPlaces.Place b, double length) {
        double max = Math.max(BOAT_DEVIATION_MIN_M, length * BOAT_DEVIATION);
        if (boatPoints.isEmpty()) return true;
        for (String p : boatPoints.split(";")) {
            String[] v = p.split(",");
            if (v.length != 3) continue;
            if (deviation(Double.parseDouble(v[0]), Double.parseDouble(v[1]), b) > max) return false;
        }
        return true;
    }

    /** Distancia en metros de un punto al segmento de la última terminal a b (aproximación plana). */
    private double deviation(double lat, double lon, GroupPlaces.Place b) {
        double k = Math.cos(Math.toRadians(ferryLat)) * 111_320;
        double ax = 0, ay = 0, bx = (b.lon - ferryLon) * k, by = (b.lat - ferryLat) * 111_320;
        double px = (lon - ferryLon) * k, py = (lat - ferryLat) * 111_320;
        double len2 = bx * bx + by * by;
        double t = len2 == 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / len2));
        return Math.hypot(px - (ax + t * bx), py - (ay + t * by));
    }

    /**
     * ¿Va en barco? Salió de una terminal de ferry hace menos de 12 h, ya está a más de 1 km, no va en un vehículo (en el barco la gente camina
     * por la cubierta) y las dos últimas posiciones dan más de 8 km/h (más que caminando). Solo para el ícono del mapa: el aviso de llegada es aparte.
     */
    boolean onBoat() {
        if (ferry.isEmpty() || inVehicle || boatPoints.isEmpty()) return false;
        String[] pts = boatPoints.split(";");
        String[] last = pts[pts.length - 1].split(",");
        if (last.length != 3) return false;
        double lat = Double.parseDouble(last[0]), lon = Double.parseDouble(last[1]);
        long t = Long.parseLong(last[2]);
        if (t - ferryAt > 12 * 3_600_000L || GroupPlaces.meters(lat, lon, ferryLat, ferryLon) < 1000 || pts.length < 2) return false;
        String[] prev = pts[pts.length - 2].split(",");
        if (prev.length != 3) return false;
        double hours = (t - Long.parseLong(prev[2])) / 3_600_000.0;
        return hours > 0 && GroupPlaces.meters(Double.parseDouble(prev[0]), Double.parseDouble(prev[1]), lat, lon) / 1000 / hours > 8;
    }

    String save() {
        return String.join("|", inVehicle ? "1" : "0", Long.toString(tripStart), Long.toString(exitAt), Double.toString(exitLat), Double.toString(exitLon),
                airport.replace("|", ""), Double.toString(airportLat), Double.toString(airportLon), Long.toString(airportAt), airportCountry.replace("|", ""),
                ferry.replace("|", ""), Double.toString(ferryLat), Double.toString(ferryLon), Long.toString(ferryAt), boatPoints,
                Double.toString(goodLat), Double.toString(goodLon), Long.toString(goodAt), Double.toString(subwayLat), Double.toString(subwayLon), Long.toString(subwayAt), subwayHop ? "1" : "0", railHits);
    }

    static TripWatch load(String s) {
        TripWatch t = new TripWatch();
        String[] f = s == null ? new String[0] : s.split("\\|", -1);
        if (f.length != 9 && f.length != 10 && f.length != 15 && f.length != 23) return t; // 9: antes del país del aeropuerto; 10: antes del barco; 15: antes del subte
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
            t.airportCountry = f.length >= 10 ? f[9] : "";
            if (f.length >= 15) {
                t.ferry = f[10];
                t.ferryLat = Double.parseDouble(f[11]);
                t.ferryLon = Double.parseDouble(f[12]);
                t.ferryAt = Long.parseLong(f[13]);
                t.boatPoints = f[14];
            }
            if (f.length == 23) {
                t.goodLat = Double.parseDouble(f[15]);
                t.goodLon = Double.parseDouble(f[16]);
                t.goodAt = Long.parseLong(f[17]);
                t.subwayLat = Double.parseDouble(f[18]);
                t.subwayLon = Double.parseDouble(f[19]);
                t.subwayAt = Long.parseLong(f[20]);
                t.subwayHop = f[21].equals("1");
                t.railHits = f[22].replaceAll("[^01]", "");
            }
        } catch (NumberFormatException e) {
            return new TripWatch();
        }
        return t;
    }
}
