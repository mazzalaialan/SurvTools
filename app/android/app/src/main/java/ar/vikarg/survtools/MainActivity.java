package ar.vikarg.survtools;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Los plugins propios de la app se registran antes de que arranque el puente de Capacitor.
        registerPlugin(SystemColorPlugin.class);
        registerPlugin(IncomingFilePlugin.class);
        registerPlugin(VoskPlugin.class);
        registerPlugin(HeartLogPlugin.class);
        registerPlugin(PhoneRadioPlugin.class);
        registerPlugin(RadioPlayerPlugin.class);
        registerPlugin(NearbyProbePlugin.class);
        registerPlugin(GroupLinkPlugin.class);
        registerPlugin(StepLogPlugin.class);
        registerPlugin(HealthLinkPlugin.class);
        registerPlugin(DailySummaryPlugin.class);
        registerPlugin(ScaleWatchPlugin.class);
        registerPlugin(AppDataPlugin.class);
        registerPlugin(PushKeyPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
