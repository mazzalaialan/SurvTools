package ar.vikarg.survtools;

import android.content.Context;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;

/**
 * Lugares para los avisos de llegada del grupo (viajes, etapa 2): localidades, terminales de ómnibus y estaciones de servicio del país actual,
 * y los aeropuertos de todo el mundo (los trae la APK). Los arma la web (`group/arrivalPlaces.ts`) y quedan en un archivo, porque con la app cerrada no hay JS. Las búsquedas
 * recorren la lista entera (unos miles de lugares): pasan pocas veces, al bajar de un vehículo.
 */
final class GroupPlaces {
    static final String FILE = "group-places.txt";
    static final char TOWN = 't', AIRPORT = 'a', TERMINAL = 'b', FUEL = 'f', CITY = 'c', FERRY = 'p', SUBWAY = 's';

    static final class Place {
        final char kind;
        final double lat, lon;
        final String name, code;
        /** Aeropuertos: país (ISO 3166-1, dos letras). */
        final String country;

        Place(char kind, double lat, double lon, String name, String code) {
            this(kind, lat, lon, name, code, "");
        }

        Place(char kind, double lat, double lon, String name, String code, String country) {
            this.kind = kind;
            this.lat = lat;
            this.lon = lon;
            this.name = name;
            this.code = code;
            this.country = country;
        }
    }

    private final List<Place> all = new ArrayList<>();
    /** Vías de tren y subte (líneas `l` de la web, tools/osm-index/rails.mjs): cada tramo, [lat × 1e5, lon × 1e5, …]. */
    private final List<int[]> rails = new ArrayList<>();
    /** El país elegido en la app (línea `h\tAR` del texto de la web): fuera de él, la llegada dice la ciudad y el país. */
    String home = "";
    private static GroupPlaces cached;

    static GroupPlaces parse(String text) {
        GroupPlaces g = new GroupPlaces();
        for (String line : text.split("\n")) {
            String[] f = line.split("\t");
            if (f.length == 2 && f[0].equals("h")) {
                g.home = f[1];
                continue;
            }
            if (f.length == 2 && f[0].equals("l")) {
                String[] v = f[1].split(",");
                if (v.length < 4 || v.length % 2 != 0) continue;
                int[] pts = new int[v.length];
                try {
                    for (int i = 0; i < v.length; i++) pts[i] = Integer.parseInt(v[i]);
                } catch (NumberFormatException e) {
                    continue;
                }
                g.rails.add(pts);
                continue;
            }
            if (f.length < 3 || f[0].length() != 1) continue;
            try {
                g.all.add(new Place(f[0].charAt(0), Double.parseDouble(f[1]), Double.parseDouble(f[2]), f.length > 3 ? f[3] : "", f.length > 4 ? f[4] : ""));
            } catch (NumberFormatException ignored) {
            }
        }
        return g;
    }

    /** Suma los aeropuertos del mundo (assets/airports.txt, tools/airports-data: `lat lon IATA país ciudad`; name = la ciudad). */
    GroupPlaces withAirports(String text) {
        for (String line : text.split("\n")) {
            String[] f = line.split("\t");
            if (f.length < 4) continue;
            try {
                all.add(new Place(AIRPORT, Double.parseDouble(f[0]), Double.parseDouble(f[1]), f.length > 4 ? f[4] : "", f[2], f[3]));
            } catch (NumberFormatException ignored) {
            }
        }
        return this;
    }

    /** Suma las ciudades del mundo (assets/cities.txt, GeoNames de más de 5.000 habitantes: `lat lon nombre país`). */
    GroupPlaces withCities(String text) {
        for (String line : text.split("\n")) {
            String[] f = line.split("\t");
            if (f.length != 4) continue;
            try {
                all.add(new Place(CITY, Double.parseDouble(f[0]), Double.parseDouble(f[1]), f[2], "", f[3]));
            } catch (NumberFormatException ignored) {
            }
        }
        return this;
    }

    private static String asset(Context c, String name) {
        try (java.io.InputStream in = c.getAssets().open(name)) {
            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            return out.toString("UTF-8");
        } catch (Exception e) {
            return "";
        }
    }

    static synchronized void save(Context c, String text) throws Exception {
        try (FileOutputStream out = new FileOutputStream(new File(c.getFilesDir(), FILE))) {
            out.write(text.getBytes(StandardCharsets.UTF_8));
        }
        cached = parse(text).withAirports(asset(c, "airports.txt")).withCities(asset(c, "cities.txt"));
    }

    static synchronized GroupPlaces load(Context c) {
        if (cached == null) {
            File f = new File(c.getFilesDir(), FILE);
            try {
                cached = parse(f.exists() ? new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8) : "");
            } catch (Exception e) {
                cached = new GroupPlaces();
            }
            cached.withAirports(asset(c, "airports.txt")).withCities(asset(c, "cities.txt"));
        }
        return cached;
    }

    /** Distancia en metros (aproximación plana: alcanza para unos kilómetros). */
    static double meters(double lat1, double lon1, double lat2, double lon2) {
        double k = Math.cos(Math.toRadians((lat1 + lat2) / 2));
        return Math.hypot((lat2 - lat1) * 111_320, (lon2 - lon1) * 111_320 * k);
    }

    /** El más cercano de ese tipo a menos de maxM metros, o null. */
    Place nearest(char kind, double lat, double lon, double maxM) {
        Place best = null;
        double bestD = maxM;
        for (Place p : all) {
            if (p.kind != kind) continue;
            double d = meters(lat, lon, p.lat, p.lon);
            if (d <= bestD) {
                bestD = d;
                best = p;
            }
        }
        return best;
    }

    /**
     * ¿Hay una vía a menos de maxM metros? Recorre todos los tramos (Argentina y Chile: unos 40.000 puntos), con un descarte rápido por caja.
     * shortcut: lineal, una vez por posición (cada 30 s en un vehículo); si Brasil entero pesa, una grilla por celdas.
     */
    boolean nearRail(double lat, double lon, double maxM) {
        int la = (int) Math.round(lat * 1e5), lo = (int) Math.round(lon * 1e5);
        double k = Math.cos(Math.toRadians(lat));
        int dLat = (int) Math.ceil(maxM / 1.1132), dLon = (int) Math.ceil(maxM / (1.1132 * Math.max(k, 0.01)));
        for (int[] l : rails)
            for (int i = 0; i + 3 < l.length; i += 2) {
                int a0 = l[i], o0 = l[i + 1], a1 = l[i + 2], o1 = l[i + 3];
                if (la < Math.min(a0, a1) - dLat || la > Math.max(a0, a1) + dLat || lo < Math.min(o0, o1) - dLon || lo > Math.max(o0, o1) + dLon) continue;
                // Distancia al segmento en metros (plano local; 1e-5 grados ≈ 1,1132 m).
                double bx = (o1 - o0) * k * 1.1132, by = (a1 - a0) * 1.1132, px = (lo - o0) * k * 1.1132, py = (la - a0) * 1.1132;
                double len2 = bx * bx + by * by;
                double t = len2 == 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / len2));
                if (Math.hypot(px - t * bx, py - t * by) <= maxM) return true;
            }
        return false;
    }

    boolean isEmpty() {
        return all.isEmpty();
    }
}
