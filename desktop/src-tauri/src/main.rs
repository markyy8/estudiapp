// Estudiapp para escritorio: una ventana con la app web (dist/web) dentro. Ver docs/DESKTOP.md.
// Sin consola extra en Windows al abrir la app.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::Mutex;
use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, Emitter, Manager, RunEvent, Runtime, Url, Webview};
use tauri_plugin_updater::{Update, UpdaterExt};
use tauri_plugin_window_state::{AppHandleExt, StateFlags};

/// Actualización ya descargada y verificada (firma) que espera a instalarse.
#[derive(Default)]
struct Pending(Mutex<Option<(Update, Vec<u8>)>>);

/// Al abrir la app: mira si hay versión nueva y la descarga en segundo plano.
/// Cuando está lista avisa a la ventana ("update-ready"); se instala al pulsar "Reiniciar"
/// o, si no, al cerrar la app (sin volver a abrirla).
async fn check_for_update(app: AppHandle) {
    let updater = match app.updater_builder().restart_after_install(false).build() {
        Ok(u) => u,
        Err(_) => return,
    };
    let Ok(Some(update)) = updater.check().await else { return };
    let version = update.version.clone();
    let Ok(bytes) = update.download(|_, _| {}, || {}).await else { return };
    *app.state::<Pending>().0.lock().unwrap() = Some((update, bytes));
    let _ = app.emit("update-ready", version);
}

/// Dirección de la app dentro de la ventana (los archivos de desktop/www, servidos por Tauri).
#[cfg(windows)]
const LOCAL_APP: &str = "http://tauri.localhost/";
#[cfg(not(windows))]
const LOCAL_APP: &str = "tauri://localhost/";

/// La ventana solo debe mostrar la app empaquetada. Al entrar con Google, Supabase devuelve la
/// sesión a la web (https://estudiapp.dev/#access_token=…) si no reconoce la dirección local, y la
/// ventana se quedaba en la web: sin desktop.js, sin barra de título ni botones de ventana.
/// Se devuelve la ventana a la app local con el mismo fragmento (#access_token=…), que supabase.js
/// ya sabe leer, así la sesión entra en la app de escritorio.
fn back_to_local_app(url: &Url) -> Option<Url> {
    let host = url.host_str()?;
    if !matches!(url.scheme(), "http" | "https") || !(host == "estudiapp.dev" || host.ends_with(".estudiapp.dev")) {
        return None;
    }
    let mut local = Url::parse(LOCAL_APP).ok()?;
    local.set_fragment(url.fragment());
    Some(local)
}

fn keep_local<R: Runtime>(webview: &Webview<R>, url: &Url) -> bool {
    let Some(local) = back_to_local_app(url) else { return true };
    let w = webview.clone();
    // fuera del aviso de navegación: WebView2 no admite navegar desde dentro de él
    tauri::async_runtime::spawn(async move {
        let _ = w.navigate(local);
    });
    false
}

fn window_flags() -> StateFlags {
    StateFlags::all() - StateFlags::DECORATIONS
}

fn save_window(app: &AppHandle) {
    let _ = app.save_window_state(window_flags());
}

/// Versión ya descargada, por si la ventana se cargó después del aviso "update-ready".
#[tauri::command]
fn pending_update(app: AppHandle) -> Option<String> {
    app.state::<Pending>().0.lock().unwrap().as_ref().map(|(u, _)| u.version.clone())
}

/// "Reiniciar ahora": instala la versión descargada y vuelve a abrir la app.
#[tauri::command]
async fn install_update(app: AppHandle) -> Result<(), String> {
    let Some((pending, bytes)) = app.state::<Pending>().0.lock().unwrap().take() else {
        return Err("no hay ninguna actualización descargada".into());
    };
    save_window(&app);
    // misma versión, pero esta vez el instalador vuelve a abrir la app al terminar
    let Ok(restart) = app.updater_builder().restart_after_install(true).build() else {
        *app.state::<Pending>().0.lock().unwrap() = Some((pending, bytes));
        return Err("no se pudo preparar el instalador".into());
    };
    let result = match restart.check().await {
        Ok(Some(u)) if u.version == pending.version => u.install(&bytes),
        _ => pending.install(&bytes),
    };
    // en Windows install() cierra la app; si falló, se queda pendiente para instalarse al cerrar
    if let Err(e) = result {
        *app.state::<Pending>().0.lock().unwrap() = Some((pending, bytes));
        return Err(e.to_string());
    }
    app.restart();
}

fn main() {
    let app = tauri::Builder::default()
        // abrir la app otra vez enfoca la ventana que ya está abierta (no hay dos copias guardando a la vez)
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        // recuerda el tamaño y la posición de la ventana (sin sobreescribir decorations: false)
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(window_flags())
                .build(),
        )
        // la ventana no se queda nunca en la web (estudiapp.dev): vuelve a la app local
        .plugin(
            tauri::plugin::Builder::<_, ()>::new("keep-local")
                .on_navigation(keep_local)
                .on_page_load(|webview, payload| {
                    // por si la web llega por una redirección que no pasa por on_navigation
                    if payload.event() == PageLoadEvent::Started {
                        keep_local(webview, payload.url());
                    }
                })
                .build(),
        )
        // enlaces externos en el navegador del sistema
        .plugin(tauri_plugin_opener::init())
        // actualizaciones automáticas (ver docs/UPDATES.md)
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(Pending::default())
        .invoke_handler(tauri::generate_handler![install_update, pending_update])
        .setup(|app| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.set_decorations(false);
            }
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(check_for_update(handle));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error al iniciar Estudiapp");

    app.run(|app, event| {
        // al cerrar con una actualización descargada: se instala sin volver a abrir la app
        if let RunEvent::Exit = event {
            let pending = app.state::<Pending>().0.lock().unwrap().take();
            if let Some((update, bytes)) = pending {
                save_window(app);
                let _ = update.install(&bytes);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn web_login_return_goes_back_to_the_local_app() {
        let u = Url::parse("https://estudiapp.dev/#access_token=abc&refresh_token=def").unwrap();
        let local = back_to_local_app(&u).unwrap();
        assert_eq!(local.as_str(), format!("{LOCAL_APP}#access_token=abc&refresh_token=def"));
        assert!(back_to_local_app(&Url::parse("https://www.estudiapp.dev/x").unwrap()).is_some());
    }

    #[test]
    fn other_pages_are_left_alone() {
        for u in ["http://tauri.localhost/#home", "tauri://localhost/", "https://accounts.google.com/o/oauth2/v2/auth",
                  "https://mklpuylhzbnfzervpnej.supabase.co/auth/v1/callback", "https://notestudiapp.dev/"] {
            assert!(back_to_local_app(&Url::parse(u).unwrap()).is_none(), "{u}");
        }
    }
}
