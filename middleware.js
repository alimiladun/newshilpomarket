import { NextResponse } from 'next/server';

const LOCAL_ORIGINS = ['http://localhost:3000', 'http://localhost:5173'];
const PRODUCTION_ORIGIN = 'https://github-website-editor.vercel.app';

function getAllowedOrigins() {
  const configuredOrigins = process.env.CORS_ALLOWED_ORIGINS
    ?.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean) || [];

  return new Set([...LOCAL_ORIGINS, ...configuredOrigins]);
}

function corsHeaders(origin) {
  const headers = new Headers({
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    Vary: 'Origin',
  });

  if (origin && isAllowedOrigin(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
  }

  return headers;
}

function isAllowedOrigin(origin) {
  if (getAllowedOrigins().has(origin)) return true;

  try {
    const url = new URL(origin);
    if (url.protocol !== 'https:' || url.origin !== origin) return false;

    return url.origin === PRODUCTION_ORIGIN
      || (url.hostname.endsWith('.vercel.app') && url.hostname !== 'vercel.app');
  } catch {
    return false;
  }
}

export function middleware(request) {
  const headers = corsHeaders(request.headers.get('origin'));
  const pathname = request.nextUrl.pathname;
  if (
    /^\/api\/products(?:\/|$)/.test(pathname)
    || /^\/api\/admin(?:\/|$)/.test(pathname)
    || /^\/api\/buyers\/orders(?:\/|$)/.test(pathname)
  ) {
    headers.set('Cache-Control', 'no-store, max-age=0');
  }

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers });
  }

  const response = NextResponse.next();
  headers.forEach((value, key) => response.headers.set(key, value));
  return response;
}

export const config = {
  matcher: '/api/:path*',
};
