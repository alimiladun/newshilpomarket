import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/database';
import Order from '@/models/Order';
import Product from '@/models/Product';
import Buyer from '@/models/Buyer';
import Transaction from '@/models/Transaction';
import Notification from '@/models/Notification';
import { verifyToken } from '@/lib/tokenUtils';

const json = (body, status = 200) => NextResponse.json(body, { status });
const auth = request => verifyToken(request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || '');

export async function GET(request) {
  try {
    await connectDB();
    const decoded = auth(request);
    if (!decoded || decoded.type !== 'buyer') return json({ success: false, message: 'Buyer authentication required' }, 401);
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, Number(searchParams.get('page')) || 1);
    const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit')) || 20));
    const status = searchParams.get('status');
    const query = { $or: [{ buyer: decoded.id }, { buyerId: decoded.id }] };
    if (status && status !== 'all') query.orderStatus = status;
    const [orders, total] = await Promise.all([
      Order.find(query).populate('buyer', 'firstName lastName email phone address').populate('product', 'name title images primaryImage').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Order.countDocuments(query)
    ]);
    return json({ success: true, data: orders, orders, pagination: { total, page, limit, pages: Math.ceil(total / limit) } });
  } catch (error) {
    return json({ success: false, message: error.message || 'Failed to fetch orders' }, 500);
  }
}

export async function POST(request) {
  try {
    await connectDB();
    const decoded = auth(request);
    if (!decoded || decoded.type !== 'buyer') return json({ success: false, message: 'Buyer authentication required' }, 401);
    const body = await request.json();
    let items = Array.isArray(body.items) ? body.items : (body.productId ? [{ productId: body.productId, quantity: body.quantity }] : []);
    if (!items.length) return json({ success: false, message: 'At least one product is required' }, 400);
    const customerInfo = body.customerInfo || {
      name: body.customerName || body.name || '',
      email: body.email || '',
      phone: body.contactPhone || body.phone || '',
      address: body.deliveryAddress || body.address || '',
      city: body.city || '',
      postalCode: body.postalCode || ''
    };
    if (!customerInfo.name || !customerInfo.phone || !customerInfo.address) {
      return json({ success: false, message: 'Name, phone and shipping address are required' }, 400);
    }

    const resolvedItems = [];
    for (const input of items) {
      const quantity = Number(input.quantity);
      if (!mongoose.isValidObjectId(input.productId)) return json({ success: false, message: 'Invalid product id' }, 400);
      if (!Number.isInteger(quantity) || quantity < 1) return json({ success: false, message: 'Quantity must be a positive integer' }, 400);
      const product = await Product.findOneAndUpdate(
        { _id: input.productId, $and: [{ $or: [{ isActive: true }, { status: 'active' }] }, { stock: { $gte: quantity } }] },
        { $inc: { stock: -quantity, quantity: -quantity, stockQuantity: -quantity, orderCount: 1 } },
        { new: true }
      );
      if (!product) {
        await Product.findByIdAndUpdate(input.productId, { $set: {} });
        return json({ success: false, message: 'Product not found, inactive, or insufficient stock' }, 400);
      }
      const image = product.primaryImage || (typeof product.images?.[0] === 'string' ? product.images[0] : product.images?.[0]?.url) || '';
      resolvedItems.push({ productId: product._id, title: product.title || product.name, price: Number(product.discountPrice || product.price), quantity, image });
    }

    const subtotal = resolvedItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const shippingFee = Number(body.shippingFee ?? body.shippingCost ?? (subtotal >= 2000 ? 0 : 100));
    const discount = Number(body.discount || 0);
    const totalAmount = Math.max(0, subtotal + shippingFee - discount);
    const count = await Order.countDocuments();
    const orderNumber = `ORD-${Date.now().toString().slice(-8)}-${String(count + 1).padStart(4, '0')}`;
    const paymentMethod = body.paymentMethod === 'cod' || body.paymentMethod === 'cash_on_delivery' ? body.paymentMethod : (body.paymentMethod || 'cod');

    const order = await Order.create({
      orderNumber,
      buyerId: decoded.id,
      buyer: decoded.id,
      customerInfo,
      items: resolvedItems,
      subtotal,
      shippingFee,
      shippingCost: shippingFee,
      discount,
      totalAmount,
      paymentMethod,
      paymentStatus: 'pending',
      orderStatus: 'pending',
      deliveryAddress: customerInfo.address,
      billingAddress: customerInfo.address,
      contactPhone: customerInfo.phone,
      specialRequirements: body.orderNotes || body.specialRequirements || '',
      buyerNotes: body.orderNotes || '',
      product: resolvedItems[0].productId,
      quantity: resolvedItems[0].quantity,
      unitPrice: resolvedItems[0].price
    });

    await Notification.create({
      recipientModel: 'Admin',
      title: 'New order received',
      message: `Order ${orderNumber} for ৳${totalAmount}`,
      type: 'order_new',
      channel: 'in_app',
      metadata: { orderId: order._id, orderNumber }
    }).catch(() => {});

    await Transaction.create({
      transactionId: `TXN-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
      order: order._id,
      buyer: decoded.id,
      buyerModel: 'Buyer',
      product: resolvedItems[0].productId,
      type: 'payment',
      amount: totalAmount,
      netAmount: totalAmount,
      status: 'pending',
      paymentMethod: paymentMethod === 'cod' ? 'cash_on_delivery' : paymentMethod,
      description: `Order ${orderNumber}`
    }).catch(error => console.error('Transaction create error:', error));

    return json({ success: true, message: 'Order created successfully', data: order, order }, 201);
  } catch (error) {
    console.error('Create order error:', error);
    return json({ success: false, message: error.message || 'Failed to create order' }, 500);
  }
}
