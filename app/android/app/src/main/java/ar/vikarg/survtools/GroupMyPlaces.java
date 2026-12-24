package ar.vikarg.survtools;

import java.util.ArrayList;
import java.util.List;

/**
 * Mis waypoints para los avisos «Alan llegó a Casa» / «se fue de Casa» con la app cerrada, como group/places.ts: a menos de 100 m de uno
 * está en él, y se va al pasar los 150 m. Los manda la web (una línea por lugar: id, lat, lon y nombre, separados por tabuladores).
 */
final class GroupMyPlaces {

    static final double IN_M = 100, OUT_M = 150;

    static final class Place {
        final String id, name;
        final double lat, lon;

        Place(String id, double lat, double lon, String name) {
            this.id = id;
            this.lat = lat;
            this.lon = lon;
            this.name = name;
        }
    }

    final List<Place> places = new ArrayList<>();

    static GroupMyPlaces parse(String text) {
        GroupMyPlaces g = new GroupMyPlaces();
        if (text == null) return g;
        for (String line : text.split("\n")) {
            String[] f = line.split("\t", 4);
            if (f.length < 4) continue;
            try {
                g.places.add(new Place(f[0], Double.parseDouble(f[1]), Double.parseDouble(f[2]), f[3]));
            } catch (NumberFormatException ignored) {
                // una línea rota no tira las demás
            }
        }
        return g;
    }

    Place byId(String id) {
        for (Place p : places) if (p.id.equals(id)) return p;
        return null;
    }

    /** En cuál está: sigue en el de antes hasta alejarse 150 m; si no, el más cercano a menos de 100 m; null en ninguno. */
    Place placeFor(double lat, double lon, String currentId) {
        Place current = currentId == null ? null : byId(currentId);
        if (current != null && meters(current.lat, current.lon, lat, lon) <= OUT_M) return current;
        Place best = null;
        double bestM = IN_M;
        for (Place p : places) {
            double m = meters(p.lat, p.lon, lat, lon);
            if (m <= bestM) {
                best = p;
                bestM = m;
            }
        }
        return best;
    }

    /** Cerca de un compañero, como nearEvent de places.ts: a 300 m avisa, y otra vez recién después de pasar los 500 m. */
    static final double NEAR_M = 300, FAR_M = 500;

    /** {cerca, avisar}; prev null = la primera vez que se lo ve (si salieron juntos, no es un encuentro). */
    static boolean[] nearEvent(Boolean prev, double meters) {
        if (meters <= NEAR_M) return new boolean[] {true, Boolean.FALSE.equals(prev)};
        if (meters > FAR_M || prev == null) return new boolean[] {false, false};
        return new boolean[] {prev, false};
    }

    /** Haversine, como distanceMeters de geo.ts (sin Android: se prueba con JUnit). */
    static double meters(double lat1, double lon1, double lat2, double lon2) {
        double r = 6_371_008.8, dLat = Math.toRadians(lat2 - lat1), dLon = Math.toRadians(lon2 - lon1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return 2 * r * Math.asin(Math.sqrt(a));
    }
}
