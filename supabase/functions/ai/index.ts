// Estudiapp · IA del servidor con Gemini.
// La clave de Gemini vive solo aquí (secreto GEMINI_API_KEY); el navegador nunca la ve.
// Solo atiende a personas con sesión de Supabase en la app, con un cupo diario por persona y un tope global.
//
// POST /functions/v1/ai   (Authorization: Bearer <token de sesión>)
//   { ping: true }                                   → { ok, model, left: { create, assist }, age: "ok"|"unknown"|"minor" }
//   { kind: "create"|"assist", messages, json?, stream?, media?: "medium" }
//      messages: [{ role: "user"|"assistant", content: string | bloques }]
//      bloques: { type: "text", text } | { type: "image", source: { type: "base64", media_type, data } }
//   stream=true  → text/plain con el texto según llega
//   stream=false → { text }
// Errores: { error: "quota", scope: "user"|"global" } (429), "unauthorized" (401), "not_configured" (503), "upstream" (502),
//          "account_required" (403: sesión sin cuenta), "email_unconfirmed" (403: cuenta sin correo confirmado),
//          "origin" (403: web no permitida en ALLOWED_ORIGINS, ver _shared/cors.ts),
//          "busy" (429: demasiadas llamadas en un minuto, o Google ocupado),
//          "age_required" (403: la cuenta no ha dicho su fecha de nacimiento), "age_restricted" (403: menor de 18).
// Edad: la IA de Estudiapp es solo para mayores de 18 (condiciones de la API de Gemini). La fecha de nacimiento la
// declara la persona y vive en auth.users.raw_user_meta_data.birth_date ("AAAA-MM-DD"); se lee aquí con getUser.
//
// Secretos opcionales: GEMINI_MODEL (por defecto gemini-3.5-flash-lite), AI_DAILY_CREATE (40), AI_DAILY_ASSIST (10),
// AI_DAILY_GLOBAL (300), AI_ALLOW_ANON ("0": solo cuentas; "1": también sesiones sin cuenta, que cualquiera puede crear
// sin límite), AI_DAILY_CREATE_ANON (20) y AI_DAILY_ASSIST_ANON (5) para sesiones sin cuenta,
// AI_REQUIRE_CONFIRMED ("1": la cuenta tiene que haber confirmado su correo), AI_PER_MINUTE (20 llamadas por persona y minuto),
// AI_DAILY_BUDGET_USD (5) y AI_MONTHLY_BUDGET_USD (50): tope de gasto estimado para todo el mundo,
// AI_PRICE_IN (0.30) y AI_PRICE_OUT (2.50): precio en USD por millón de tokens del modelo, para estimar el gasto,
// AI_MAX_OUTPUT (32000): tokens de salida como mucho por llamada.
// El gasto y el límite por minuto necesitan supabase/migrations/20261130000010_ai_budget_and_error_reports.sql;
// sin ese SQL la función sigue funcionando solo con los cupos diarios.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsFor } from "../_shared/cors.ts";

const env = (k: string, d = "") => (Deno.env.get(k) || d).trim();
const num = (k: string, d: number) => {
  const v = env(k), n = Number(v);
  return v !== "" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : d;
};
const money = (k: string, d: number) => {
  const v = env(k), n = Number(v);
  return v !== "" && Number.isFinite(n) && n >= 0 ? n : d;
};
const MAX_BODY = 6_000_000; // ~6 MB: apuntes largos + alguna foto de apuntes a mano
const MAX_MSGS = 40;

type Block = { type: string; text?: string; source?: { type?: string; media_type?: string; data?: string } };
type Msg = { role: string; content: string | Block[] };

// "ok" (18 o más), "minor" o "unknown" según la fecha de nacimiento declarada (hora de Madrid)
function ageOf(user: any): "ok" | "minor" | "unknown" {
  const b = String((user && user.user_metadata && user.user_metadata.birth_date) || "");
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(b);
  if (!m) return "unknown";
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" }); // AAAA-MM-DD
  const [ty, tm, td] = today.split("-").map(Number);
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const years = ty - y - ((tm < mo || (tm === mo && td < d)) ? 1 : 0);
  return years >= 18 ? "ok" : "minor";
}

function toGemini(messages: Msg[]) {
  const contents = [];
  for (const m of messages.slice(-MAX_MSGS)) {
    const role = m.role === "assistant" ? "model" : "user";
    const parts: Record<string, unknown>[] = [];
    if (typeof m.content === "string") parts.push({ text: m.content });
    else if (Array.isArray(m.content)) {
      for (const b of m.content) {
        if (b && b.type === "text" && typeof b.text === "string") parts.push({ text: b.text });
        else if (b && b.type === "image" && b.source && b.source.type === "base64" && /^image\/(png|jpeg|webp|gif)$/.test(b.source.media_type || "") && typeof b.source.data === "string") {
          parts.push({ inlineData: { mimeType: b.source.media_type, data: b.source.data } });
        }
      }
    }
    if (parts.length) contents.push({ role, parts });
  }
  return contents;
}

// texto de una respuesta (o de un trozo del streaming) de Gemini
const textOf = (r: any) =>
  ((r && r.candidates && r.candidates[0] && r.candidates[0].content && r.candidates[0].content.parts) || [])
    .filter((p: any) => typeof p.text === "string" && !p.thought).map((p: any) => p.text).join("");

// tokens facturados de una respuesta (en streaming, el último trozo trae el total). Los de "pensar" se cobran como salida.
type Usage = { tin: number; tout: number };
const usageOf = (r: any): Usage | null => {
  const u = r && r.usageMetadata;
  if (!u) return null;
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);
  return { tin: n(u.promptTokenCount), tout: n(u.candidatesTokenCount) + n(u.thoughtsTokenCount) };
};
// lo que falta de la función o la tabla nueva: se sigue sin tope de gasto en vez de dejar de funcionar
const missing = (e: any) => !!e && /PGRST202|42883|42P01|does not exist|Could not find the function/i.test(String(e.code || "") + " " + String(e.message || ""));

Deno.serve(async (req) => {
  const { ok: originOk, headers: CORS } = corsFor(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
  if (!originOk) return json({ error: "origin" }, 403);
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!jwt) return json({ error: "unauthorized" }, 401);
  const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: u, error: uErr } = await admin.auth.getUser(jwt);
  const user = u && u.user;
  if (uErr || !user) return json({ error: "unauthorized" }, 401);
  // Sesiones sin cuenta: cualquiera puede crear miles con la clave pública, así que por defecto no usan la IA del
  // servidor. Cuentas: con el correo confirmado (las de Google ya lo están), para que no salgan gratis a puñados.
  const anon = !!user.is_anonymous;
  const blocked = anon
    ? (env("AI_ALLOW_ANON", "0") === "1" ? "" : "account_required")
    : (env("AI_REQUIRE_CONFIRMED", "1") === "1" && !user.email_confirmed_at && !user.phone_confirmed_at ? "email_unconfirmed" : "");

  const key = env("GEMINI_API_KEY");
  const model = env("GEMINI_MODEL", "gemini-3.5-flash-lite");
  if (!key) return json({ error: "not_configured" }, 503);
  const LIMIT = anon
    ? { create: num("AI_DAILY_CREATE_ANON", 20), assist: num("AI_DAILY_ASSIST_ANON", 5) }
    : { create: num("AI_DAILY_CREATE", 40), assist: num("AI_DAILY_ASSIST", 10) };
  const GLOBAL = num("AI_DAILY_GLOBAL", 300);
  const PER_MIN = num("AI_PER_MINUTE", 20);
  const BUDGET = { day: money("AI_DAILY_BUDGET_USD", 5), month: money("AI_MONTHLY_BUDGET_USD", 50) };
  const PRICE = { tin: money("AI_PRICE_IN", 0.30), tout: money("AI_PRICE_OUT", 2.50) }; // USD por millón de tokens

  if (Number(req.headers.get("content-length") || 0) > MAX_BODY) return json({ error: "too_large" }, 413);
  const raw = await req.text();
  if (raw.length > MAX_BODY) return json({ error: "too_large" }, 413);
  let body: any;
  try { body = JSON.parse(raw); } catch (_) { return json({ error: "bad_request" }, 400); }

  const left = async (kind: "create" | "assist", take: boolean) => {
    const { data, error } = await admin.rpc("ai_take", { p_user: user.id, p_kind: kind, p_limit: LIMIT[kind], p_global: GLOBAL, p_take: take });
    if (error) throw error;
    return data as number;
  };

  // tope de gasto de todo el proyecto (hoy y este mes), con los tokens que Gemini ha dicho que cobra
  const overBudget = async () => {
    const { data, error } = await admin.rpc("ai_spend_now");
    if (error) { if (!missing(error)) console.error("ai_spend_now", error); return false; }
    const d = (data || {}) as { day?: number; month?: number };
    return Number(d.day || 0) >= BUDGET.day * 1e6 || Number(d.month || 0) >= BUDGET.month * 1e6;
  };
  // si Gemini no dice los tokens (respuesta cortada), se estiman por lo alto con el texto: ~4 caracteres por token
  const record = async (u: Usage | null, inChars: number, outChars: number) => {
    if (!u) u = { tin: Math.ceil(inChars / 3), tout: Math.ceil(outChars / 3) };
    const micro = Math.ceil(u.tin * PRICE.tin + u.tout * PRICE.tout); // (tokens / 1e6) * USD * 1e6
    const { error } = await admin.rpc("ai_spend_add", { p_in: u.tin, p_out: u.tout, p_micro_usd: micro });
    if (error && !missing(error)) console.error("ai_spend_add", error);
  };

  const age = ageOf(user);
  if (body && body.ping) {
    if (blocked) return json({ ok: true, model, age, blocked, left: { create: 0, assist: 0 } });
    try {
      return json({ ok: true, model, age, left: { create: Math.max(0, await left("create", false)), assist: Math.max(0, await left("assist", false)) } });
    } catch (e) { console.error(e); return json({ error: "db" }, 500); }
  }

  if (blocked) return json({ error: blocked }, 403);
  if (age === "unknown") return json({ error: "age_required" }, 403);
  if (age === "minor") return json({ error: "age_restricted" }, 403);

  const kind: "create" | "assist" = body && body.kind === "create" ? "create" : "assist";
  const contents = toGemini(Array.isArray(body && body.messages) ? body.messages : []);
  if (!contents.length) return json({ error: "bad_request" }, 400);
  // caracteres de texto que se envían (una imagen cuenta como ~1000), para estimar el gasto si Gemini no da los tokens
  const inChars = contents.reduce((n, c) => n + c.parts.reduce((m: number, p: any) => m + (typeof p.text === "string" ? p.text.length : 1000), 0), 0);

  if (PER_MIN > 0) {
    const { data: okMin, error } = await admin.rpc("ai_burst_take", { p_user: user.id, p_max: PER_MIN });
    if (error) { if (!missing(error)) console.error("ai_burst_take", error); }
    else if (okMin === false) return json({ error: "busy", scope: "minute" }, 429);
  }
  if (await overBudget()) return json({ error: "quota", scope: "global", kind }, 429);

  let rest: number;
  try { rest = await left(kind, true); } catch (e) { console.error(e); return json({ error: "db" }, 500); }
  if (rest === -1) return json({ error: "quota", scope: "user", kind }, 429);
  if (rest === -2) return json({ error: "quota", scope: "global", kind }, 429);
  const refund = () => admin.rpc("ai_refund", { p_user: user.id, p_kind: kind }).then(() => {}, () => {});

  const gen: Record<string, unknown> = { maxOutputTokens: Math.max(256, num("AI_MAX_OUTPUT", 32000)), temperature: 0.4 };
  if (body.json) gen.responseMimeType = "application/json";
  // media: "medium" → menos detalle por imagen (560 tokens en Gemini 3 en vez de 1120): la app lo pide para la hoja
  // escrita a mano, que es tinta negra sobre blanco; las fotos del cuaderno van con el valor por defecto
  if (body.media === "medium") gen.mediaResolution = "MEDIA_RESOLUTION_MEDIUM";
  const payload = JSON.stringify({ contents, generationConfig: gen });
  const stream = !!body.stream;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:` +
    (stream ? "streamGenerateContent?alt=sse" : "generateContent");
  const up = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: payload,
  }).catch(() => null);

  if (!up || !up.ok) {
    await refund();
    const status = up ? up.status : 0;
    if (up) console.error("gemini", status, (await up.text()).slice(0, 500));
    // 429 de Google: se acabó la cuota del proyecto (capa gratuita) o demasiadas a la vez
    return json({ error: status === 429 ? "busy" : "upstream", status }, status === 429 ? 429 : 502);
  }
  const headers = { ...CORS, "X-Ai-Left": String(rest) };

  if (!stream) {
    const r = await up.json().catch(() => null);
    await record(usageOf(r), inChars, 0);
    const text = textOf(r);
    if (!text) { await refund(); return json({ error: "empty" }, 502); }
    return new Response(JSON.stringify({ text }), { headers: { ...headers, "Content-Type": "application/json" } });
  }

  // streaming: SSE de Gemini → texto plano, trozo a trozo
  const enc = new TextEncoder(), dec = new TextDecoder();
  const reader = up.body!.getReader();
  let buf = "", sent = 0, usage: Usage | null = null;
  const out = new ReadableStream({
    async pull(ctrl) {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) {
          await record(usage, inChars, sent);
          if (!sent) await refund();
          ctrl.close();
          return;
        }
        buf += dec.decode(value, { stream: true });
        let i, piece = "";
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line.startsWith("data:")) continue;
          try {
            const r = JSON.parse(line.slice(5));
            usage = usageOf(r) || usage;
            piece += textOf(r);
          } catch (_) { /* línea incompleta o ajena */ }
        }
        if (piece) { sent += piece.length; ctrl.enqueue(enc.encode(piece)); return; }
      }
    },
    // si la app corta la respuesta, Gemini la cobra igual hasta donde llegó: se apunta lo último que se supo
    cancel() { record(usage, inChars, sent).catch(() => {}); reader.cancel().catch(() => {}); },
  });
  return new Response(out, { headers: { ...headers, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
});
