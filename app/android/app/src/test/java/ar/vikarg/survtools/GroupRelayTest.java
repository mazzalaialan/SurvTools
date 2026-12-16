package ar.vikarg.survtools;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class GroupRelayTest {

    /** El mismo valor lo calcula la web (relay.test.ts) y Python (hmac): la APK y la PWA caen en la misma sala. */
    @Test
    public void laSalaSaleDeLaClaveYDelDia() throws Exception {
        byte[] key = new byte[32];
        for (int i = 0; i < 32; i++) key[i] = (byte) i;
        assertEquals("155c10c5508b15433b82f4ea06ec5fcf", GroupRelay.room(key, 20438));
        assertEquals("f06e1ce22c2a1023fbb4589e4e288689", GroupRelay.room(key, 20439)); // otro día, otra sala
    }
}
