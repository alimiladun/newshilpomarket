import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/database';
import Order from '@/models/Order';
import Product from '@/models/Product';
import Buyer from '@/models/Buyer';
import { verifyToken } from '@/lib/tokenUtils';

export async function GET(request) {
  try {
    await connectDB();
    const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    const decoded = token ? verifyToken(token) : null;
    if (!decoded || decoded.type !== 'admin') {
      return NextResponse.json({ success: false, message: 'Admin access required' }, { status: 403 });
    }
    const [revenue, totalOrders, pendingOrders, totalProducts, lowStock, totalBuyers, recentOrders] = await Promise.all([
      Order.aggregate([{ $match: { orderStatus: { $ne: 'cancelled' } } }, { $group: { _id: null, total: { $sum: '$totalAmount' } } }]),
      Order.countDocuments(),
      Order.countDocuments({ orderStatus: 'pending' }),
      Product.countDocuments(),
      Product.countDocuments({ stock: { $gt: 0, $lte: 5 } }),
      Buyer.countDocuments(),
      Order.find().populate('buyer', 'firstName lastName companyName email phone').populate('product', 'name title primaryImage').sort({ createdAt: -1 }).limit(10).lean()
    ]);
    const data = {
      totalRevenue: revenue[0]?.total || 0,
      totalOrders,
      pendingOrders,
      totalProducts,
      lowStockCount: lowStock,
      totalBuyers,
      recentOrders
    };
    return NextResponse.json({ success: true, data, ...data }, { status: 200 });
  } catch (error) {
    console.error('Dashboard stats error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to fetch dashboard stats' }, { status: 500 });
  }
}
