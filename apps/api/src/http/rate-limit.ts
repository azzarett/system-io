import type { NextFunction, Request, Response } from 'express';
import { isIP, SocketAddress } from 'node:net';

const windowMs = 60_000;

function normalizeAddress(address: string | undefined) {
  if (!address) return;
  const version = isIP(address);
  switch (version) {
    case 4:
      return address;
    case 6:
      return new SocketAddress({ address, family: 'ipv6' }).address.replace(
        /^::ffff:/,
        '',
      );
  }
}

// Keep independent, bounded one-minute windows per endpoint and process.
export function rateLimit(
  maximum: number,
  { maxClients = 10_000, useRenderEdgeIp = false } = {},
) {
  const counts = new Map<string, number>();
  let resetsAt = 0;
  return (request: Request, response: Response, next: NextFunction) => {
    const now = performance.now();
    if (now >= resetsAt) {
      counts.clear();
      resetsAt = now + windowMs;
    }
    // Render's public ingress uses Cloudflare. Its edge supplies the client
    // address while the last forwarded hop may vary between requests.
    const key = useRenderEdgeIp
      ? (normalizeAddress(request.get('CF-Connecting-IP')) ?? 'unknown')
      : (normalizeAddress(request.ip) ??
        normalizeAddress(request.socket.remoteAddress) ??
        'unknown');
    const count = counts.get(key);
    if (
      (count ?? 0) >= maximum ||
      (count === undefined && counts.size >= maxClients)
    ) {
      response.set('Retry-After', String(Math.ceil((resetsAt - now) / 1000)));
      response.status(429).json({
        code: 'rate_limited',
        message: 'Повторите попытку через минуту',
      });
      return;
    }
    counts.set(key, (count ?? 0) + 1);
    next();
  };
}
