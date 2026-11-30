import { NextResponse } from 'next/server';

const LOCAL_ORIGINS = ['http://localhost:3000', 'http://localhost:5173'];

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
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  });

  if (origin && getAllowedOrigins().has(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
  }

  return headers;
}

export function middleware(request) {
  const headers = corsHeaders(request.headers.get('origin'));

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers });
  }

  const response = NextResponse.next();
  headers.forEach((value, key) => response.headers.set(key, value));
  return response;
}

export const config = {
  matcher: '/api/:path*',
};
