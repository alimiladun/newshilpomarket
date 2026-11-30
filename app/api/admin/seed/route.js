import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/database';
import Admin from '@/models/Admin';

export const dynamic = 'force-dynamic';

function hasValidSeedToken(request) {
  const expectedToken = process.env.ADMIN_SEED_TOKEN;
  const authorization = request.headers.get('authorization');
  const providedToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];

  if (!expectedToken || !providedToken) return false;

  const expected = Buffer.from(expectedToken);
  const provided = Buffer.from(providedToken);
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}

export async function GET(request) {
  if (!process.env.ADMIN_SEED_TOKEN) {
    return NextResponse.json(
      { success: false, message: 'Admin seed is not configured' },
      { status: 503 }
    );
  }

  if (!hasValidSeedToken(request)) {
    return NextResponse.json(
      { success: false, message: 'Unauthorized' },
      { status: 401 }
    );
  }

  try {
    await connectDB();

    const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
    if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
      return NextResponse.json(
        { success: false, message: 'Missing ADMIN_EMAIL or ADMIN_PASSWORD' },
        { status: 400 }
      );
    }

    if (await Admin.countDocuments() > 0) {
      return NextResponse.json(
        { success: false, message: 'Admin already exists' },
        { status: 403 }
      );
    }

    await Admin.create({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
    return NextResponse.json({ success: true, message: 'Admin created' });
  } catch (error) {
    console.error('Admin seed error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Server error during admin seed' },
      { status: 500 }
    );
  }
}
