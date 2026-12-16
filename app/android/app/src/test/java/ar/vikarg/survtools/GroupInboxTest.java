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
}
