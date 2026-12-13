package APP_ID;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.Context;
import android.net.Uri;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

/**
 * Reads the clipboard for "Pegar" in the notebook's page menu (app/notes.js, via platform/native.js as
 * window.__HUB_CLIP_READ__). Android's WebView refuses navigator.clipboard.read(), so this does it natively:
 * an image (content:// URI with an image/* type) comes back as { image: base64, mime }, anything else as { text }.
 * Android only lets the app read the clipboard while it is in the foreground, which is always the case here.
 */
@CapacitorPlugin(name = "NbClipboard")
public class ClipboardReadPlugin extends Plugin {
    private static final int MAX_BYTES = 20 * 1024 * 1024;

    @PluginMethod
    public void read(PluginCall call) {
        JSObject r = new JSObject();
        ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
        ClipData clip = cm != null ? cm.getPrimaryClip() : null;
        if (clip == null || clip.getItemCount() == 0) { call.resolve(r); return; }
        ClipData.Item item = clip.getItemAt(0);
        Uri uri = item.getUri();
        ContentResolver cr = getContext().getContentResolver();
        String mime = uri != null ? cr.getType(uri) : null;
        if (uri != null && mime != null && mime.startsWith("image/")) {
            try (InputStream in = cr.openInputStream(uri)) {
                if (in == null) throw new Exception("no stream");
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[16384];
                int n, total = 0;
                while ((n = in.read(buf)) > 0) {
                    total += n;
                    if (total > MAX_BYTES) { call.reject("image too large"); return; }
                    out.write(buf, 0, n);
                }
                r.put("image", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
                r.put("mime", mime);
                call.resolve(r);
            } catch (Exception e) {
                call.reject("clipboard image: " + e.getMessage());
            }
            return;
        }
        CharSequence text = item.coerceToText(getContext());
        if (text != null && text.length() > 0) r.put("text", text.toString());
        call.resolve(r);
    }
}
