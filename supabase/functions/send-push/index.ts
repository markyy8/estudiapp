import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResp(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToDer(pem: string): ArrayBuffer {
  const cleaned = pem
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN [A-Z ]+-----/g, "")
    .replace(/-----END [A-Z ]+-----/g, "")
    .replace(/\s+/g, "");
  const bin = atob(cleaned);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

async function getFcmAccessToken(clientEmail: string, privateKeyPem: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const signingInput = `${header}.${claim}`;

  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToDer(privateKeyPem),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(signingInput));
  const assertion = `${signingInput}.${base64UrlEncode(new Uint8Array(sig))}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!res.ok) {
    throw new Error(`Google OAuth token failed (${res.status}): ${await res.text()}`);
  }
  const data = await res.json();
  if (!data.access_token) throw new Error("Missing access_token from Google OAuth");
  return data.access_token as string;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return jsonResp({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization") || "";
  const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!jwt) return jsonResp({ error: "Unauthorized" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !serviceKey) return jsonResp({ error: "Server misconfigured" }, 500);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
  if (userErr || !userData?.user) return jsonResp({ error: "Unauthorized" }, 401);

  const role = userData.user.app_metadata?.role;
  if (role !== "owner") return jsonResp({ error: "Forbidden: owner role required" }, 403);

  const payload = await req.json().catch(() => null);
  const title = String(payload?.title || "").trim().slice(0, 120);
  const body = String(payload?.body || "").trim().slice(0, 500);
  const route = String(payload?.route || "").trim().slice(0, 64);

  if (!title || !body) {
    return jsonResp({ error: "title and body are required" }, 400);
  }

  const projectId = (Deno.env.get("FCM_PROJECT_ID") || "").trim();
  const clientEmail = (Deno.env.get("FCM_CLIENT_EMAIL") || "").trim();
  const privateKey = (Deno.env.get("FCM_PRIVATE_KEY") || "").trim();

  if (!projectId || !clientEmail || !privateKey) {
    return jsonResp(
      { error: "FCM secrets not configured (FCM_PROJECT_ID, FCM_CLIENT_EMAIL, FCM_PRIVATE_KEY)" },
      503,
    );
  }

  const { data: rows, error: tokErr } = await admin
    .from("push_tokens")
    .select("id, token, platform")
    .in("platform", ["android", "ios"]);

  if (tokErr) return jsonResp({ error: tokErr.message }, 500);
  if (!rows || rows.length === 0) {
    return jsonResp({ ok: true, total: 0, sent: 0, failed: 0, pruned: 0 });
  }

  let accessToken: string;
  try {
    accessToken = await getFcmAccessToken(clientEmail, privateKey);
  } catch (err) {
    console.error("FCM auth error:", err);
    return jsonResp({ error: "Failed to authenticate with Firebase" }, 502);
  }

  const fcmEndpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`;
  let sent = 0;
  let failed = 0;
  const staleIds: string[] = [];

  for (const row of rows) {
    const message: Record<string, unknown> = {
      token: row.token,
      notification: { title, body },
      android: { priority: "high", notification: { channel_id: "default" } },
    };
    if (route) message.data = { route };

    try {
      const res = await fetch(fcmEndpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ message }),
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
        sent++;
      } else {
        failed++;
        const errText = await res.text().catch(() => "");
        if (errText.includes("UNREGISTERED") || errText.includes("INVALID_ARGUMENT")) {
          staleIds.push(row.id);
        }
      }
    } catch (_) {
      failed++;
    }
  }

  if (staleIds.length > 0) {
    await admin.from("push_tokens").delete().in("id", staleIds);
  }

  await admin.from("push_broadcasts").insert({
    sent_by: userData.user.id,
    title,
    body,
    route: route || null,
    sent_count: sent,
    failed_count: failed,
    pruned_count: staleIds.length,
  });

  return jsonResp({
    ok: true,
    total: rows.length,
    sent,
    failed,
    pruned: staleIds.length,
  });
});
