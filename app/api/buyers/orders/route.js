import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/database';
import Order from '@/models/Order';
import Product from '@/models/Product';
import Buyer from '@/models/Buyer';
import Transaction from '@/models/Transaction';
import Notification from '@/models/Notification';
import { verifyToken } from '@/lib/tokenUtils';

const json = (body, status = 200) => NextResponse.json(body, {
  status,
  headers: { 'Cache-Control': 'no-store, max-age=0' }
});
const auth = request => verifyToken(request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || '');

export const dynamic = 'force-dynamic';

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
  const stockAdjustments = [];
  try {
    await connectDB();
    const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    const decoded = token ? auth(request) : null;
    if (token && (!decoded || decoded.type !== 'buyer')) {
      return json({ success: false, message: 'Valid buyer authentication is required' }, 401);
    }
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

    const requestedItems = new Map();
    for (const input of items) {
      if (!input || typeof input !== 'object') return json({ success: false, message: 'Invalid order item' }, 400);
      const quantity = Number(input.quantity);
      if (!mongoose.isValidObjectId(input.productId)) return json({ success: false, message: 'Invalid product id' }, 400);
      if (!Number.isInteger(quantity) || quantity < 1) return json({ success: false, message: 'Quantity must be a positive integer' }, 400);
      const productId = new mongoose.Types.ObjectId(input.productId).toString();
      requestedItems.set(productId, (requestedItems.get(productId) || 0) + quantity);
    }

    const requestedProductIds = [...requestedItems.keys()];
    const products = await Product.find({ _id: { $in: requestedProductIds } }).lean();
    const productsById = new Map(products.map(product => [String(product._id), product]));
    for (const [productId, quantity] of requestedItems) {
      const product = productsById.get(productId);
      if (
        !product
        || product.isDeleted === true
        || product.isApproved === false
        || product.isActive === false
        || !['active', 'out_of_stock'].includes(product.status)
        || Number(product.stock ?? product.stockQuantity ?? product.quantity ?? 0) < quantity
      ) {
        return json({ success: false, message: 'Product not found, inactive, or insufficient stock' }, 400);
      }
    }

    const resolvedItems = [];
    for (const [productId, quantity] of requestedItems) {
      const updatedProduct = await Product.findOneAndUpdate(
        {
          _id: productId,
          isDeleted: { $ne: true },
          isApproved: { $ne: false },
          isActive: { $ne: false },
          status: { $in: ['active', 'out_of_stock'] },
          stock: { $gte: quantity }
        },
        { $inc: { stock: -quantity, quantity: -quantity, stockQuantity: -quantity, orderCount: 1 } },
        { new: true }
      );
      if (!updatedProduct) {
        throw Object.assign(new Error('Product stock changed during checkout; please review your cart.'), { status: 409 });
      }
      stockAdjustments.push({ productId, quantity });
      const product = productsById.get(productId);
      const image = product.primaryImage || (typeof product.images?.[0] === 'string' ? product.images[0] : product.images?.[0]?.url) || '';
      resolvedItems.push({
        productId: updatedProduct._id,
        title: product.title || product.name,
        price: Number(product.discountPrice > 0 ? product.discountPrice : product.price),
        quantity,
        image
      });
    }

    const subtotal = resolvedItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const shippingFee = Number(body.shippingFee ?? body.shippingCost ?? (subtotal >= 2000 ? 0 : 100));
    const discount = Number(body.discount || 0);
    if (!Number.isFinite(shippingFee) || shippingFee < 0 || !Number.isFinite(discount) || discount < 0) {
      throw Object.assign(new Error('Shipping fee and discount must be non-negative numbers'), { status: 400 });
    }
    const totalAmount = Math.max(0, subtotal + shippingFee - discount);
    const count = await Order.countDocuments();
    const orderNumber = `ORD-${Date.now().toString().slice(-8)}-${String(count + 1).padStart(4, '0')}`;
    const paymentMethod = body.paymentMethod === 'cod' || body.paymentMethod === 'cash_on_delivery' ? body.paymentMethod : (body.paymentMethod || 'cod');

    const orderData = {
      orderNumber,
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
    };
    if (decoded) {
      orderData.buyerId = decoded.id;
      orderData.buyer = decoded.id;
    }
    const order = await Order.create(orderData);
    stockAdjustments.length = 0;

    await Notification.create({
      recipientModel: 'Admin',
      title: 'New order received',
      message: `Order ${orderNumber} for ৳${totalAmount}`,
      type: 'order_new',
      channel: 'in_app',
      metadata: { orderId: order._id, orderNumber }
    }).catch(error => console.error('Order notification create error:', error));

    if (decoded) {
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
    }

    return json({ success: true, message: 'Order created successfully', data: order, order }, 201);
  } catch (error) {
    if (stockAdjustments.length) {
      try {
        await Promise.all(stockAdjustments.map(({ productId, quantity }) => Product.findByIdAndUpdate(
          productId,
          { $inc: { stock: quantity, quantity, stockQuantity: quantity, orderCount: -1 } }
        )));
      } catch (rollbackError) {
        console.error('Order stock rollback error:', rollbackError);
        return json({ success: false, message: 'Checkout failed and stock restoration needs attention' }, 500);
      }
    }
    console.error('Create order error:', error);
    return json({ success: false, message: error.message || 'Failed to create order' }, error.status || 500);
  }
}
