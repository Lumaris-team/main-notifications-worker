// Checks on a request before anything is sent. No import here: tested directly.
export interface Device { platform: string; push_token: string; silent: boolean }
export interface Message { title: string; body: string; click?: string; kind?: string; id?: string; devices: Device[] }
export interface PushRequest { account: string; code: string; message: string; content: Message }

// APNs may need two calls per device; a Worker makes 50 at most.
export const MAX_DEVICES = 20;
const PLATFORMS = new Set(["ios", "ipados", "macos", "watchos", "android"]);

const text = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";

/** Returns null for anything that does not have the exact expected shape. */
export function parseRequest(input: any): PushRequest | null {
  const account = text(input?.account, 60).toLowerCase();
  const code = text(input?.code, 20);
  // The account becomes a host name: letters, digits and hyphens only.
  if (!/^[a-z0-9](?:[a-z0-9-]{0,42}[a-z0-9])?$/.test(account) || !/^\d{10}$/.test(code)) return null;
  if (typeof input.message !== "string" || input.message.length > 60_000) return null;
  let raw: any;
  try { raw = JSON.parse(input.message); } catch { return null; }
  const content: Message = {
    title: text(raw?.title, 120), body: text(raw?.body, 1000), click: text(raw?.click, 500) || undefined,
    kind: text(raw?.kind, 40) || undefined, id: text(raw?.id, 64) || undefined,
    devices: Array.isArray(raw?.devices) ? raw.devices.map((device: any) => ({
      platform: text(device?.platform, 20).toLowerCase(), push_token: text(device?.push_token, 4096), silent: device?.silent === true,
    })) : [],
  };
  if (!content.title || !content.devices.length || content.devices.length > MAX_DEVICES) return null;
  if (content.devices.some(device => !PLATFORMS.has(device.platform) || !/^[\x21-\x7e]+$/.test(device.push_token))) return null;
  return { account, code, message: input.message, content };
}

export const confirmUrl = (account: string) =>
  `https://notifications-client-worker.${account}-cloudflare-account.workers.dev/confirm`;

export async function sha256Hex(value: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return [...digest].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
