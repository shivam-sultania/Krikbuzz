// Web Push encryption checked against an independent decoder (http_ece), and the VAPID token's shape and signature.
import { createECDH, createPublicKey, randomBytes, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import * as ece from "http_ece";
import { b64urlDecode, b64urlEncode, encryptPayload, vapidAuth } from "../src/webpush";

describe("web push", () => {
  it("encrypts a payload the browser side can decrypt (RFC 8291, aes128gcm)", async () => {
    const ua = createECDH("prime256v1");
    ua.generateKeys();
    const auth = randomBytes(16);
    const sub = { endpoint: "https://push.example/abc", keys: { p256dh: b64urlEncode(ua.getPublicKey()), auth: b64urlEncode(auth) } };
    const body = await encryptPayload(sub, JSON.stringify({ title: "WICKET!" }));
    const plain = ece.decrypt(Buffer.from(body), { version: "aes128gcm", privateKey: ua, authSecret: b64urlEncode(auth) });
    expect(JSON.parse(plain.toString())).toEqual({ title: "WICKET!" });
  });

  it("signs a VAPID token for the push service's origin", async () => {
    const ecdh = createECDH("prime256v1");
    ecdh.generateKeys();
    const pub = b64urlEncode(ecdh.getPublicKey());
    const header = await vapidAuth("https://fcm.googleapis.com/fcm/send/xyz", pub, b64urlEncode(ecdh.getPrivateKey()), "https://example.com");
    const [, token, k] = /^vapid t=([^,]+), k=(.+)$/.exec(header)!;
    expect(k).toBe(pub);
    const [h, p, s] = token.split(".");
    expect(JSON.parse(Buffer.from(p, "base64url").toString())).toMatchObject({ aud: "https://fcm.googleapis.com", sub: "https://example.com" });
    const raw = b64urlDecode(pub);
    const key = createPublicKey({ key: { kty: "EC", crv: "P-256", x: b64urlEncode(raw.slice(1, 33)), y: b64urlEncode(raw.slice(33)) }, format: "jwk" });
    expect(verify("sha256", Buffer.from(`${h}.${p}`), { key, dsaEncoding: "ieee-p1363" }, b64urlDecode(s))).toBe(true);
  });
});
