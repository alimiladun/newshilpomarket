import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/database';
import Order from '@/models/Order';
import { verifyToken } from '@/lib/tokenUtils';

const json = (body, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

async function updateOrder(request, { params }) {
  await connectDB();
  const { id } = await params;
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const decoded = token ? verifyToken(token) : null;
  if (!decoded || decoded.type !== 'admin') {
    return json({ success: false, message: 'Admin access required' }, 403);
  }
  if (!mongoose.isValidObjectId(id)) {
    return json({ success: false, message: 'Invalid order id' }, 400);
  }
  const order = await Order.findById(id);
  if (!order) return json({ success: false, message: 'Order not found' }, 404);
  const body = await request.json();

  const orderStatus = body.orderStatus || (body.action === 'update_status' ? body.status : undefined);
  if (orderStatus) {
    if (!['pending','confirmed','processing','shipped','shipping','delivered','cancelled','rejected'].includes(orderStatus)) {
      return json({ success: false, message: 'Invalid order status' }, 400);
    }
    order.orderStatus = orderStatus;
    if (orderStatus === 'confirmed') order.confirmedAt = new Date();
    if (orderStatus === 'shipped' || orderStatus === 'shipping') order.shippedAt = new Date();
    if (orderStatus === 'delivered') order.deliveredAt = new Date();
    if (orderStatus === 'cancelled' || orderStatus === 'rejected') order.cancelledAt = new Date();
  }
  if (body.paymentStatus) {
    if (!['pending','processing','paid','completed','failed','refunded'].includes(body.paymentStatus)) {
      return json({ success: false, message: 'Invalid payment status' }, 400);
    }
    order.paymentStatus = body.paymentStatus;
  }
  if (body.trackingNumber !== undefined) order.trackingNumber = body.trackingNumber;
  if (body.adminNotes !== undefined) order.adminNotes = body.adminNotes;
  await order.save();
  const updated = order.toObject();
  return json({ success: true, message: 'Order updated successfully', data: updated, order: updated });
}

export async function PUT(request, context) {
  try { return await updateOrder(request, context); }
  catch (error) { return json({ success: false, message: error.message || 'Server error' }, 500); }
}

export async function PATCH(request, context) {
  try { return await updateOrder(request, context); }
  catch (error) { return json({ success: false, message: error.message || 'Server error' }, 500); }
}
