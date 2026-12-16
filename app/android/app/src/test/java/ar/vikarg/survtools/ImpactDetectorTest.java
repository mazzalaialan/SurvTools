package ar.vikarg.survtools;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class ImpactDetectorTest {

    private static final double G = ImpactDetector.G;

    /** Cuántas detecciones da una serie: `before` antes del golpe, el golpe y `after` después, a 50 Hz. */
    private static int run(ImpactDetector d, long start, double peak, java.util.function.LongFunction<Double> after, long afterMs) {
        int hits = 0;
        long t = start;
        for (; t < start + 2_000; t += 20) if (d.feed(t, G + Math.sin(t / 100.0) * 3)) hits++; // caminando
        if (d.feed(t, peak)) hits++;
        long end = t + afterMs;
        for (t += 20; t < end; t += 20) if (d.feed(t, after.apply(t))) hits++;
        return hits;
    }

    @Test
    public void unaCaidaYQuedarseQuietoAvisaUnaVez() {
        ImpactDetector d = new ImpactDetector();
        // Rebotes de 1 s y después quieto en el suelo.
        int hits = run(d, 0, 5 * G, t -> t < 3_000 ? G + 6 * Math.sin(t) : G + 0.05 * G * Math.sin(t), 30_000);
        assertEquals(1, hits);
    }

    @Test
    public void unGolpeYSeguirMoviendoseNoAvisa() {
        ImpactDetector d = new ImpactDetector();
        assertEquals(0, run(d, 0, 4 * G, t -> G + Math.sin(t / 100.0) * 4, 30_000)); // tropezó y siguió caminando
        assertEquals(0, run(d, 40_000, 2.5 * G, t -> G, 30_000)); // un salto (menos de 3,5 g) y quieto: no es un golpe
    }

    @Test
    public void quietoPocoTiempoNoAlcanzaYDespuesDeAvisarEsperaDosMinutos() {
        ImpactDetector d = new ImpactDetector();
        assertEquals(0, run(d, 0, 6 * G, t -> t < 8_000 ? G : G + 4 * Math.sin(t), 20_000)); // quieto 6 s y se levantó
        assertEquals(1, run(d, 30_000, 6 * G, t -> G, 15_000));
        assertEquals(0, run(d, 50_000, 6 * G, t -> G, 15_000)); // otro golpe enseguida: no repite
        assertEquals(1, run(d, 200_000, 6 * G, t -> G, 15_000));
    }
}
