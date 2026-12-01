import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/database';
import Product from '@/models/Product';
import { verifyToken } from '@/lib/tokenUtils';

const json = (body, status = 200) => NextResponse.json(body, { status });
const adminAuth = request => {
  const decoded = verifyToken(request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || '');
  return decoded?.type === 'admin' || decoded?.type === 'supplier' ? decoded : null;
};

export async function GET(request, { params }) {
  try {
    await connectDB();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return json({ success: false, message: 'Invalid product id' }, 400);
    const product = await Product.findById(id).lean();
    if (!product) return json({ success: false, message: 'Product not found' }, 404);
    return json({ success: true, data: product, product });
  } catch (error) {
    return json({ success: false, message: error.message || 'Failed to fetch product' }, 500);
  }
}

async function update(request, params) {
  await connectDB();
  const decoded = adminAuth(request);
  if (!decoded) return json({ success: false, message: 'Admin or supplier authentication required' }, 403);
  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) return json({ success: false, message: 'Invalid product id' }, 400);
  const product = await Product.findById(id);
  if (!product) return json({ success: false, message: 'Product not found' }, 404);
  const body = await request.json();
  const allowed = ['title','name','name_bn','description','description_bn','price','discountPrice','compareAtPrice','stock','quantity','stockQuantity','category','subCategory','images','primaryImage','sku','unit','moq','minOrder','status','featured','isFeatured','specifications','isActive','is_active'];
  for (const key of allowed) {
    if (body[key] !== undefined) {
      if (key === 'is_active') product.isActive = Boolean(body[key]);
      else if (key === 'name_en' || key === 'description_en') continue;
      else product[key] = body[key];
    }
  }
  if (body.name_en !== undefined) { product.name = body.name_en; product.title = body.name_en; }
  if (body.description_en !== undefined) product.description = body.description_en;
  if (body.stock !== undefined || body.quantity !== undefined || body.stockQuantity !== undefined) {
    const stock = Number(body.stock ?? body.quantity ?? body.stockQuantity ?? 0);
    product.stock = stock; product.quantity = stock; product.stockQuantity = stock;
  }
  if (body.images && !Array.isArray(body.images)) product.images = [body.images];
  if (body.image_url) { product.images = [{ url: body.image_url, resourceType: 'image' }]; product.primaryImage = body.image_url; }
  await product.save();
  return json({ success: true, message: 'Product updated successfully', data: product, product });
}

export async function PUT(request, context) { try { return await update(request, context.params); } catch (error) { return json({ success: false, message: error.message || 'Failed to update product' }, 500); } }
export async function PATCH(request, context) { try { return await update(request, context.params); } catch (error) { return json({ success: false, message: error.message || 'Failed to update product' }, 500); } }

export async function DELETE(request, { params }) {
  try {
    await connectDB();
    const decoded = adminAuth(request);
    if (!decoded) return json({ success: false, message: 'Admin or supplier authentication required' }, 403);
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return json({ success: false, message: 'Invalid product id' }, 400);
    const product = await Product.findByIdAndUpdate(id, { isActive: false, status: 'draft' }, { new: true });
    if (!product) return json({ success: false, message: 'Product not found' }, 404);
    return json({ success: true, message: 'Product deleted successfully', data: product });
  } catch (error) {
    return json({ success: false, message: error.message || 'Failed to delete product' }, 500);
  }
}
