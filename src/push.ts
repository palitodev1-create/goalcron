import type { Env } from "./types";
import { base64url, base64urlDecode, enc } from "./lib";

function concat(...arrs: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const len = arrs.reduce((a, b) => a + b.length, 0);
  const out = new Uint8Array(len);
  let o = 0;
  for (const a of arrs) {
    out.set(a, o);
    o += a.length;
  }
  return out;
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8);
  return new Uint8Array(bits) as Uint8Array<ArrayBuffer>;
}

async function vapidAuth(env: Env, endpoint: string): Promise<string | null> {
  if (!env.VAPID_PRIVATE_KEY || !env.VAPID_PUBLIC_KEY) return null;
  try {
    const pub = base64urlDecode(env.VAPID_PUBLIC_KEY);
    const d = base64urlDecode(env.VAPID_PRIVATE_KEY);
    if (pub.length !== 65 || d.length !== 32) return null;
    const jwk: JsonWebKey = {
      kty: "EC",
      crv: "P-256",
      x: base64url(pub.slice(1, 33)),
      y: base64url(pub.slice(33, 65)),
      d: base64url(d),
    };
    const priv = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    const aud = new URL(endpoint).origin;
    const header = base64url(enc(JSON.stringify({ typ: "JWT", alg: "ES256" })));
    const payload = base64url(
      enc(
        JSON.stringify({
          aud,
          exp: Math.floor(Date.now() / 1000) + 43200,
          sub: env.VAPID_SUBJECT || "mailto:admin@goalcron.com",
        }),
      ),
    );
    const unsigned = `${header}.${payload}`;
    const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, priv, enc(unsigned));
    const jwt = `${unsigned}.${base64url(sig)}`;
    return `vapid t=${jwt}, k=${env.VAPID_PUBLIC_KEY}`;
  } catch {
    return null;
  }
}

async function encryptPayload(
  payload: Uint8Array<ArrayBuffer>,
  p256dhB64: string,
  authB64: string,
): Promise<{ body: Uint8Array<ArrayBuffer>; salt: Uint8Array<ArrayBuffer> } | null> {
  try {
    const uaPublic = base64urlDecode(p256dhB64);
    const authSecret = base64urlDecode(authB64);
    const uaKey = await crypto.subtle.importKey(
      "raw",
      uaPublic,
      { name: "ECDH", namedCurve: "P-256" },
      false,
      [],
    );
    const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
      "deriveBits",
    ]) as CryptoKeyPair;
    const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
    const shared = new Uint8Array(
      await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, eph.privateKey, 256),
    );
    const ikm = await hkdf(
      authSecret,
      shared,
      concat(enc("WebPush: info\u0000"), uaPublic, asPublic),
      32,
    );
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const cek = await hkdf(salt, ikm, enc("Content-Encoding: aes128gcm\u0000"), 16);
    const nonce = await hkdf(salt, ikm, enc("Content-Encoding: nonce\u0000"), 12);
    const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
    const plaintext = concat(payload, new Uint8Array([2]) as Uint8Array<ArrayBuffer>);
    const ciphertext = new Uint8Array(
      await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, aes, plaintext),
    );
    const rs = new Uint8Array(4);
    new DataView(rs.buffer).setUint32(0, 4096, false);
    const header = concat(salt, rs, new Uint8Array([asPublic.length]), asPublic);
    return { body: concat(header, ciphertext), salt };
  } catch {
    return null;
  }
}

export type PushPayload = { title: string; body: string; url?: string; tag?: string };

export async function sendPushToUser(env: Env, userId: string, payload: PushPayload): Promise<number> {
  if (!env.VAPID_PRIVATE_KEY) return 0;
  const subs = await env.DB.prepare("SELECT * FROM push_subscriptions WHERE user_id = ?")
    .bind(userId)
    .all<{ id: string; endpoint: string; p256dh: string; auth: string }>();
  let sent = 0;
  const data = enc(JSON.stringify(payload));
  for (const sub of subs.results || []) {
    try {
      const encd = await encryptPayload(data, sub.p256dh, sub.auth);
      if (!encd) continue;
      const auth = await vapidAuth(env, sub.endpoint);
      if (!auth) continue;
      const res = await fetch(sub.endpoint, {
        method: "POST",
        headers: {
          TTL: "86400",
          Urgency: "high",
          "Content-Encoding": "aes128gcm",
          "Content-Type": "application/octet-stream",
          Authorization: auth,
        },
        body: encd.body,
      });
      if (res.status === 404 || res.status === 410) {
        await env.DB.prepare("DELETE FROM push_subscriptions WHERE id = ?").bind(sub.id).run();
      } else if (res.ok || res.status === 201) {
        sent++;
      }
    } catch {
      // ignore individual subscription failures
    }
  }
  return sent;
}
