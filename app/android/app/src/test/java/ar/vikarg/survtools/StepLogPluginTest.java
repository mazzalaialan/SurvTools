package ar.vikarg.survtools;

import static org.junit.Assert.assertArrayEquals;

import org.junit.Test;

public class StepLogPluginTest {

    @Test
    public void laPrimeraLecturaSoloFijaElPuntoDePartida() {
        assertArrayEquals(new long[] { 12000, 0 }, StepLogPlugin.advance(-1, 12000));
    }

    @Test
    public void sumaLoQueAvanzo() {
        assertArrayEquals(new long[] { 12050, 50 }, StepLogPlugin.advance(12000, 12050));
        assertArrayEquals(new long[] { 12050, 0 }, StepLogPlugin.advance(12050, 12050));
    }

    @Test
    public void siElTelefonoSeReinicioArrancaDeNuevo() {
        assertArrayEquals(new long[] { 30, 0 }, StepLogPlugin.advance(12050, 30));
    }
}
