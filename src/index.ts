// Sends the push notifications of every Lumaris account: the Apple key stays
// here, on the admin account, instead of being copied to each client.
//
// A client account sends a 10-digit code with its message. Nothing leaves
// before the notifications-client-worker of that account confirms both.
import { errMsg, logError, logInfo, logWarn } from "./log.js";
import { confirmUrl, parseRequest, PushRequest, sha256Hex } from "./message.js";
import { pushConfigured, sendPush } from "./push.js";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const SECRETS = ["APNS_KEY_ID", "APNS_TEAM_ID", "APNS_AUTH_KEY", "FCM_SERVICE_ACCOUNT"];

/** Secrets Store bindings are objects; push.ts expects plain values. */
async function pushSecrets(env: any) {
  const values = await Promise.all(SECRETS.map(async name => {
    const binding = env[name];
    try { return [name, typeof binding === "string" ? binding : await binding?.get?.()]; } catch { return [name, undefined]; }
  }));
  return Object.fromEntries(values);
}

async function confirmedByAccount({ account, code, message }: PushRequest): Promise<boolean> {
  const response = await fetch(confirmUrl(account), {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(10_000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, digest: await sha256Hex(message) }),
  });
  const answer: any = await response.json().catch(() => null);
  return response.ok && answer?.confirmed === true;
}

const withinLimit = async (env: any, key: string): Promise<boolean> => (await env.LIMIT.limit({ key })).success;

async function send(request: Request, env: any): Promise<Response> {
  const text = await request.text();
  if (text.length > 70_000) return json({ error: "too_large" }, 413);
  let input: unknown = null;
  try { input = JSON.parse(text); } catch { /* refused below */ }
  const push = parseRequest(input);
  if (!push) return json({ error: "invalid_request" }, 400);

  // Every Worker calls from the same Cloudflare address: accounts must not
  // share one limit. They get their own below, once confirmed.
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (!ip.startsWith("2a06:98c0:3600:") && !await withinLimit(env, `ip:${ip}`)) return json({ error: "too_many_requests" }, 429);
  const secrets = await pushSecrets(env);
  if (!pushConfigured(secrets)) return json({ error: "push_not_configured" }, 503);
  if (!await confirmedByAccount(push).catch(() => false)) {
    logWarn("push.not_confirmed", { account: push.account });
    return json({ error: "not_confirmed" }, 403);
  }
  if (!await withinLimit(env, `account:${push.account}`)) return json({ error: "too_many_requests" }, 429);
  const { devices, ...payload } = push.content;
  const result = await sendPush(secrets, devices, payload);
  // Neither the text nor the device tokens are logged.
  logInfo("push.sent", { account: push.account, sent: result.sent, failed: result.failed });
  return json(result);
}

export default {
  async fetch(request: Request, env: any) {
    if (request.method !== "POST" || new URL(request.url).pathname !== "/send") return json({ error: "not_found" }, 404);
    try {
      return await send(request, env);
    } catch (error) {
      logError("push.request.failed", { error: errMsg(error) });
      return json({ error: "service_unavailable" }, 500);
    }
  },
};
