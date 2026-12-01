import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/database';
import Order from '@/models/Order';
import Product from '@/models/Product';
import { verifyToken } from '@/lib/tokenUtils';

const json = (body, status = 200) => NextResponse.json(body, { status });
const decodedAuth = request => verifyToken(request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || '');

export async function GET(request, { params }) {
  try {
    await connectDB();
    const decoded = decodedAuth(request);
    if (!decoded || decoded.type !== 'buyer') return json({ success: false, message: 'Buyer authentication required' }, 401);
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return json({ success: false, message: 'Invalid order id' }, 400);
    const order = await Order.findOne({ _id: id, $or: [{ buyer: decoded.id }, { buyerId: decoded.id }] }).populate('buyer', 'firstName lastName email phone address').populate('product', 'name title images primaryImage').lean();
    if (!order) return json({ success: false, message: 'Order not found' }, 404);
    return json({ success: true, data: order, order });
  } catch (error) {
    return json({ success: false, message: error.message || 'Failed to fetch order' }, 500);
  }
}

export async function PATCH(request, { params }) {
  try {
    await connectDB();
    const decoded = decodedAuth(request);
    if (!decoded || decoded.type !== 'buyer') return json({ success: false, message: 'Buyer authentication required' }, 401);
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return json({ success: false, message: 'Invalid order id' }, 400);
    const order = await Order.findOne({ _id: id, $or: [{ buyer: decoded.id }, { buyerId: decoded.id }] });
    if (!order) return json({ success: false, message: 'Order not found' }, 404);
    const body = await request.json();
    if (body.action !== 'cancel' && body.orderStatus !== 'cancelled') return json({ success: false, message: 'Only cancellation is allowed' }, 400);
    if (order.orderStatus !== 'pending') return json({ success: false, message: 'Only pending orders can be cancelled' }, 400);
    order.orderStatus = 'cancelled';
    order.cancelledAt = new Date();
    await order.save();
    for (const item of order.items || []) {
      await Product.findByIdAndUpdate(item.productId, { $inc: { stock: item.quantity, quantity: item.quantity, stockQuantity: item.quantity, orderCount: -1 } });
    }
    return json({ success: true, message: 'Order cancelled successfully', data: order, order });
  } catch (error) {
    return json({ success: false, message: error.message || 'Failed to cancel order' }, 500);
  }
}
