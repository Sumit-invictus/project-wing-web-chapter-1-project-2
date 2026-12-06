/**
 * KIIT SocietyDex — CORS Configuration for Supabase Edge Functions
 * Permits requests from local development servers and campus production domains.
 */

const DEFAULT_ALLOWED_ORIGINS: string[] = [
  'http://localhost:3000',
  'http://localhost:5173',
  'http://localhost:5500',
  'http://localhost:8000',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5500',
  'http://127.0.0.1:8000',
  'https://kiit.ac.in',
  'https://vercel.app',
];

function getAllowedOrigins(): string[] {
  const envOrigins =
    typeof Deno !== 'undefined' ? Deno.env.get('ALLOWED_ORIGINS') : undefined;

  if (!envOrigins) {
    return DEFAULT_ALLOWED_ORIGINS;
  }

  const parsed = envOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return parsed.length > 0 ? parsed : DEFAULT_ALLOWED_ORIGINS;
}

export function isOriginAllowed(origin: string | null): boolean {
  if (!origin) return true; // Allow non-browser / server-to-server requests

  const allowedOrigins = getAllowedOrigins();
  if (allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
    return true;
  }

  // Permit any *.kiit.ac.in subdomain in production
  try {
    const { hostname, protocol } = new URL(origin);
    if (protocol === 'https:' && hostname.endsWith('.kiit.ac.in')) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

export function buildCorsHeaders(origin: string | null): Record<string, string> {
  const allowedOrigin =
    origin && isOriginAllowed(origin) ? origin : DEFAULT_ALLOWED_ORIGINS[0];

  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type, x-requested-with',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export function handlePreflight(req: Request): Response | null {
  if (req.method !== 'OPTIONS') {
    return null;
  }

  const origin = req.headers.get('Origin');
  if (!isOriginAllowed(origin)) {
    return new Response(
      JSON.stringify({
        error: true,
        message: 'Origin not allowed by CORS policy.',
        code: 'CORS_ORIGIN_FORBIDDEN',
      }),
      {
        status: 403,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          Vary: 'Origin',
        },
      }
    );
  }

  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(origin),
  });
}
