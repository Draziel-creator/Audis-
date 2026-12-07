/**
 * AUDIS Cloudflare Worker — FCM HTTP v1 Push Notification Relay (FREE tier compatible)
 * Recommended Worker URL: https://audis-push.jokajoko141.workers.dev
 *
 * Keeps Firebase on the free Spark plan while delivering real background FCM push
 * notifications (messages & incoming calls) even when the Android app is completely closed.
 *
 * Required Cloudflare Worker Secret (set via `wrangler secret put` or Cloudflare Dashboard):
 * - FIREBASE_SERVICE_ACCOUNT_JSON : BASE64-encoded JSON content of a Firebase service account
 *   for project `audis-cd` (Firebase Console > Paramètres > Comptes de service > Générer une nouvelle clé privée)
 *
 * Security:
 * - Verifies caller's Firebase Auth ID token (RS256 signature via Google JWKS + exp + aud + iss)
 * - Limits tokens per request to 50 and strictly sanitizes payload fields
 */

const PROJECT_ID = "audis-cd";
const FIREBASE_ISSUER = `https://securetoken.google.com/${PROJECT_ID}`;
const GOOGLE_CERTS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const FCM_ENDPOINT = `https://fcm.googleapis.com/v1/projects/${PROJECT_ID}/messages:send`;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

let cachedAccessToken = "";
let cachedAccessTokenExpiresAt = 0;
let cachedJwks = null;
let cachedJwksFetchedAt = 0;

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function base64UrlEncode(input) {
  const bytes =
    typeof input === "string"
      ? new TextEncoder().encode(input)
      : input instanceof Uint8Array
      ? input
      : new Uint8Array(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecodeToBytes(str) {
  const cleaned = String(str || "")
    .replace(/^data:[^;]+;base64,/i, "")
    .replace(/\s+/g, "")
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const padded = cleaned + "=".repeat((4 - (cleaned.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function parseServiceAccountFromBase64(secretBase64) {
  const bytes = base64UrlDecodeToBytes(secretBase64);
  const decodedJson = new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "").trim();
  const parsed = JSON.parse(decodedJson);
  if (!parsed || typeof parsed.client_email !== "string" || typeof parsed.private_key !== "string") {
    throw new Error("Champs client_email ou private_key manquants");
  }
  return {
    ...parsed,
    private_key: parsed.private_key.replace(/\\n/g, "\n"),
  };
}

function pemToArrayBuffer(pem) {
  const cleaned = pem
    .replace(/-----BEGIN [A-Z ]+-----/g, "")
    .replace(/-----END [A-Z ]+-----/g, "")
    .replace(/\s+/g, "");
  const bin = atob(cleaned);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

async function getGooglePublicJwks() {
  const now = Date.now();
  if (cachedJwks && now - cachedJwksFetchedAt < 60 * 60 * 1000) {
    return cachedJwks;
  }
  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) throw new Error("Unable to fetch Firebase JWKS");
  const json = await res.json();
  cachedJwks = Array.isArray(json?.keys) ? json.keys : [];
  cachedJwksFetchedAt = now;
  return cachedJwks;
}

async function verifyFirebaseIdToken(idToken) {
  const parts = String(idToken || "").split(".");
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(new TextDecoder().decode(base64UrlDecodeToBytes(headerB64)));
  const payload = JSON.parse(new TextDecoder().decode(base64UrlDecodeToBytes(payloadB64)));

  const nowSec = Math.floor(Date.now() / 1000);
  if (header.alg !== "RS256" || !header.kid) return null;
  if (payload.aud !== PROJECT_ID || payload.iss !== FIREBASE_ISSUER) return null;
  if (typeof payload.sub !== "string" || !payload.sub) return null;
  if (typeof payload.exp !== "number" || payload.exp <= nowSec) return null;

  const keys = await getGooglePublicJwks();
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) return null;

  const cryptoKey = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const signedData = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signature = base64UrlDecodeToBytes(sigB64);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", cryptoKey, signature, signedData);
  return valid ? payload : null;
}

async function getFcmAccessToken(serviceAccount) {
  const now = Date.now();
  if (cachedAccessToken && now < cachedAccessTokenExpiresAt - 60_000) {
    return cachedAccessToken;
  }

  const iat = Math.floor(now / 1000);
  const exp = iat + 3600;
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claimB64 = base64UrlEncode(
    JSON.stringify({
      iss: serviceAccount.client_email,
      sub: serviceAccount.client_email,
      aud: GOOGLE_TOKEN_URL,
      scope: FCM_SCOPE,
      iat,
      exp,
    })
  );
  const unsigned = `${headerB64}.${claimB64}`;

  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(serviceAccount.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsigned)
  );
  const assertion = `${unsigned}.${base64UrlEncode(sig)}`;

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const data = await res.json();
  if (!res.ok || !data?.access_token) {
    throw new Error(data?.error_description || data?.error || `OAuth HTTP ${res.status}`);
  }
  cachedAccessToken = data.access_token;
  cachedAccessTokenExpiresAt = now + Number(data.expires_in || 3600) * 1000;
  return cachedAccessToken;
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    if (url.pathname === "/" || url.pathname === "/health") {
      return jsonResponse({ ok: true, service: "audis-push-worker", projectId: PROJECT_ID });
    }

    if (url.pathname !== "/api/push/send" || request.method !== "POST") {
      return jsonResponse({ error: "Not Found" }, 404);
    }

    const authHeader = request.headers.get("Authorization") || "";
    const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const caller = await verifyFirebaseIdToken(idToken).catch(() => null);
    if (!caller) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      return jsonResponse({ error: "Secret FIREBASE_SERVICE_ACCOUNT_JSON manquant" }, 500);
    }

    let serviceAccount;
    try {
      serviceAccount = parseServiceAccountFromBase64(env.FIREBASE_SERVICE_ACCOUNT_JSON);
    } catch {
      return jsonResponse({ error: "FIREBASE_SERVICE_ACCOUNT_JSON base64 invalide" }, 500);
    }

    let payload;
    try {
      payload = await request.json();
    } catch {
      return jsonResponse({ error: "JSON invalide" }, 400);
    }

    const rawTokens = Array.isArray(payload?.tokens) ? payload.tokens : [];
    const tokens = Array.from(
      new Set(
        rawTokens
          .filter((t) => typeof t === "string" && t.trim().length >= 40 && !t.startsWith("fcm_"))
          .map((t) => t.trim())
      )
    ).slice(0, 50);

    if (tokens.length === 0) {
      return jsonResponse({ ok: true, sent: 0, failed: 0 });
    }

    const title = String(payload?.title || "AUDIS").slice(0, 120);
    const body = String(payload?.body || "Nouvelle notification AUDIS").slice(0, 240);
    const imageUrl =
      typeof payload?.imageUrl === "string" && /^https?:\/\//i.test(payload.imageUrl)
        ? payload.imageUrl.slice(0, 500)
        : undefined;

    const cleanData = {};
    if (payload?.data && typeof payload.data === "object") {
      for (const [k, v] of Object.entries(payload.data)) {
        if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
          cleanData[String(k).slice(0, 40)] = String(v).slice(0, 500);
        }
      }
    }
    cleanData.title = title;
    cleanData.body = body;
    cleanData.senderId = caller.sub;

    try {
      const accessToken = await getFcmAccessToken(serviceAccount);
      let sent = 0;
      let failed = 0;
      const invalidTokens = [];

      await Promise.all(
        tokens.map(async (token) => {
          const fcmBody = {
            message: {
              token,
              notification: {
                title,
                body,
                ...(imageUrl ? { image: imageUrl } : {}),
              },
              data: cleanData,
              android: {
                priority: "HIGH",
                notification: {
                  channel_id: "audis_rich_alerts",
                  icon: "ic_stat_audis",
                  color: "#2563EB",
                  sound: "default",
                  default_vibrate_timings: true,
                  visibility: "PUBLIC",
                  ...(cleanData.chatId ? { tag: `chat_${cleanData.chatId}` } : {}),
                  ...(imageUrl ? { image: imageUrl } : {}),
                },
              },
            },
          };

          const res = await fetch(FCM_ENDPOINT, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(fcmBody),
          });

          if (res.ok) {
            sent += 1;
          } else {
            failed += 1;
            const errText = await res.text().catch(() => "");
            if (errText.includes("UNREGISTERED") || errText.includes("INVALID_ARGUMENT")) {
              invalidTokens.push(token);
            }
          }
        })
      );

      return jsonResponse({ ok: true, sent, failed, invalidTokens });
    } catch (err) {
      return jsonResponse({ error: err?.message || "Erreur FCM" }, 502);
    }
  },
};
