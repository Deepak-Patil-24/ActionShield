import dns from 'dns/promises';
import http from 'http';
import https from 'https';
import net from 'net';
import tls from 'tls';
import { env } from '../config/env.ts';
import { badRequest } from '../utils/errors.ts';

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);
const ALLOWED_PORTS = new Set([80, 443, 8080, 8443]);

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  'instance-data',
]);

const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.localdomain', '.home.arpa'];

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map((p) => Number.parseInt(p, 10));
  return (((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0);
}

function inIpv4Cidr(ip: string, network: string, prefix: number): boolean {
  const ipInt = ipv4ToInt(ip);
  const netInt = ipv4ToInt(network);
  const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
  return (ipInt & mask) === (netInt & mask);
}

export function isBlockedIpv4(ip: string): boolean {
  if (!net.isIPv4(ip)) return true;
  const blockedRanges: Array<[string, number]> = [
    ['0.0.0.0', 8],       // Current network
    ['10.0.0.0', 8],      // Private RFC1918
    ['100.64.0.0', 10],   // Carrier-grade NAT RFC6598
    ['127.0.0.0', 8],     // Loopback
    ['169.254.0.0', 16],  // Link-local & Cloud metadata (169.254.169.254)
    ['172.16.0.0', 12],   // Private RFC1918
    ['192.0.0.0', 24],    // IETF protocol assignments
    ['192.0.2.0', 24],    // TEST-NET-1
    ['192.88.99.0', 24],  // 6to4 relay
    ['192.168.0.0', 16],  // Private RFC1918
    ['198.18.0.0', 15],   // Benchmarking
    ['198.51.100.0', 24], // TEST-NET-2
    ['203.0.113.0', 24],  // TEST-NET-3
    ['224.0.0.0', 4],     // Multicast
    ['240.0.0.0', 4],     // Reserved / Broadcast
  ];
  return blockedRanges.some(([netAddr, prefix]) => inIpv4Cidr(ip, netAddr, prefix));
}

export function isBlockedIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase().split('%')[0];
  if (!net.isIPv6(normalized)) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1 or ::ffff:7f00:1
  if (normalized.startsWith('::ffff:')) {
    const rest = normalized.slice(7);
    if (net.isIPv4(rest)) {
      return isBlockedIpv4(rest);
    }
    const hexParts = rest.split(':');
    if (hexParts.length === 2) {
      const hi = Number.parseInt(hexParts[0], 16);
      const lo = Number.parseInt(hexParts[1], 16);
      if (Number.isFinite(hi) && Number.isFinite(lo)) {
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isBlockedIpv4(ipv4);
      }
    }
    return true;
  }

  if (normalized === '::' || normalized === '::1') return true;
  // Link-local fe80::/10
  if (/^fe[89ab][0-9a-f]:/i.test(normalized) || normalized.startsWith('fe80:')) return true;
  // Unique local fc00::/7
  if (/^f[cd][0-9a-f]{2}:/i.test(normalized)) return true;
  // Multicast ff00::/8
  if (normalized.startsWith('ff')) return true;
  // Documentation 2001:db8::/32
  if (normalized.startsWith('2001:db8:')) return true;
  // Teredo 2001::/32 & 6to4 2002::/16 (can tunnel internal v4)
  if (normalized === '2001::' || normalized.startsWith('2001:0:') || normalized.startsWith('2002:')) {
    return true;
  }
  return false;
}

export function isBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) return isBlockedIpv4(ip);
  if (net.isIPv6(ip)) return isBlockedIpv6(ip);
  return true;
}

export interface ValidatedDestination {
  url: URL;
  hostname: string;
  port: number;
  resolvedIp: string;
  family: 4 | 6;
}

export async function validateMonitorUrl(rawUrl: string): Promise<ValidatedDestination> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw badRequest('Invalid target URL format', 'INVALID_URL');
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    throw badRequest('Only http: and https: URLs are permitted', 'UNSAFE_URL_SCHEME');
  }

  if (parsed.username || parsed.password) {
    throw badRequest('URLs with embedded credentials are not permitted', 'UNSAFE_URL_CREDENTIALS');
  }

  const port = parsed.port
    ? Number.parseInt(parsed.port, 10)
    : parsed.protocol === 'https:'
      ? 443
      : 80;

  if (!Number.isFinite(port) || !ALLOWED_PORTS.has(port)) {
    throw badRequest(
      `Port ${parsed.port || port} is not allowed. Permitted ports: 80, 443, 8080, 8443.`,
      'UNEXPECTED_PORT'
    );
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.+$/, '');
  if (!hostname) {
    throw badRequest('Target URL must include a hostname', 'MISSING_HOSTNAME');
  }

  if (!env.allowPrivateMonitorTargets) {
    if (BLOCKED_HOSTNAMES.has(hostname) || BLOCKED_SUFFIXES.some((s) => hostname.endsWith(s))) {
      throw badRequest(`Hostname '${hostname}' is blocked by SSRF policy`, 'SSRF_BLOCKED_HOST');
    }
  }

  if (net.isIP(hostname)) {
    if (!env.allowPrivateMonitorTargets && isBlockedIp(hostname)) {
      throw badRequest(`IP address '${hostname}' is in a restricted network range`, 'SSRF_BLOCKED_IP');
    }
    return {
      url: parsed,
      hostname,
      port,
      resolvedIp: hostname,
      family: net.isIPv4(hostname) ? 4 : 6,
    };
  }

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch (err) {
    throw badRequest(
      `DNS resolution failed for '${hostname}': ${err instanceof Error ? err.message : 'unknown error'}`,
      'DNS_RESOLUTION_FAILED'
    );
  }

  if (!addresses || addresses.length === 0) {
    throw badRequest(`No DNS records found for '${hostname}'`, 'DNS_RESOLUTION_FAILED');
  }

  if (!env.allowPrivateMonitorTargets) {
    for (const entry of addresses) {
      if (isBlockedIp(entry.address)) {
        throw badRequest(
          `Resolved address for '${hostname}' is in a blocked private or reserved range`,
          'SSRF_BLOCKED_IP'
        );
      }
    }
  }

  const chosen = addresses[0];
  return {
    url: parsed,
    hostname,
    port,
    resolvedIp: chosen.address,
    family: chosen.family === 6 ? 6 : 4,
  };
}

export interface SafeHttpResponse {
  statusCode: number;
  headers: http.IncomingHttpHeaders;
  body: string;
  finalUrl: string;
  resolvedIp: string;
  responseTimeMs: number;
  tlsValid: boolean | null;
  tlsExpiresAt: Date | null;
}

function executePinnedRequest(
  dest: ValidatedDestination,
  timeoutMs: number,
  maxBodyBytes: number,
  options: { method?: 'GET' | 'POST'; headers?: Record<string, string>; body?: string } = {}
): Promise<Omit<SafeHttpResponse, 'finalUrl'>> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const isHttps = dest.url.protocol === 'https:';
    const transport = isHttps ? https : http;
    const method = options.method || 'GET';

    let tlsValid: boolean | null = null;
    let tlsExpiresAt: Date | null = null;

    const reqHeaders: Record<string, string> = {
      'User-Agent': 'ReliantAI-Monitor/1.0',
      Accept: 'text/html,application/json,text/plain;q=0.9,*/*;q=0.8',
      Host: dest.url.host,
      ...(options.headers || {}),
    };
    if (options.body !== undefined) {
      reqHeaders['Content-Length'] = String(Buffer.byteLength(options.body, 'utf8'));
    }

    const req = transport.request(
      {
        hostname: dest.hostname,
        port: dest.port,
        path: `${dest.url.pathname}${dest.url.search}`,
        method,
        timeout: timeoutMs,
        headers: reqHeaders,
        // Pin DNS lookup to the already-validated IP to prevent DNS rebinding TOCTOU
        lookup: (_host, _opts, cb) => {
          cb(null, dest.resolvedIp, dest.family);
        },
        ...(isHttps ? { servername: dest.hostname, rejectUnauthorized: true } : {}),
      },
      (res) => {
        if (isHttps && res.socket instanceof tls.TLSSocket) {
          tlsValid = res.socket.authorized;
          const cert = res.socket.getPeerCertificate();
          if (cert && cert.valid_to) {
            const parsedExpiry = new Date(cert.valid_to);
            if (!Number.isNaN(parsedExpiry.getTime())) {
              tlsExpiresAt = parsedExpiry;
            }
          }
        }

        const chunks: Buffer[] = [];
        let totalBytes = 0;

        res.on('data', (chunk: Buffer) => {
          if (totalBytes < maxBodyBytes) {
            const remaining = maxBodyBytes - totalBytes;
            chunks.push(chunk.length > remaining ? chunk.subarray(0, remaining) : chunk);
            totalBytes += chunk.length;
          }
        });

        res.on('end', () => {
          resolve({
            statusCode: res.statusCode || 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
            resolvedIp: dest.resolvedIp,
            responseTimeMs: Date.now() - started,
            tlsValid,
            tlsExpiresAt,
          });
        });

        res.on('error', (err) => reject(err));
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error(`Connection timed out after ${timeoutMs}ms`));
    });
    req.on('error', (err) => reject(err));
    if (options.body !== undefined) {
      req.write(options.body);
    }
    req.end();
  });
}

export async function safeFetch(
  rawUrl: string,
  options: {
    timeoutMs?: number;
    maxRedirects?: number;
    maxBodyBytes?: number;
    method?: 'GET' | 'POST';
    headers?: Record<string, string>;
    body?: string;
  } = {}
): Promise<SafeHttpResponse> {
  const timeoutMs = options.timeoutMs ?? 10000;
  const maxRedirects = options.method === 'POST' ? 0 : (options.maxRedirects ?? 5);
  const maxBodyBytes = options.maxBodyBytes ?? 262144;

  let currentUrl = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const dest = await validateMonitorUrl(currentUrl);
    const resp = await executePinnedRequest(dest, timeoutMs, maxBodyBytes, {
      method: options.method,
      headers: options.headers,
      body: options.body,
    });

    const isRedirect =
      resp.statusCode >= 300 && resp.statusCode < 400 && typeof resp.headers.location === 'string';
    if (!isRedirect) {
      return {
        ...resp,
        finalUrl: currentUrl,
      };
    }

    if (hop === maxRedirects) {
      throw new Error(`Exceeded maximum redirect limit (${maxRedirects})`);
    }

    const nextUrl = new URL(resp.headers.location!, dest.url).toString();
    currentUrl = nextUrl;
  }

  throw new Error('Unexpected redirect loop');
}
