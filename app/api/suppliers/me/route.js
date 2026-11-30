import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/database';
import Supplier from '@/models/Supplier';
import { verifyToken } from '@/lib/tokenUtils';

export async function GET(request) {
  try {
    await connectDB();

    // Get token from Authorization header
    const authHeader = request.headers.get('authorization');
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json(
        { 
          success: false,
          message: 'No token provided' 
        },
        { status: 401 }
      );
    }

    const token = authHeader.substring(7); // Remove 'Bearer ' prefix

    // Verify token
    const decoded = verifyToken(token);
    
    if (!decoded) {
      return NextResponse.json(
        { 
          success: false,
          message: 'Invalid or expired token' 
        },
        { status: 401 }
      );
    }

    // Get supplier from database
    const supplier = await Supplier.findById(decoded.id);

    if (!supplier) {
      return NextResponse.json(
        { 
          success: false,
          message: 'Supplier not found' 
        },
        { status: 404 }
      );
    }

    // Check if account is active
    if (!supplier.isActive) {
      return NextResponse.json(
        {
          success: false,
          message: 'Account is deactivated'
        },
        { status: 403 }
      );
    }

    // Get public profile
    const supplierData = supplier.getPublicProfile ? supplier.getPublicProfile() : supplier.toObject();
    delete supplierData.password;
    delete supplierData.refreshToken;

    return NextResponse.json({
      success: true,
      user: supplierData
    });
  } catch (error) {
    console.error('Get supplier profile error:', error);
    return NextResponse.json(
      { 
        success: false,
        message: 'Server error', 
        error: error.message 
      },
      { status: 500 }
    );
  }
}

export async function PUT(request) {
  try {
    await connectDB();
    const token = request.headers.get('authorization')?.replace('Bearer ', '');
    const decoded = token ? verifyToken(token) : null;

    if (!decoded || decoded.type !== 'supplier') {
      return NextResponse.json({ success: false, message: 'Supplier authentication required' }, { status: 401 });
    }

    const supplier = await Supplier.findById(decoded.id);
    if (!supplier) {
      return NextResponse.json({ success: false, message: 'Supplier not found' }, { status: 404 });
    }

    const body = await request.json();
    if (body.firstName !== undefined) supplier.firstName = body.firstName;
    if (body.lastName !== undefined) supplier.lastName = body.lastName;
    if (body.phone !== undefined) supplier.phone = String(body.phone).replace(/\D/g, '');
    if (body.address !== undefined) supplier.address = body.address;
    await supplier.save();

    return NextResponse.json({ success: true, user: supplier.getPublicProfile() });
  } catch (error) {
    console.error('Update supplier profile error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to update profile' }, { status: 500 });
  }
}
