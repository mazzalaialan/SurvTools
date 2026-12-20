package ar.vikarg.survtools;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;

import org.junit.Test;

/** Viajes simulados (sin teléfono): subidas, bajadas y posiciones con hora, contra unos pocos lugares de verdad. */
public class TripWatchTest {
    private static final long MIN = 60_000, H = 60 * MIN, T0 = 1_800_000_000_000L;
    private static final GroupPlaces PLACES = GroupPlaces.parse(String.join("\n",
            "t\t-34.59\t-58.637\tHurlingham, Buenos Aires",
            "t\t-32.89\t-68.83\tMendoza, Mendoza",
            "t\t-33.3\t-66.33\tSan Luis, San Luis",
            "a\t-34.81704\t-58.53962\tEzeiza\tEZE",
            "a\t-34.55948\t-58.41646\tAeroparque\tAEP",
            "a\t-32.83176\t-68.79605\tMendoza\tMDZ",
            "b\t-32.8946\t-68.8311\tTerminal de Ómnibus Mendoza",
            "f\t-33.3001\t-66.3301",
            "p\t-34.6\t-58.36\tBuquebus Dársena Norte",
            "p\t-34.475\t-57.84\tPuerto de Colonia",
            "p\t-34.425\t-58.575\tEstación Fluvial Tigre",
            "s\t-34.6087\t-58.3711",
            "s\t-34.5918\t-58.3746")).withAirports(String.join("\n",
            "-34.8222\t-58.5358\tEZE\tAR",
            "40.4934\t-3.5722\tMAD\tES\tMadrid",
            "-33.3903\t-70.7947\tSCL\tCL")).withCities(String.join("\n",
            "-33.036\t-71.63\tValparaíso\tCL",
            "-34.59\t-58.629\tHurlingham\tAR",
            "-32.889\t-68.846\tMendoza\tAR",
            "-27.0\t-60.0\tPueblo Lejano\tAR",
            "-34.471\t-57.844\tColonia del Sacramento\tUY"));
    static {
        PLACES.home = "AR";
    }

    @Test
    public void vueloDeEzeizaAMendoza() {
        TripWatch w = new TripWatch();
        assertNull(w.onFix(-34.818, -58.54, T0, PLACES));
        TripWatch.Arrival a = w.onFix(-32.832, -68.797, T0 + 2 * H, PLACES);
        assertNotNull(a);
        assertEquals(TripWatch.FLIGHT, a.kind);
        assertEquals("EZE", a.from);
        assertEquals("MDZ", a.to);
        // Otra posición en el mismo aeropuerto: no repite.
        assertNull(w.onFix(-32.832, -68.797, T0 + 2 * H + 3 * MIN, PLACES));
    }

    @Test
    public void vueloAOtroPaisDiceElPais() {
        TripWatch w = new TripWatch();
        w.onFix(-34.822, -58.536, T0, PLACES); // EZE de la lista mundial (AR)
        TripWatch.Arrival a = w.onFix(40.49, -3.57, T0 + 13 * H, PLACES);
        assertNotNull(a);
        assertEquals(TripWatch.LANDED, a.kind);
        assertEquals("MAD", a.from);
        assertEquals("ES", a.to);
        byte[] b = a.body();
        assertEquals(TripWatch.LANDED, b[0]);
        assertEquals("MAD\nES\nMadrid", new String(b, 1, b.length - 1, java.nio.charset.StandardCharsets.UTF_8));
        // Y de vuelta a Chile, también otro país.
        // Sin ciudad en la lista: aeropuerto y país.
        TripWatch.Arrival cl = w.onFix(-33.39, -70.79, T0 + 27 * H, PLACES);
        assertEquals("CL", cl.to);
        assertEquals("SCL\nCL", new String(cl.body(), 1, cl.body().length - 1, java.nio.charset.StandardCharsets.UTF_8));
    }

    @Test
    public void deEzeizaAAeroparqueNoEsUnVuelo() {
        TripWatch w = new TripWatch();
        w.onFix(-34.818, -58.54, T0, PLACES);
        assertNull(w.onFix(-34.56, -58.417, T0 + 40 * MIN, PLACES)); // 30 km: en auto
    }

    @Test
    public void manejarHastaOtroAeropuertoNoEsUnVuelo() {
        TripWatch w = new TripWatch();
        w.onFix(-34.818, -58.54, T0, PLACES);
        assertNull(w.onFix(-32.832, -68.797, T0 + 12 * H, PLACES)); // 1000 km en 12 h: ~85 km/h
    }

    @Test
    public void microDeMasDe3HorasHastaLaTerminal() {
        TripWatch w = new TripWatch();
        w.onVehicle(true, T0);
        // Parada corta en el camino: no corta el viaje.
        w.onVehicle(false, T0 + 2 * H);
        w.onFix(-33.0, -67.0, T0 + 2 * H + MIN, PLACES);
        assertNull(w.check(T0 + 2 * H + 10 * MIN, PLACES));
        w.onVehicle(true, T0 + 2 * H + 15 * MIN);
        w.onVehicle(false, T0 + 13 * H);
        w.onFix(-32.8947, -68.8312, T0 + 13 * H + MIN, PLACES);
        assertNull(w.check(T0 + 13 * H + 19 * MIN, PLACES));
        TripWatch.Arrival a = w.check(T0 + 13 * H + 20 * MIN, PLACES);
        assertNotNull(a);
        assertEquals("Terminal de Ómnibus Mendoza", a.place);
        assertNull(w.check(T0 + 14 * H, PLACES)); // una sola vez
    }

    @Test
    public void autoHastaCasaDiceLaLocalidad() {
        TripWatch w = new TripWatch();
        w.onVehicle(true, T0);
        w.onVehicle(false, T0 + 4 * H);
        w.onFix(-34.6, -58.65, T0 + 4 * H + 30_000, PLACES);
        TripWatch.Arrival a = w.onFix(-34.6, -58.65, T0 + 4 * H + 21 * MIN, PLACES);
        assertNotNull(a);
        assertEquals("Hurlingham, Buenos Aires", a.place);
    }

    @Test
    public void viajeAOtroPaisDiceCiudadYPais() {
        TripWatch w = new TripWatch();
        w.onVehicle(true, T0);
        w.onVehicle(false, T0 + 8 * H);
        w.onFix(-33.04, -71.62, T0 + 8 * H + MIN, PLACES);
        TripWatch.Arrival a = w.check(T0 + 8 * H + 20 * MIN, PLACES);
        assertNotNull(a);
        assertEquals(TripWatch.CITY, a.kind);
        assertEquals("Valparaíso\nCL", new String(a.body(), 1, a.body().length - 1, java.nio.charset.StandardCharsets.UTF_8));
    }

    @Test
    public void enElPaisSinLocalidadCercaUsaLaCiudadDelMundo() {
        TripWatch w = new TripWatch();
        w.onVehicle(true, T0);
        w.onVehicle(false, T0 + 4 * H);
        w.onFix(-27.1, -60.1, T0 + 4 * H + MIN, PLACES);
        TripWatch.Arrival a = w.check(T0 + 4 * H + 20 * MIN, PLACES);
        assertEquals(TripWatch.CITY, a.kind);
        assertEquals("Pueblo Lejano", a.place);
        assertEquals("AR", a.to);
    }

    @Test
    public void enUnaEstacionDeServicioEsperaUnaHora() {
        TripWatch w = new TripWatch();
        w.onVehicle(true, T0);
        w.onVehicle(false, T0 + 5 * H);
        w.onFix(-33.3001, -66.3301, T0 + 5 * H + MIN, PLACES);
        assertNull(w.check(T0 + 5 * H + 30 * MIN, PLACES));
        assertEquals(T0 + 6 * H, w.nextCheck(T0 + 5 * H + 30 * MIN));
        // Vuelve a subir antes de la hora: sigue el mismo viaje.
        w.onVehicle(true, T0 + 5 * H + 40 * MIN);
        assertEquals(T0, w.tripStart);
        // Y al final, sin estación cerca, en San Luis.
        w.onVehicle(false, T0 + 6 * H);
        w.onFix(-33.31, -66.34, T0 + 6 * H + MIN, PLACES);
        assertEquals("San Luis, San Luis", w.check(T0 + 6 * H + 20 * MIN, PLACES).place);
    }

    @Test
    public void viajeCortoNoAvisa() {
        TripWatch w = new TripWatch();
        w.onVehicle(true, T0);
        w.onVehicle(false, T0 + 2 * H);
        w.onFix(-34.6, -58.65, T0 + 2 * H + MIN, PLACES);
        assertNull(w.check(T0 + 3 * H, PLACES));
        assertEquals(0, w.tripStart);
    }

    @Test
    public void sinPosicionDespuesDeBajarNoAvisa() {
        TripWatch w = new TripWatch();
        w.onVehicle(true, T0);
        w.onVehicle(false, T0 + 4 * H);
        assertNull(w.check(T0 + 5 * H, PLACES));
    }

    @Test
    public void sobreviveAUnReinicioDelServicio() {
        TripWatch w = new TripWatch();
        w.onVehicle(true, T0);
        w.onFix(-34.818, -58.54, T0, PLACES);
        w.onVehicle(false, T0 + 4 * H);
        TripWatch r = TripWatch.load(w.save());
        assertEquals(w.save(), r.save());
        assertEquals(T0, r.tripStart);
        assertEquals("EZE", r.airport);
        assertEquals(0, TripWatch.load("roto").tripStart);
    }

    @Test
    public void cuerpoDelMensaje() {
        TripWatch w = new TripWatch();
        w.onFix(-34.818, -58.54, T0, PLACES);
        byte[] b = w.onFix(-32.832, -68.797, T0 + 2 * H, PLACES).body();
        assertEquals(TripWatch.FLIGHT, b[0]);
        assertEquals("EZE\nMDZ", new String(b, 1, b.length - 1, java.nio.charset.StandardCharsets.UTF_8));
    }

    @Test
    public void barcoDeBuenosAiresAColonia() {
        TripWatch w = new TripWatch();
        assertNull(w.onFix(-34.6, -58.361, T0, PLACES));
        // En el medio del Río de la Plata, cerca de la línea recta: va en barco.
        assertNull(w.onFix(-34.55, -58.2, T0 + 20 * MIN, PLACES));
        assertNull(w.onFix(-34.52, -58.0, T0 + 40 * MIN, PLACES));
        assertEquals(true, w.onBoat());
        TripWatch.Arrival a = w.onFix(-34.476, -57.841, T0 + 75 * MIN, PLACES);
        assertNotNull(a);
        assertEquals(TripWatch.BOAT, a.kind);
        assertEquals("Colonia del Sacramento\nUY", new String(a.body(), 1, a.body().length - 1, java.nio.charset.StandardCharsets.UTF_8));
        assertEquals(false, w.onBoat());
    }

    @Test
    public void enAutoDeUnPuertoAOtroNoEsBarco() {
        TripWatch w = new TripWatch();
        w.onVehicle(true, T0 - MIN);
        w.onFix(-34.6, -58.361, T0, PLACES);
        // Por la Panamericana, tierra adentro (a unos 5 km de la línea recta hasta Tigre).
        w.onFix(-34.53, -58.52, T0 + 20 * MIN, PLACES);
        assertEquals(false, w.onBoat()); // va en un vehículo
        assertNull(w.onFix(-34.426, -58.576, T0 + 45 * MIN, PLACES));
    }

    @Test
    public void barcoSobreviveAUnReinicio() {
        TripWatch w = new TripWatch();
        w.onFix(-34.6, -58.361, T0, PLACES);
        w.onFix(-34.55, -58.2, T0 + 20 * MIN, PLACES);
        TripWatch r = TripWatch.load(w.save());
        assertEquals(w.save(), r.save());
        assertNotNull(r.onFix(-34.476, -57.841, T0 + 75 * MIN, PLACES));
    }

    /** Subte: Plaza de Mayo (-34.6087, -58.3711) y Retiro (-34.5918, -58.3746), a unos 1,9 km. */
    @Test
    public void subteSinGpsDespuesDeLlegarAUnaBoca() {
        TripWatch w = new TripWatch();
        w.onRailFix(-34.6120, -58.3740, 10, T0, PLACES); // por la calle, a ~450 m
        w.onRailFix(-34.6088, -58.3712, 15, T0 + 4 * MIN, PLACES); // en la boca
        assertEquals(0, w.railMode(T0 + 5 * MIN));
        w.onRailFix(-34.62, -58.39, 1500, T0 + 5 * MIN, PLACES); // la red celular: no cuenta
        w.onRailFix(-34.6088, -58.3712, 15, T0 + 4 * MIN, PLACES); // la última conocida, repetida
        assertEquals(GroupInbox.ON_SUBWAY, w.railMode(T0 + 6 * MIN));
        TripWatch r = TripWatch.load(w.save());
        assertEquals(w.save(), r.save());
        assertEquals(GroupInbox.ON_SUBWAY, r.railMode(T0 + 6 * MIN));
        assertEquals(0, w.railMode(T0 + 4 * MIN + 91 * MIN)); // ningún viaje en subte dura tanto
        w.onRailFix(-34.6000, -58.3900, 8, T0 + 20 * MIN, PLACES); // salió a la calle, lejos de las bocas
        assertEquals(0, w.railMode(T0 + 25 * MIN));
    }

    @Test
    public void subteReapareceEnOtraEstacion() {
        TripWatch w = new TripWatch();
        w.onRailFix(-34.6120, -58.3740, 10, T0, PLACES);
        w.onRailFix(-34.6088, -58.3712, 15, T0 + 3 * MIN, PLACES);
        w.onRailFix(-34.5919, -58.3747, 20, T0 + 4 * MIN, PLACES); // wifi de la estación Retiro, sin hueco
        assertEquals(GroupInbox.ON_SUBWAY, w.railMode(T0 + 4 * MIN));
    }

    @Test
    public void enCasaAlLadoDeUnaBocaNoEsSubte() {
        TripWatch w = new TripWatch();
        w.onRailFix(-34.6090, -58.3713, 25, T0, PLACES);
        w.onRailFix(-34.6090, -58.3714, 25, T0 + 3 * MIN, PLACES);
        assertEquals(0, w.railMode(T0 + 30 * MIN)); // adentro sin GPS: no llegó de otro lado
    }

    /** Tren: una vía recta de norte a sur por la longitud -58.50 (Mitre imaginario) en un paquete aparte. */
    private static final GroupPlaces RAILS = GroupPlaces.parse("l\t-3450000,-5850000,-3470000,-5850000");

    @Test
    public void trenEnUnVehiculoPegadoALaVia() {
        TripWatch w = new TripWatch();
        w.onVehicle(true, T0);
        w.onRailFix(-34.55, -58.5002, 10, T0 + MIN, RAILS); // ~18 m
        w.onRailFix(-34.56, -58.5003, 10, T0 + 2 * MIN, RAILS);
        assertEquals(0, w.railMode(T0 + 2 * MIN)); // dos no alcanzan
        w.onRailFix(-34.57, -58.5001, 10, T0 + 3 * MIN, RAILS);
        assertEquals(GroupInbox.ON_TRAIN, w.railMode(T0 + 3 * MIN));
        w.onRailFix(-34.58, -58.51, 10, T0 + 4 * MIN, RAILS); // ~900 m: una fuera, todavía 3 de 4 no llega al 80 %
        assertEquals(0, w.railMode(T0 + 4 * MIN));
        w.onRailFix(-34.59, -58.5001, 10, T0 + 5 * MIN, RAILS);
        assertEquals(GroupInbox.ON_TRAIN, w.railMode(T0 + 5 * MIN)); // 4 de 5
        TripWatch r = TripWatch.load(w.save());
        assertEquals(w.save(), r.save());
        assertEquals(GroupInbox.ON_TRAIN, r.railMode(T0 + 5 * MIN));
        w.onVehicle(false, T0 + 6 * MIN); // bajó
        assertEquals(0, w.railMode(T0 + 6 * MIN));
    }

    @Test
    public void caminandoAlLadoDeLaViaNoEsTren() {
        TripWatch w = new TripWatch();
        for (int i = 1; i <= 5; i++) w.onRailFix(-34.55 - i * 0.001, -58.5002, 10, T0 + i * MIN, RAILS);
        assertEquals(0, w.railMode(T0 + 5 * MIN));
    }
}
