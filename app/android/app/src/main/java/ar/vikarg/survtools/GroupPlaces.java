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

    boolean isEmpty() {
        return all.isEmpty();
    }
}
