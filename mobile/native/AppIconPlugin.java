package APP_ID;

import android.content.ComponentName;
import android.content.Context;
import android.content.pm.PackageManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Launcher icon chosen in Ajustes → Icono de la app (platform/native.js calls it as "AppIcon").
 * Each look is an <activity-alias> (IconLight, IconDark, IconClear) added by mobile/patch_android.py;
 * exactly one is enabled. Switching the enabled alias while the app is on screen can close it, so the
 * change waits until the app goes to the background and is applied then.
 */
@CapacitorPlugin(name = "AppIcon")
public class AppIconPlugin extends Plugin {
    private static final String[] LOOKS = { "light", "dark", "clear", "quartz" };
    private static final String[] ALIASES = { "IconLight", "IconDark", "IconClear", "IconQuartz" };
    private String pending = null;

    private ComponentName component(int i) {
        // the aliases live in the app's Java package (= appId), next to MainActivity and this class
        return new ComponentName(getContext().getPackageName(), AppIconPlugin.class.getPackage().getName() + "." + ALIASES[i]);
    }

    private boolean enabled(PackageManager pm, int i) {
        int s = pm.getComponentEnabledSetting(component(i));
        if (s == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT) return i == 0; // manifest: only IconLight
        return s == PackageManager.COMPONENT_ENABLED_STATE_ENABLED;
    }

    private String current() {
        PackageManager pm = getContext().getPackageManager();
        for (int i = 0; i < LOOKS.length; i++) if (enabled(pm, i)) return LOOKS[i];
        return "light";
    }

    @PluginMethod
    public void get(PluginCall call) {
        JSObject r = new JSObject();
        r.put("name", pending != null ? pending : current());
        call.resolve(r);
    }

    @PluginMethod
    public void set(PluginCall call) {
        String name = call.getString("name", "light");
        int idx = -1;
        for (int i = 0; i < LOOKS.length; i++) if (LOOKS[i].equals(name)) idx = i;
        if (idx < 0) { call.reject("unknown icon: " + name); return; }
        pending = name.equals(current()) ? null : name;
        JSObject r = new JSObject();
        r.put("name", name);
        r.put("changed", pending != null);
        call.resolve(r);
    }

    @Override
    protected void handleOnStop() {
        super.handleOnStop();
        apply();
    }

    @Override
    protected void handleOnDestroy() {
        apply();
        super.handleOnDestroy();
    }

    private void apply() {
        if (pending == null) return;
        String name = pending;
        pending = null;
        Context ctx = getContext();
        PackageManager pm = ctx.getPackageManager();
        int on = 0;
        for (int i = 0; i < LOOKS.length; i++) if (LOOKS[i].equals(name)) on = i;
        try {
            // turn the new one on first, so there is never a moment with no launcher entry
            pm.setComponentEnabledSetting(component(on), PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP);
            for (int i = 0; i < LOOKS.length; i++) {
                if (i != on && enabled(pm, i)) {
                    pm.setComponentEnabledSetting(component(i), PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
                }
            }
        } catch (Exception e) {
            android.util.Log.w("AppIcon", "could not switch the launcher icon", e);
        }
    }
}
