/**
 * AUDIS Cloudflare Worker for Calls / RealtimeKit
 * Worker: https://audiscall.jokajoko141.workers.dev/
 * 
 * Flow:
 * 1. Client calls POST /api/call/token with { channelName, userId }
 * 2. Worker calls RealtimeKit REST API:
 *    - POST https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/realtime/kit/{APP_ID}/meetings
 *    - POST https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/realtime/kit/{APP_ID}/meetings/{meeting_id}/participants
 * 3. Returns { success: true, token: authToken, meetingId } to client
 * 4. Safe parsing: reads res.text() first, never throws "Unexpected token 'I'" on plain-text errors
 */

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export default {
  async fetch(request, env, ctx) {
    // Handle CORS Preflight
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: CORS_HEADERS
      });
    }

    const url = new URL(request.url);

    // Root check
    if (url.pathname === "/" || url.pathname === "") {
      return new Response("Worker Audis OK", {
        headers: { ...CORS_HEADERS, "Content-Type": "text/plain" }
      });
    }

    // Call Token Endpoint
    if (url.pathname === "/api/call/token" && request.method === "POST") {
      try {
        let body = {};
        try {
          body = await request.json();
        } catch {
          return new Response(JSON.stringify({ error: "Corps JSON invalide" }), {
            status: 400,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
          });
        }

        const channelName = body.channelName;
        const userId = body.userId;

        if (!channelName || !userId) {
          return new Response(JSON.stringify({ error: "channelName et userId obligatoires" }), {
            status: 400,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
          });
        }

        // Credentials from Worker Secrets or defaults
        const apiToken = env.CLOUDFLARE_TOKEN_ID || env.CLOUDFLARE_API_TOKEN;
        const accountId = env.CF_ACCOUNT_ID || env.ACCOUNT_ID || "18c1fb9d34a22f88f23bef83b81c845c";
        const appId = env.CLOUDFLARE_AP_ID || env.CLOUDFLARE_APP_ID || "6fbbd0d4-5c21-404d-b45b-959f08372b83";

        if (!apiToken) {
          return new Response(JSON.stringify({
            error: "Secret CLOUDFLARE_TOKEN_ID manquant dans les variables du Worker"
          }), {
            status: 500,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
          });
        }

        const authHeader = `Bearer ${apiToken.trim()}`;

        // Step 1: Reuse existing meetingId if provided, or find/create meeting room in RealtimeKit
        let meetingId = body.meetingId || null;

        // If meetingId not provided, search for existing active meeting with title call_${channelName}
        if (!meetingId) {
          try {
            const listUrl = `https://api.cloudflare.com/client/v4/accounts/${accountId}/realtime/kit/${appId}/meetings`;
            const listRes = await fetch(listUrl, {
              method: "GET",
              headers: {
                "Authorization": authHeader,
                "Content-Type": "application/json"
              }
            });
            if (listRes.ok) {
              const listJson = await listRes.json().catch(() => null);
              const list = Array.isArray(listJson?.data) ? listJson.data : [];
              const targetTitle = `call_${channelName}`;
              const found = list.find((m) => m && m.title === targetTitle);
              if (found && (found.id || found.meeting_id)) {
                meetingId = found.id || found.meeting_id;
              }
            }
          } catch (searchErr) {
            console.warn("Meeting search note:", searchErr);
          }
        }

        // If still no meetingId, create a new meeting room in RealtimeKit
        if (!meetingId) {
          const meetingUrl = `https://api.cloudflare.com/client/v4/accounts/${accountId}/realtime/kit/${appId}/meetings`;
          const createMeetingRes = await fetch(meetingUrl, {
            method: "POST",
            headers: {
              "Authorization": authHeader,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              title: `call_${channelName}`
            })
          });

          const meetingRawText = await createMeetingRes.text().catch(() => "");
          let meetingJson = null;
          try {
            meetingJson = JSON.parse(meetingRawText);
          } catch {}

          if (!createMeetingRes.ok) {
            const detail = meetingJson?.errors?.[0]?.message || meetingJson?.error || meetingRawText;
            return new Response(JSON.stringify({
              error: `Erreur RealtimeKit Create Meeting (HTTP ${createMeetingRes.status}): ${detail}`,
              raw: meetingRawText
            }), {
              status: createMeetingRes.status,
              headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
            });
          }

          meetingId = meetingJson?.data?.id || meetingJson?.id;
        }

        if (!meetingId) {
          return new Response(JSON.stringify({
            error: "Impossible d'obtenir un meetingId pour cet appel"
          }), {
            status: 502,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
          });
        }

        // Step 2: Add Participant to Meeting
        const participantUrl = `https://api.cloudflare.com/client/v4/accounts/${accountId}/realtime/kit/${appId}/meetings/${meetingId}/participants`;
        const addParticipantRes = await fetch(participantUrl, {
          method: "POST",
          headers: {
            "Authorization": authHeader,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            name: String(userId),
            custom_participant_id: String(userId),
            preset_name: "group_call_host"
          })
        });

        const participantRawText = await addParticipantRes.text().catch(() => "");
        let participantJson = null;
        try {
          participantJson = JSON.parse(participantRawText);
        } catch {}

        if (!addParticipantRes.ok) {
          const pDetail = participantJson?.errors?.[0]?.message || participantJson?.error || participantRawText;
          return new Response(JSON.stringify({
            error: `Erreur RealtimeKit Add Participant (HTTP ${addParticipantRes.status}): ${pDetail}`,
            raw: participantRawText
          }), {
            status: addParticipantRes.status,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
          });
        }

        // Extract authToken (returned as data.token or data.auth_token)
        const token = participantJson?.data?.token || 
                      participantJson?.data?.auth_token || 
                      participantJson?.data?.authToken || 
                      participantJson?.token || 
                      participantJson?.authToken;

        if (!token) {
          return new Response(JSON.stringify({
            error: `Jeton participant manquant dans la réponse: ${participantRawText}`
          }), {
            status: 502,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
          });
        }

        // Return participant token to client
        return new Response(JSON.stringify({
          success: true,
          token: token,
          authToken: token,
          meetingId: meetingId,
          channelName: channelName,
          userId: userId
        }), {
          status: 200,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
        });

      } catch (err) {
        return new Response(JSON.stringify({
          error: `Erreur interne Worker: ${err?.message || String(err)}`
        }), {
          status: 500,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
        });
      }
    }

    return new Response("Not Found", {
      status: 404,
      headers: { ...CORS_HEADERS, "Content-Type": "text/plain" }
    });
  }
};
