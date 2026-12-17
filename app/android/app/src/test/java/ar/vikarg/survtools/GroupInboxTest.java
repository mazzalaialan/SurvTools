package ar.vikarg.survtools;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import org.junit.Test;

public class GroupInboxTest {

    // Armados con modules/group/cipher.ts (sealPacket), secreto 00 01 … 0f: el nativo tiene que leer lo mismo que la web.
    private static final String KEY = "136b4ce1855cc4816bcf311ac16ecb3115ff9ece7ccefc85fb967ddff69003cf";
    private static final String HELP = "0104e7d8f4c8a3f0010203040506000000076b49d2006b52f9c00334a779d1d81f422ce21aa7b37030f2e9f88ef019357712e824ce90d145";
    private static final String ALERT = "0102e7d8f4c8a3f0010203040506000000086b49d2000000000003632a82a87ff46b6cf8693a8cc14a95455e98af414de6bf87303d641efaab0b495ed8d4c786de53c3d40c34fb551aa07ce9";

    // Armado con Web Crypto como sealPacket (iv 00 01 … 0b): beacon de a3f0010203040506, contador y hora 1 800 000 000, -41,1335 -71,3103,
    // 1400 m, ±15 m, posición de 10 s antes y 72 % de batería. cipher.test.ts lo abre con openPacket.
    private static final String BEACON = "0109e7d8f4c8a3f00102030405066b49d2006b49d2000000000003000102030405060708090a0beb8d95e8fe1d1fb17c919112352dc40e15112cdbc55fc7e6b0f8fb3e71816da61b";

    private static byte[] bytes(String hex) {
        byte[] out = new byte[hex.length() / 2];
        for (int i = 0; i < out.length; i++) out[i] = (byte) Integer.parseInt(hex.substring(2 * i, 2 * i + 2), 16);
        return out;
    }

    @Test
    public void abreLosPaquetesDeLaWeb() {
        GroupInbox.Opened help = GroupInbox.open(bytes(KEY), bytes(HELP));
        assertEquals("a3f0010203040506:7", help.id());
        assertTrue(help.isHelp());
        assertEquals(1_800_600_000L, help.expires);

        GroupInbox.Opened alert = GroupInbox.open(bytes(KEY), bytes(ALERT));
        assertEquals(GroupInbox.ALERT, alert.type);
        assertFalse(alert.isHelp());
        assertEquals("Tormenta a las 9", alert.text());
    }

    @Test
    public void llamarAEmergenciasSuenaComoPedidoDeAyuda() {
        GroupInbox.Opened o = new GroupInbox.Opened();
        o.type = GroupInbox.QUICK;
        for (int code : new int[] { GroupInbox.CALLED_EMERGENCY, GroupInbox.CALLED_HEALTH, GroupInbox.CALLED_FIRE }) {
            o.body = new byte[] { (byte) code };
            assertTrue(o.isHelp());
        }
        o.body = new byte[] { GroupInbox.OK };
        assertFalse(o.isHelp());
    }

    @Test
    public void rechazaOtraClaveYPaquetesTocados() {
        byte[] other = bytes(KEY);
        other[0] ^= 1;
        assertNull(GroupInbox.open(other, bytes(HELP)));
        byte[] touched = bytes(HELP);
        touched[17] ^= 1; // el contador va autenticado
        assertNull(GroupInbox.open(bytes(KEY), touched));
        byte[] ttl = bytes(HELP);
        ttl[26] = 0; // el ttl no: cambia al reenviar
        assertTrue(GroupInbox.open(bytes(KEY), ttl).isHelp());
        assertNull(GroupInbox.open(bytes(KEY), Arrays.copyOf(bytes(HELP), 40)));
    }

    @Test
    public void guardaLosUltimos() {
        assertEquals(Arrays.asList(3, 4), GroupInbox.keepLast(Arrays.asList(1, 2, 3, 4), 2));
        assertEquals(Arrays.asList(1), GroupInbox.keepLast(Arrays.asList(1), 2));
    }

    @Test
    public void sellaLaPosicionIgualQueLaWeb() throws Exception {
        byte[] hello = Arrays.copyOf(bytes(HELP), GroupInbox.HEADER); // del «hola» salen la etiqueta del grupo y el origen
        byte[] iv = new byte[12];
        for (int i = 0; i < 12; i++) iv[i] = (byte) i;
        byte[] body = GroupInbox.positionBody(-41.1335, -71.3103, 1400.0, 15.2, 1_799_999_990L, 72);
        assertTrue(Arrays.equals(bytes(BEACON), GroupInbox.seal(bytes(KEY), hello, GroupInbox.BEACON, 1_800_000_000L, 1_800_000_000L, body, iv)));
        GroupInbox.Opened o = GroupInbox.open(bytes(KEY), bytes(BEACON));
        assertEquals(GroupInbox.BEACON, o.type);
        assertEquals(0L, o.expires);
    }

    @Test
    public void laPosicionNuevaReemplazaALaDelMismoCompanero() {
        byte[] beacon = bytes(BEACON);
        byte[] otherOrigin = bytes(BEACON);
        otherOrigin[13] ^= 1;
        assertTrue(GroupInbox.replaces(beacon, bytes(BEACON)));
        assertFalse(GroupInbox.replaces(beacon, otherOrigin));
        assertFalse(GroupInbox.replaces(beacon, bytes(HELP))); // un mensaje no se pisa
        assertFalse(GroupInbox.replaces(bytes(HELP), bytes(HELP)));
    }

    @Test
    public void posicionConModoSoloSiNoEsAPie() {
        assertEquals(17, GroupInbox.positionBody(-41, -71, null, 5, 1_800_000_000L, 50).length);
        byte[] car = GroupInbox.positionBody(-41, -71, null, 5, 1_800_000_000L, 50, GroupInbox.IN_VEHICLE);
        assertEquals(18, car.length);
        assertEquals(GroupInbox.IN_VEHICLE, car[17]);
    }
}
