import { describe, expect, it } from 'vitest';
import { hashPassword, hashToken, hmacSha256Hex, verifyPassword } from '../server/src/utils/crypto.ts';
import { redactSecrets, redactText, sanitizeExternalText } from '../server/src/utils/redaction.ts';
import { verifyWebhookSignatureAndTimestamp } from '../server/src/services/webhookService.ts';

describe('Crypto, webhook signatures, and secret redaction', () => {
  it('hashes and verifies passwords with scrypt timing-safe comparison', async () => {
    const hash = await hashPassword('StrongPass123!');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('StrongPass123!', hash)).toBe(true);
    expect(await verifyPassword('WrongPass123!', hash)).toBe(false);
  });

  it('hashes tokens deterministically', () => {
    const h1 = hashToken('abc');
    const h2 = hashToken('abc');
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);
  });

  it('verifies webhook HMAC signatures and rejects expired timestamps (replay protection)', () => {
    const secret = 'whsec_test_secret_value';
    const nowMs = 1700000000000;
    const ts = String(Math.floor(nowMs / 1000));
    const body = JSON.stringify({ title: 'DB latency high', severity: 'high' });
    const sig = `sha256=${hmacSha256Hex(secret, `${ts}.${body}`)}`;

    expect(
      verifyWebhookSignatureAndTimestamp({
        secret,
        rawBody: body,
        signatureHeader: sig,
        timestampHeader: ts,
        nowMs,
      })
    ).toEqual({ valid: true });

    // Expired timestamp (>5 minutes old)
    const oldTs = String(Math.floor((nowMs - 6 * 60 * 1000) / 1000));
    const oldSig = `sha256=${hmacSha256Hex(secret, `${oldTs}.${body}`)}`;
    const replayCheck = verifyWebhookSignatureAndTimestamp({
      secret,
      rawBody: body,
      signatureHeader: oldSig,
      timestampHeader: oldTs,
      nowMs,
    });
    expect(replayCheck.valid).toBe(false);
    expect(replayCheck.reason).toContain('replay');

    // Tampered payload
    const badSigCheck = verifyWebhookSignatureAndTimestamp({
      secret,
      rawBody: JSON.stringify({ title: 'Tampered', severity: 'critical' }),
      signatureHeader: sig,
      timestampHeader: ts,
      nowMs,
    });
    expect(badSigCheck.valid).toBe(false);
  });

  it('redacts sensitive tokens, connection strings, and object keys from logs and external text', () => {
    const text = 'Auth Bearer mysecrettoken12345 and postgres://admin:supersecret@db.neon.tech/app';
    const redacted = redactText(text);
    expect(redacted).not.toContain('mysecrettoken12345');
    expect(redacted).not.toContain('supersecret');

    const obj = redactSecrets({
      apiKey: 'secret-value',
      nested: { password: '123', safe: 'ok' },
    }) as Record<string, unknown>;
    expect(obj.apiKey).toBe('[REDACTED]');
    expect((obj.nested as Record<string, unknown>).password).toBe('[REDACTED]');
    expect((obj.nested as Record<string, unknown>).safe).toBe('ok');

    expect(sanitizeExternalText('hello\x00world')).toBe('helloworld');
  });
});
