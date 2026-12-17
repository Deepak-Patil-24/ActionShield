import { describe, expect, it } from 'vitest';
import {
  isBlockedIp,
  isBlockedIpv4,
  isBlockedIpv6,
  validateMonitorUrl,
} from '../server/src/services/ssrfService.ts';

describe('SSRF protection & IP/URL validation', () => {
  it('blocks loopback, private RFC1918, CGNAT, and cloud metadata IPv4 addresses', () => {
    expect(isBlockedIpv4('127.0.0.1')).toBe(true);
    expect(isBlockedIpv4('10.0.0.5')).toBe(true);
    expect(isBlockedIpv4('172.16.0.1')).toBe(true);
    expect(isBlockedIpv4('192.168.1.10')).toBe(true);
    expect(isBlockedIpv4('169.254.169.254')).toBe(true);
    expect(isBlockedIpv4('100.64.0.1')).toBe(true);
    expect(isBlockedIpv4('0.0.0.0')).toBe(true);
  });

  it('allows public IPv4 addresses', () => {
    expect(isBlockedIpv4('8.8.8.8')).toBe(false);
    expect(isBlockedIpv4('1.1.1.1')).toBe(false);
    expect(isBlockedIpv4('93.184.216.34')).toBe(false);
  });

  it('blocks IPv6 loopback, link-local, unique-local, and IPv4-mapped loopback', () => {
    expect(isBlockedIpv6('::1')).toBe(true);
    expect(isBlockedIpv6('::')).toBe(true);
    expect(isBlockedIpv6('fe80::1')).toBe(true);
    expect(isBlockedIpv6('fc00::1')).toBe(true);
    expect(isBlockedIpv6('fd12:3456::1')).toBe(true);
    expect(isBlockedIpv6('::ffff:127.0.0.1')).toBe(true);
    expect(isBlockedIpv6('::ffff:169.254.169.254')).toBe(true);
    expect(isBlockedIp('2606:4700:4700::1111')).toBe(false);
  });

  it('rejects unsafe schemes, embedded credentials, unexpected ports, and localhost/metadata hosts', async () => {
    await expect(validateMonitorUrl('file:///etc/passwd')).rejects.toThrow(/http: and https:/);
    await expect(validateMonitorUrl('https://user:pass@example.com')).rejects.toThrow(/credentials/);
    await expect(validateMonitorUrl('https://example.com:5432')).rejects.toThrow(/Port/);
    await expect(validateMonitorUrl('http://localhost/admin')).rejects.toThrow(/SSRF policy/);
    await expect(validateMonitorUrl('http://metadata.google.internal/computeMetadata/v1/')).rejects.toThrow(
      /SSRF policy/
    );
    await expect(validateMonitorUrl('http://169.254.169.254/latest/meta-data/')).rejects.toThrow(
      /restricted network range/
    );
  });
});
