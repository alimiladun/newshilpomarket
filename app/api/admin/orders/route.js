import mongoose from 'mongoose';
import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/database';
import Buyer from '@/models/Buyer';
import Order from '@/models/Order';
import Product from '@/models/Product';
import { verifyToken } from '@/lib/tokenUtils';

const json = (body, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

const idString = value => String(value?._id ?? value?.id ?? value ?? '');
const text = value => typeof value === 'string' ? value.trim() : '';
const number = (...values) => {
  for (const value of values) {
    const parsed = Number(value);
    if (value !== null && value !== undefined && value !== '' && Number.isFinite(parsed)) return parsed;
  }
  return 0;
};

function normalizeOrder(order, buyer, productsById) {
  const productValue = order.product;
  const productId = idString(productValue);
  const product = (productValue && typeof productValue === 'object' ? productValue : null)
    || productsById.get(productId)
    || {};
  const snapshot = order.productSnapshot && typeof order.productSnapshot === 'object'
    ? order.productSnapshot
    : {};
  const sourceItems = Array.isArray(order.items) ? order.items : [];
  const items = sourceItems.length
    ? sourceItems.map(item => {
      const itemProductId = idString(item.productId);
      const itemProduct = productsById.get(itemProductId) || {};
      return {
        ...item,
        productId: itemProductId,
        title: text(item.title) || text(itemProduct.name) || text(itemProduct.title) || 'Product',
        price: number(item.price, itemProduct.discountPrice, itemProduct.price),
        quantity: number(item.quantity, 1),
        image: text(item.image) || text(itemProduct.primaryImage)
      };
    })
    : productId || Object.keys(snapshot).length
      ? [{
        productId,
        title: text(snapshot.title) || text(snapshot.name) || text(product.name) || text(product.title) || 'Product',
        price: number(order.unitPrice, snapshot.price, product.discountPrice, product.price),
        quantity: number(order.quantity, 1),
        image: text(snapshot.image) || text(product.primaryImage)
      }]
      : [];
  const customerInfo = order.customerInfo || {};
  const buyerName = [buyer.firstName, buyer.lastName].filter(Boolean).join(' ').trim();
  const customerName = text(customerInfo.name)
    || text(order.customer_name)
    || buyerName
    || text(buyer.companyName);
  const phone = text(customerInfo.phone) || text(order.contactPhone) || text(buyer.phone);
  const address = text(customerInfo.address) || text(order.deliveryAddress) || text(buyer.address);

  return {
    ...order,
    id: idString(order._id || order.id),
    _id: idString(order._id || order.id),
    customerInfo: {
      ...customerInfo,
      name: customerName,
      email: text(customerInfo.email) || text(buyer.email),
      phone,
      address
    },
    customer_name: customerName,
    phone,
    address,
    items,
    totalAmount: number(order.totalAmount, order.total, order.subtotal),
    paymentMethod: text(order.paymentMethod) || 'cod',
    paymentStatus: text(order.paymentStatus) || 'pending',
    orderStatus: text(order.orderStatus) || text(order.status) || 'pending',
    status: text(order.orderStatus) || text(order.status) || 'pending',
    product: Object.keys(product).length ? product : null
  };
}

export async function GET(request) {
  try {
    await connectDB();
    const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    const decoded = token ? verifyToken(token) : null;
    if (!decoded || decoded.type !== 'admin') {
      return json({ success: false, message: 'Admin access required' }, 403);
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');
    const search = searchParams.get('search');
    const page = Math.max(1, Number(searchParams.get('page')) || 1);
    const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit')) || 20));
    const query = {};
    if (status && status !== 'all') query.orderStatus = status;
    if (search) query.orderNumber = { $regex: search, $options: 'i' };
    const skip = (page - 1) * limit;

    const [documents, total, stats] = await Promise.all([
      Order.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Order.countDocuments(query),
      Order.aggregate([
        {
          $group: {
            _id: null,
            totalOrders: { $sum: 1 },
            totalRevenue: { $sum: { $ifNull: ['$totalAmount', '$total'] } },
            pendingOrders: { $sum: { $cond: [{ $eq: ['$orderStatus', 'pending'] }, 1, 0] } },
            completedOrders: { $sum: { $cond: [{ $eq: ['$orderStatus', 'delivered'] }, 1, 0] } }
          }
        }
      ])
    ]);

    const buyerIds = [...new Set(documents
      .filter(order => order.buyerModel !== 'Supplier')
      .map(order => idString(order.buyerId || order.buyer))
      .filter(id => mongoose.isValidObjectId(id)))];
    const productIds = [...new Set(documents.flatMap(order => [
      idString(order.product),
      ...(Array.isArray(order.items) ? order.items.map(item => idString(item.productId)) : [])
    ]).filter(id => mongoose.isValidObjectId(id)))];
    const [buyers, products] = await Promise.all([
      buyerIds.length
        ? Buyer.find({ _id: { $in: buyerIds } }).select('firstName lastName email phone address companyName').lean()
        : [],
      productIds.length
        ? Product.find({ _id: { $in: productIds } }).select('name title price discountPrice primaryImage images').lean()
        : []
    ]);
    const buyersById = new Map(buyers.map(buyer => [idString(buyer._id), buyer]));
    const productsById = new Map(products.map(product => [idString(product._id), product]));
    const orders = documents.map(order => {
      const buyerValue = order.buyer && typeof order.buyer === 'object' ? order.buyer : null;
      const buyerId = idString(order.buyerId || order.buyer);
      return normalizeOrder(order, buyerValue || buyersById.get(buyerId) || {}, productsById);
    });

    return json({
      success: true,
      orders,
      stats: stats[0] || { totalOrders: 0, totalRevenue: 0, pendingOrders: 0, completedOrders: 0 },
      pagination: { total, page, limit, pages: Math.ceil(total / limit) }
    });
  } catch (error) {
    console.error('Get admin orders error:', error);
    return json({ success: false, message: error.message || 'Failed to fetch orders' }, 500);
  }
}
