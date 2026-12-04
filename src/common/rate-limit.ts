import { JwtService } from '@nestjs/jwt';
import type { Request, Response, NextFunction } from 'express';

export function rateLimit(secret: string) {
  const jwt = new JwtService({ secret });
  const buckets = new Map<string, { count: number; end: number }>();

  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'OPTIONS') return next();

    const now = Date.now();

    for (const [key, value] of buckets) {
      if (value.end <= now) buckets.delete(key);
    }

    const path = req.path.replace(/\/+$/, '').toLowerCase();
    const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';

    let key = 'general:' + ip;
    let max = 120;

    if (req.method === 'POST' && path === '/api/auth/login') {
      key = 'login:' + ip;
      max = 5;
    } else if (
      req.method === 'POST' &&
      path === '/api/auth/register'
    ) {
      key = 'register:' + ip;
      max = 10;
    } else if (
      (req.method === 'POST' &&
        /^\/api\/transacciones\/(deposito|retiro|transferencia)$/.test(path)) ||
      (req.method === 'PATCH' &&
        /^\/api\/usuarios\/[^/]+\/rol$/.test(path))
    ) {
      try {
        const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];

        if (!token) return next();

        const user = jwt.verify<{ sub: number }>(token);

        if (!Number.isInteger(user.sub)) return next();

        key = `sensible:${user.sub}:${req.method}:${path.replace(/\/usuarios\/[^/]+\/rol$/, '/usuarios/:id/rol')}`;
        max = 5;
      } catch {
        return next();
      }
    }

    const bucket = buckets.get(key) ?? {
      count: 0,
      end: now + 60000,
    };

    if (bucket.count >= max) {
      res.setHeader(
        'Retry-After',
        String(Math.ceil((bucket.end - now) / 1000)),
      );

      return res.status(429).json({
        statusCode: 429,
        message: 'Demasiadas solicitudes',
      });
    }

    bucket.count++;
    buckets.set(key, bucket);
    next();
  };
}