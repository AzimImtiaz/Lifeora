package com.lifeora.app;

import android.content.ComponentName;
import android.content.pm.PackageManager;
import android.os.Build;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Map;

/** Gives the icon on the home screen and the start logo the accent color of the app. Each color has an activity-alias in the manifest and a style. */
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

    private static final Map<String, Integer> STARTS = Map.of(
        "emerald", R.style.AppTheme_NoActionBarLaunch,
        "blue", R.style.AppTheme_NoActionBarLaunch_Blue,
        "purple", R.style.AppTheme_NoActionBarLaunch_Purple,
        "teal", R.style.AppTheme_NoActionBarLaunch_Teal,
        "rose", R.style.AppTheme_NoActionBarLaunch_Rose,
        "orange", R.style.AppTheme_NoActionBarLaunch_Orange,
        "mono", R.style.AppTheme_NoActionBarLaunch_Mono
    );

    private volatile String wanted;

    @PluginMethod
    public void choose(PluginCall call) {
        String color = call.getString("color", "");
        String alias = ALIASES.get(color);
        if (alias == null) {
            call.reject("Unknown color");
            return;
        }
        wanted = alias;
        getActivity().runOnUiThread(() -> {
            // The phone remembers this for the next start. Before Android 12 the start logo keeps its own color.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) getActivity().getSplashScreen().setSplashScreenTheme(STARTS.get(color));
            call.resolve();
        });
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
