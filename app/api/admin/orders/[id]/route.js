import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/database';
import Order from '@/models/Order';
import { verifyToken } from '@/lib/tokenUtils';

async function updateOrder(request, { params }) {
  await connectDB();
  const { id } = await params;
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const decoded = token ? verifyToken(token) : null;
  if (!decoded || decoded.type !== 'admin') {
    return NextResponse.json({ success: false, message: 'Admin access required' }, { status: 403 });
  }
  if (!mongoose.isValidObjectId(id)) {
    return NextResponse.json({ success: false, message: 'Invalid order id' }, { status: 400 });
  }
  const order = await Order.findById(id);
  if (!order) return NextResponse.json({ success: false, message: 'Order not found' }, { status: 404 });
  const body = await request.json();

  const orderStatus = body.orderStatus || (body.action === 'update_status' ? body.status : undefined);
  if (orderStatus) {
    if (!['pending','confirmed','processing','shipped','shipping','delivered','cancelled','rejected'].includes(orderStatus)) {
      return NextResponse.json({ success: false, message: 'Invalid order status' }, { status: 400 });
    }
    order.orderStatus = orderStatus;
    if (orderStatus === 'confirmed') order.confirmedAt = new Date();
    if (orderStatus === 'shipped' || orderStatus === 'shipping') order.shippedAt = new Date();
    if (orderStatus === 'delivered') order.deliveredAt = new Date();
    if (orderStatus === 'cancelled' || orderStatus === 'rejected') order.cancelledAt = new Date();
  }
  if (body.paymentStatus) {
    if (!['pending','processing','paid','completed','failed','refunded'].includes(body.paymentStatus)) {
      return NextResponse.json({ success: false, message: 'Invalid payment status' }, { status: 400 });
    }
    order.paymentStatus = body.paymentStatus;
  }
  if (body.trackingNumber !== undefined) order.trackingNumber = body.trackingNumber;
  if (body.adminNotes !== undefined) order.adminNotes = body.adminNotes;
  await order.save();
  const updated = await Order.findById(id).populate('buyer', 'firstName lastName email phone address').populate('product', 'name title images primaryImage').lean();
  return NextResponse.json({ success: true, message: 'Order updated successfully', data: updated, order: updated }, { status: 200 });
}

export async function PUT(request, context) {
  try { return await updateOrder(request, context); }
  catch (error) { return NextResponse.json({ success: false, message: error.message || 'Server error' }, { status: 500 }); }
}

export async function PATCH(request, context) {
  try { return await updateOrder(request, context); }
  catch (error) { return NextResponse.json({ success: false, message: error.message || 'Server error' }, { status: 500 }); }
}
