#!/usr/bin/env python3
"""Native tweaks to the generated Android project (run after `npx cap sync android`).

- App shortcuts (long-press the icon): Plan de hoy, Repaso, Cuaderno de errores. They open
  estudiapp://open/<page>, which platform/native.js turns into the page's #hash.
- estudiapp:// intent-filter, so the browser can return to the app after Google sign-in (estudiapp://auth).
- Small white notification icon (ic_stat_estudiapp) for the reminders.
- Launcher icon you can pick in Ajustes → Icono de la app (Claro, Oscuro, Cristal, Cuarzo): the icons from
  mobile/icons (scripts/make_android_icons.py), one <activity-alias> per look (only one enabled) and the
  AppIcon plugin (mobile/native/AppIconPlugin.java) that switches them. The app shortcuts hang off each alias.
- Launch splash: the book on the loading screen's colour instead of a black window, kept until the web layer
  has painted (MainActivity), then faded out.
- Push notifications: copies mobile/google-services.json (Firebase) into the app when it exists and
  sets the default icon and channel for Firebase notifications.
- Edge-to-edge on every Android version (Play Console asks for it when targeting SDK 35+): MainActivity calls
  EdgeToEdge.enable() and Capacitor's SystemBars hands the insets to the web layer as --safe-area-inset-* (platform/native.js).
- R8 for the release build: code shrinking, optimisation and obfuscation (Play Console flags DEX obfuscation under 25%),
  with keep rules for what the plugins reach by reflection (proguard-rules.pro below).
- Release signing: if ANDROID_KEYSTORE_PATH is set, the release build is signed with it
  (passwords and alias from ANDROID_KEYSTORE_PASSWORD / ANDROID_KEY_ALIAS / ANDROID_KEY_PASSWORD).
"""
import json, re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
APP = HERE / "android" / "app"
RES = APP / "src" / "main" / "res"
# R8 keep rules (appended to app/proguard-rules.pro). Capacitor's own consumer rules already keep every Plugin subclass
# and its @PluginMethod / callbacks (our AppIcon and NbClipboard included) and the @JavascriptInterface bridge. These
# cover what the other plugins reach by reflection and don't ship rules for.
PROGUARD_RULES = """# --- estudiapp keep rules (mobile/patch_android.py) ---
# readable crash reports: keep line numbers, hide file names (the mapping in the bundle restores them on Play)
-keepattributes SourceFile,LineNumberTable,Signature,*Annotation*,InnerClasses,EnclosingMethod
-renamesourcefileattribute SourceFile

# Capacitor bridge: the web layer calls these by name through @JavascriptInterface; plugins are loaded by class name
# from capacitor.plugins.json
-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }
-keep class * extends com.getcapacitor.Plugin { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }

# @capgo/capacitor-updater (live updates): its own rules aren't exported to the app. It reads Bridge.msgHandler and
# builds PluginCall by reflection, and looks up androidx.webkit (WebViewFeature, WebViewCompat) by name.
-keep class ee.forgr.capacitor_updater.** { *; }
-keep class com.getcapacitor.Bridge { com.getcapacitor.MessageHandler msgHandler; }
-keep class com.getcapacitor.MessageHandler { *; }
-keep class com.getcapacitor.PluginCall {
    <init>(com.getcapacitor.MessageHandler, java.lang.String, java.lang.String, java.lang.String, com.getcapacitor.JSObject);
}
-keep class * implements com.getcapacitor.PluginHandle { public void invoke(java.lang.String, com.getcapacitor.PluginCall); }
-keep class androidx.webkit.WebViewFeature { *; }
-keep class androidx.webkit.WebViewCompat { *; }
-dontwarn io.ionic.backgroundrunner.**

# Capacitor's android_res:// handler reads R fields by name
-keepclassmembers class **.R$* { public static <fields>; }
"""

app_id = json.loads((HERE / "capacitor.config.json").read_text(encoding="utf-8"))["appId"]

SHORTCUTS = [("plan", "Plan de hoy", "Plan de estudio de hoy"), ("repaso", "Repaso", "Repaso del día"),
             ("errores", "Errores", "Cuaderno de errores")]
items = "".join(f"""
  <shortcut android:shortcutId="{sid}" android:enabled="true" android:icon="@mipmap/ic_launcher"
      android:shortcutShortLabel="@string/sc_{sid}_s" android:shortcutLongLabel="@string/sc_{sid}_l">
    <intent android:action="android.intent.action.VIEW" android:targetPackage="{app_id}"
        android:targetClass="{app_id}.MainActivity" android:data="estudiapp://open/{sid}" />
  </shortcut>""" for sid, _, _ in SHORTCUTS)
(RES / "xml").mkdir(parents=True, exist_ok=True)
(RES / "xml" / "shortcuts.xml").write_text(
    '<?xml version="1.0" encoding="utf-8"?>\n<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">'
    + items + "\n</shortcuts>\n", encoding="utf-8")

strings = RES / "values" / "strings.xml"
s = strings.read_text(encoding="utf-8")
extra = "".join(f'    <string name="sc_{sid}_s">{short}</string>\n    <string name="sc_{sid}_l">{long}</string>\n'
                for sid, short, long in SHORTCUTS)
if "sc_plan_s" not in s:
    s = s.replace("</resources>", extra + "</resources>", 1)
    strings.write_text(s, encoding="utf-8")

manifest = APP / "src" / "main" / "AndroidManifest.xml"
m = manifest.read_text(encoding="utf-8")
# estudiapp:// links open the app: Google sign-in comes back through estudiapp://auth#access_token=…
# (the browser can only hand it over with an intent-filter; the shortcuts above target the activity directly)
scheme = ('\n            <intent-filter>\n'
          '                <action android:name="android.intent.action.VIEW" />\n'
          '                <category android:name="android.intent.category.DEFAULT" />\n'
          '                <category android:name="android.intent.category.BROWSABLE" />\n'
          '                <data android:scheme="estudiapp" />\n'
          '            </intent-filter>\n')
if 'android:scheme="estudiapp"' not in m:
    if "</activity>" not in m:
        sys.exit("patch_android: </activity> not found in AndroidManifest.xml")
    m = m.replace("</activity>", scheme + "        </activity>", 1)
    manifest.write_text(m, encoding="utf-8")

# Launcher icon to pick (Claro, Oscuro, Cristal, Cuarzo). Android can only switch between icons built into the APK:
# MainActivity loses its launcher entry and each look gets an <activity-alias> pointing at it, with only the
# chosen one enabled (AppIconPlugin flips them). The shortcuts belong to the launcher entry, so every alias has them.
ICONS = [("light", "Light", True), ("dark", "Dark", False), ("clear", "Clear", False), ("quartz", "Quartz", False)]
ICON_BG = {"light": "#FFF4F7FD", "dark": "#FF05070E", "clear": "#FF6366F1", "quartz": "#FFF2D6E2"}
for d in ("drawable-nodpi", "mipmap-nodpi", "mipmap-anydpi-v26"):
    (RES / d).mkdir(parents=True, exist_ok=True)
colors = ""
for v, _, _ in ICONS:
    (RES / "drawable-nodpi" / f"ic_launcher_{v}_fg.png").write_bytes((HERE / "icons" / f"ic_launcher_{v}_fg.png").read_bytes())
    (RES / "mipmap-nodpi" / f"ic_launcher_{v}.png").write_bytes((HERE / "icons" / f"ic_launcher_{v}.png").read_bytes())
    (RES / "mipmap-anydpi-v26" / f"ic_launcher_{v}.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
        f'    <background android:drawable="@color/ic_launcher_{v}_bg" />\n'
        f'    <foreground android:drawable="@drawable/ic_launcher_{v}_fg" />\n</adaptive-icon>\n', encoding="utf-8")
    colors += f'    <color name="ic_launcher_{v}_bg">{ICON_BG[v]}</color>\n'
(RES / "values" / "app_icons.xml").write_text(
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n' + colors + "</resources>\n", encoding="utf-8")
m = manifest.read_text(encoding="utf-8")
if "activity-alias" not in m:
    launcher = re.compile(r'\s*<intent-filter>\s*<action android:name="android.intent.action.MAIN"\s*/>\s*'
                          r'<category android:name="android.intent.category.LAUNCHER"\s*/>\s*</intent-filter>')
    if len(launcher.findall(m)) != 1:
        sys.exit("patch_android: MainActivity's launcher intent-filter not found in AndroidManifest.xml")
    m = launcher.sub("", m, 1)
    aliases = "".join(f'''
        <activity-alias android:name="{app_id}.Icon{name}" android:targetActivity=".MainActivity"
            android:enabled="{str(on).lower()}" android:exported="true" android:label="@string/app_name"
            android:icon="@mipmap/ic_launcher_{v}" android:roundIcon="@mipmap/ic_launcher_{v}">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
            <meta-data android:name="android.app.shortcuts" android:resource="@xml/shortcuts" />
        </activity-alias>''' for v, name, on in ICONS)
    i = m.index("</activity>") + len("</activity>")
    m = m[:i] + aliases + m[i:]
    manifest.write_text(m, encoding="utf-8")
src = APP / "src" / "main" / "java" / Path(*app_id.split("."))
# native plugins in mobile/native (AppIcon: launcher icon; NbClipboard: "Pegar" in the notebook's page menu)
for name in ("AppIconPlugin", "ClipboardReadPlugin"):
    plugin = (HERE / "native" / f"{name}.java").read_text(encoding="utf-8").replace("package APP_ID;", f"package {app_id};")
    (src / f"{name}.java").write_text(plugin, encoding="utf-8")
main_activity = src / "MainActivity.java"
ma = main_activity.read_text(encoding="utf-8")
if "AppIconPlugin" not in ma:
    if not re.search(r"extends BridgeActivity\s*\{\s*\}", ma):
        sys.exit("patch_android: MainActivity.java isn't the plain Capacitor one, can't register AppIconPlugin")
    ma = re.sub(r"extends BridgeActivity\s*\{\s*\}", lambda _: """extends BridgeActivity {
    // the launch splash stays until the web layer has painted its first frame (or 4 s, whatever comes first)
    private volatile boolean webReady = false;

    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        androidx.core.splashscreen.SplashScreen splash = androidx.core.splashscreen.SplashScreen.installSplashScreen(this);
        splash.setKeepOnScreenCondition(() -> !webReady);
        splash.setOnExitAnimationListener(p -> p.getView().animate().alpha(0f).setDuration(200).withEndAction(p::remove).start());
        // draw behind the status and navigation bars on every Android version, not only 15+ (Play Console asks for
        // it when targeting SDK 35); Capacitor's SystemBars then passes the insets to the web layer (platform/native.js)
        androidx.activity.EdgeToEdge.enable(this);
        registerPlugin(AppIconPlugin.class);
        registerPlugin(ClipboardReadPlugin.class);
        super.onCreate(savedInstanceState);
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> webReady = true, 4000);
        if (bridge == null) { webReady = true; return; }
        bridge.addWebViewListener(new com.getcapacitor.WebViewListener() {
            @Override
            public void onPageLoaded(android.webkit.WebView webView) {
                webView.postVisualStateCallback(1, new android.webkit.WebView.VisualStateCallback() {
                    @Override
                    public void onComplete(long requestId) { webReady = true; }
                });
            }
        });
    }
}""", ma)
    main_activity.write_text(ma, encoding="utf-8")

# Launch splash: Capacitor's launch theme extends Theme.SplashScreen but nothing installed it, so the system
# showed a bare black window for about a second before the web loading screen. Now the book (mobile/icons,
# scripts/make_android_icons.py) sits on the loading screen's background colour (light or dark, following the
# system), MainActivity keeps it until the WebView has painted and then fades it out, and the window behind
# the WebView uses the same colour, so there is no black frame in between.
SPLASH_BG = {"values": "#FFEEF1F7", "values-night": "#FF06080D"}
for folder, bg in SPLASH_BG.items():
    (RES / folder).mkdir(parents=True, exist_ok=True)
    (RES / folder / "splash_colors.xml").write_text(
        f'<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="estudiapp_splash_bg">{bg}</color>\n</resources>\n',
        encoding="utf-8")
for folder, look in (("drawable-xxxhdpi", "light"), ("drawable-night-xxxhdpi", "dark")):
    (RES / folder).mkdir(parents=True, exist_ok=True)
    (RES / folder / "splash_book.png").write_bytes((HERE / "icons" / f"splash_book_{look}.png").read_bytes())
styles = RES / "values" / "styles.xml"
st = styles.read_text(encoding="utf-8")
launch = re.compile(r'<style name="AppTheme\.NoActionBarLaunch"[^>]*>.*?</style>', re.S)
if not launch.search(st):
    sys.exit("patch_android: AppTheme.NoActionBarLaunch not found in styles.xml")
st = launch.sub(lambda _: """<style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="windowSplashScreenBackground">@color/estudiapp_splash_bg</item>
        <item name="windowSplashScreenAnimatedIcon">@drawable/splash_book</item>
        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>
    </style>""", st)
nab = re.compile(r'(<style name="AppTheme\.NoActionBar"[^>]*>)(.*?)(</style>)', re.S)
if not nab.search(st):
    sys.exit("patch_android: AppTheme.NoActionBar not found in styles.xml")
if "windowBackground" not in nab.search(st).group(2):
    st = nab.sub(lambda mm: mm.group(1) + mm.group(2).rstrip() + '\n        <item name="android:windowBackground">@color/estudiapp_splash_bg</item>\n    ' + mm.group(3), st)
styles.write_text(st, encoding="utf-8")

(RES / "drawable").mkdir(parents=True, exist_ok=True)
(RES / "drawable" / "ic_stat_estudiapp.xml").write_text("""<?xml version="1.0" encoding="utf-8"?>
<!-- open book: notification icon (white silhouette, Android tints it) -->
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="24dp" android:height="24dp"
    android:viewportWidth="24" android:viewportHeight="24">
  <path android:fillColor="#FFFFFFFF"
      android:pathData="M12,6.2C10.2,4.8 7.6,4 5,4 3.9,4 2.9,4.1 2,4.4L2,19.1C2.9,18.8 3.9,18.7 5,18.7 7.6,18.7 10.2,19.5 12,20.9 13.8,19.5 16.4,18.7 19,18.7 20.1,18.7 21.1,18.8 22,19.1L22,4.4C21.1,4.1 20.1,4 19,4 16.4,4 13.8,4.8 12,6.2ZM11,18.2C9.3,17.3 7.2,16.8 5,16.8L4,16.8 4,6.1C4.3,6 4.7,6 5,6 7.2,6 9.3,6.6 11,7.8ZM20,16.8L19,16.8C16.8,16.8 14.7,17.3 13,18.2L13,7.8C14.7,6.6 16.8,6 19,6 19.3,6 19.7,6 20,6.1Z" />
</vector>
""", encoding="utf-8")

# Firebase Cloud Messaging (push): config file + default small icon / channel for notifications
gs = HERE / "google-services.json"
if gs.exists():
    (APP / "google-services.json").write_bytes(gs.read_bytes())
    m = manifest.read_text(encoding="utf-8")
    fcm = ('\n        <meta-data android:name="com.google.firebase.messaging.default_notification_icon" android:resource="@drawable/ic_stat_estudiapp" />'
           '\n        <meta-data android:name="com.google.firebase.messaging.default_notification_channel_id" android:value="avisos" />'
           '\n        <meta-data android:name="com.google.firebase.messaging.default_notification_color" android:resource="@color/fcm_accent" />\n')
    if "default_notification_icon" not in m:
        if "</application>" not in m:
            sys.exit("patch_android: </application> not found in AndroidManifest.xml")
        m = m.replace("</application>", fcm + "    </application>", 1)
        manifest.write_text(m, encoding="utf-8")
    (RES / "values" / "fcm_colors.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="fcm_accent">#FF9F0A</color>\n</resources>\n', encoding="utf-8")

gradle = APP / "build.gradle"
g = gradle.read_text(encoding="utf-8")
# R8 on the release build (APK and Play bundle): shrinks, optimises and obfuscates the Java/Kotlin code. Play Console
# warns when obfuscation is under 25% (it was 1%). The bundle carries the mapping file, so Play's crash reports still
# show readable stack traces. Resources are left alone (no shrinkResources): plugins look some up by name.
release_min = re.compile(r"(release\s*\{\s*)minifyEnabled false(\s*)proguardFiles getDefaultProguardFile\('proguard-android\.txt'\)")
if "minifyEnabled true" not in g:
    if not release_min.search(g):
        sys.exit("patch_android: release minifyEnabled/proguardFiles not found in app/build.gradle")
    g = release_min.sub(lambda mm: mm.group(1) + "minifyEnabled true" + mm.group(2)
                        + "proguardFiles getDefaultProguardFile('proguard-android-optimize.txt')", g, 1)
    gradle.write_text(g, encoding="utf-8")
rules = APP / "proguard-rules.pro"
r = rules.read_text(encoding="utf-8") if rules.exists() else ""
if "estudiapp keep rules" not in r:
    rules.write_text(r.rstrip() + "\n\n" + PROGUARD_RULES, encoding="utf-8")
if "ANDROID_KEYSTORE_PATH" not in g:
    g += """
// release signing (keystore from repository secrets, see docs/ANDROID.md)
if (System.getenv("ANDROID_KEYSTORE_PATH")) {
    android {
        signingConfigs {
            release {
                storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS")
                keyPassword System.getenv("ANDROID_KEY_PASSWORD") ?: System.getenv("ANDROID_KEYSTORE_PASSWORD")
            }
        }
        buildTypes { release { signingConfig signingConfigs.release } }
    }
}
"""
    gradle.write_text(g, encoding="utf-8")
print("patch_android: R8 (minify + obfuscation), edge-to-edge, shortcuts, estudiapp:// links, notification icon, launcher icon choice, launch splash, release signing hook" + (", Firebase push" if gs.exists() else ""))
