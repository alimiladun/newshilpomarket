import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/database';
import Admin from '@/models/Admin';
import Product from '@/models/Product';

export async function POST() {
  try {
    await connectDB();
    const email = process.env.ADMIN_EMAIL || 'admin@shilpomarket.com';
    const password = process.env.ADMIN_PASSWORD || 'Admin@123';
    let admin = await Admin.findOne({ email: email.toLowerCase() });
    if (!admin) admin = await Admin.create({ email: email.toLowerCase(), password, name: 'ShilpoMarket Admin', role: 'admin' });
    else {
      admin.password = password;
      admin.name = 'ShilpoMarket Admin';
      admin.role = 'admin';
      await admin.save();
    }

    const count = await Product.countDocuments();
    if (count === 0) {
      await Product.insertMany([
        { title: 'Premium Plastic Bucket', name: 'Premium Plastic Bucket', name_bn: 'প্রিমিয়াম প্লাস্টিক বালতি', description: 'Strong durable household bucket.', price: 450, stock: 50, quantity: 50, stockQuantity: 50, category: 'household', unit: 'piece', isActive: true, status: 'active', images: [{ url: 'https://images.unsplash.com/photo-1585128903994-9788298932a5', resourceType: 'image' }] },
        { title: 'Plastic Chair', name: 'Plastic Chair', name_bn: 'প্লাস্টিক চেয়ার', description: 'Comfortable everyday plastic chair.', price: 950, stock: 40, quantity: 40, stockQuantity: 40, category: 'furniture', unit: 'piece', isActive: true, status: 'active', featured: true, isFeatured: true, images: [{ url: 'https://images.unsplash.com/photo-1598300056393-4aac492f4344', resourceType: 'image' }] },
        { title: 'Kitchen Storage Container', name: 'Kitchen Storage Container', name_bn: 'কিচেন স্টোরেজ কন্টেইনার', description: 'Airtight food storage container.', price: 320, stock: 60, quantity: 60, stockQuantity: 60, category: 'kitchen', unit: 'set', isActive: true, status: 'active', images: [{ url: 'https://images.unsplash.com/photo-1584473457493-17c4c1427a1c', resourceType: 'image' }] }
      ]);
    }
    return NextResponse.json({ success: true, message: 'Database seeded successfully', data: { adminEmail: email } });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || 'Seed failed' }, { status: 500 });
  }
}

export async function GET(request) {
  if (!process.env.ADMIN_SEED_TOKEN) return NextResponse.json({ success: false, message: 'Admin seed is not configured' }, { status: 503 });
  const provided = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (provided !== process.env.ADMIN_SEED_TOKEN) return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  return POST();
}
