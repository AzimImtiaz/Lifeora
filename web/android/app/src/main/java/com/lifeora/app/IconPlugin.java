package com.lifeora.app;

import android.content.ComponentName;
import android.content.pm.PackageManager;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Map;

/** Gives the icon on the home screen the accent color of the app. Each color is an activity-alias in the manifest. */
@CapacitorPlugin(name = "Icon")
public class IconPlugin extends Plugin {

    private static final Map<String, String> ALIASES = Map.of(
        "emerald", "MainActivity",
        "blue", "IconBlue",
        "purple", "IconPurple",
        "teal", "IconTeal",
        "rose", "IconRose",
        "orange", "IconOrange",
        "mono", "IconMono"
    );

    private volatile String wanted;

    @PluginMethod
    public void choose(PluginCall call) {
        String alias = ALIASES.get(call.getString("color", ""));
        if (alias == null) {
            call.reject("Unknown color");
            return;
        }
        wanted = alias;
        call.resolve();
    }

    /** Some home screens blink or close the app when the icon changes, so it happens when the person leaves the app. */
    @Override
    protected void handleOnStop() {
        String alias = wanted;
        if (alias == null) return;
        // The new one first, so that there is an icon at every moment.
        turn(alias, true);
        for (String other : ALIASES.values()) if (!other.equals(alias)) turn(other, false);
    }

    private void turn(String alias, boolean on) {
        PackageManager packages = getContext().getPackageManager();
        ComponentName name = new ComponentName(getContext(), "com.lifeora.app." + alias);
        int now = packages.getComponentEnabledSetting(name);
        boolean isOn = now == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT ? alias.equals("MainActivity") : now == PackageManager.COMPONENT_ENABLED_STATE_ENABLED;
        if (isOn == on) return;
        int next = on ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED;
        packages.setComponentEnabledSetting(name, next, PackageManager.DONT_KILL_APP);
    }
}
