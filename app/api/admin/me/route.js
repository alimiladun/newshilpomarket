import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/database';
import Admin from '@/models/Admin';
import { verifyToken } from '@/lib/tokenUtils';

export async function GET(request) {
  try {
    await connectDB();
    const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    const decoded = token ? verifyToken(token) : null;
    if (!decoded || decoded.type !== 'admin') {
      return NextResponse.json({ success: false, message: 'Admin authentication required' }, { status: 401 });
    }
    const admin = await Admin.findById(decoded.id).lean();
    if (!admin) return NextResponse.json({ success: false, message: 'Admin not found' }, { status: 404 });
    return NextResponse.json({ success: true, data: { admin: { _id: admin._id, email: admin.email, name: admin.name, phone: admin.phone, address: admin.address, role: admin.role } }, user: { _id: admin._id, email: admin.email, name: admin.name, phone: admin.phone, address: admin.address, role: admin.role } });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || 'Failed to fetch admin profile' }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    await connectDB();
    const token = request.headers.get('authorization')?.replace('Bearer ', '');
    const decoded = token ? verifyToken(token) : null;

    if (!decoded || (decoded.type !== 'admin' && decoded.role !== 'admin')) {
      return NextResponse.json({ success: false, message: 'Admin authentication required' }, { status: 401 });
    }

    const body = await request.json();
    const updates = {};
    if (body.firstName !== undefined || body.lastName !== undefined) {
      updates.name = [body.firstName, body.lastName].filter(Boolean).join(' ');
    }
    if (body.phone !== undefined) updates.phone = String(body.phone).replace(/\D/g, '');
    if (body.address !== undefined) updates.address = body.address;

    const admin = await Admin.findByIdAndUpdate(
      decoded.id,
      { $set: updates },
      { new: true, runValidators: true }
    );
    if (!admin) {
      return NextResponse.json({ success: false, message: 'Admin not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      user: {
        _id: admin._id,
        email: admin.email,
        name: admin.name,
        phone: admin.phone,
        address: admin.address
      }
    });
  } catch (error) {
    console.error('Update admin profile error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to update profile' }, { status: 500 });
  }
}
