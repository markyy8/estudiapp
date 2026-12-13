// CORS de las funciones de Estudiapp.
// Secreto opcional ALLOWED_ORIGINS: orígenes permitidos separados por comas, por ejemplo
//   https://estudiapp.dev,https://localhost,http://tauri.localhost,tauri://localhost
// (web, app de Android con Capacitor, app de Windows y de macOS con Tauri). Sin el secreto, o con "*", se acepta
// cualquier origen, para que una copia propia funcione sin configurar nada.
// Una petición de navegador desde otro origen recibe 403. Las peticiones sin cabecera Origin (curl, servidores)
// pasan: CORS solo frena a los navegadores, y lo que de verdad protege es el token de sesión que piden las funciones.
const BASE: Record<string, string> = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Expose-Headers": "X-Ai-Left",
};

const allowed = () =>
  (Deno.env.get("ALLOWED_ORIGINS") || "").split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);

export function corsFor(req: Request): { ok: boolean; headers: Record<string, string> } {
  const list = allowed();
  if (!list.length || list.includes("*")) return { ok: true, headers: { ...BASE, "Access-Control-Allow-Origin": "*" } };
  const origin = (req.headers.get("Origin") || "").replace(/\/+$/, "");
  const ok = !origin || list.includes(origin);
  return { ok, headers: { ...BASE, "Access-Control-Allow-Origin": ok && origin ? origin : list[0], Vary: "Origin" } };
}
