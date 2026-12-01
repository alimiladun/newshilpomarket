import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/database';
import Product from '@/models/Product';
import { verifyToken } from '@/lib/tokenUtils';
import { normalizeProduct, normalizeProductUnit } from '@/lib/productResponse';

const json = (body, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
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
    const normalized = normalizeProduct(product);
    return json({ success: true, data: normalized, product: normalized });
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
  if (body.price !== undefined || body.minPrice !== undefined || body.priceRange?.min !== undefined) {
    const price = Number(body.price ?? body.minPrice ?? body.priceRange.min);
    if (!Number.isFinite(price) || price < 0) return json({ success: false, message: 'Price must be a non-negative number' }, 400);
    product.price = price;
  }
  const nameFields = ['name', 'nameEn', 'name_en', 'nameBn', 'name_bn', 'title'];
  if (nameFields.some(key => body[key] !== undefined)) {
    const name = body.name || body.nameEn || body.name_en || body.nameBn || body.name_bn || body.title || '';
    const nameBn = body.nameBn !== undefined || body.name_bn !== undefined
      ? body.nameBn ?? body.name_bn ?? ''
      : product.nameBn || product.name_bn || '';
    product.name = name;
    product.title = name;
    product.nameBn = nameBn;
    product.name_bn = nameBn;
  }
  const descriptionFields = ['description', 'descriptionEn', 'description_en', 'descriptionBn', 'description_bn'];
  if (descriptionFields.some(key => body[key] !== undefined)) {
    const description = body.description || body.descriptionEn || body.description_en || body.descriptionBn || body.description_bn || '';
    const descriptionBn = body.descriptionBn !== undefined || body.description_bn !== undefined
      ? body.descriptionBn ?? body.description_bn ?? ''
      : product.descriptionBn || product.description_bn || '';
    product.description = description;
    product.descriptionBn = descriptionBn;
    product.description_bn = descriptionBn;
  }
  const allowed = ['price','discountPrice','compareAtPrice','stock','quantity','stockQuantity','category','subCategory','images','primaryImage','image','sku','moq','minOrder','status','featured','isFeatured','specifications','isActive','is_active'];
  for (const key of allowed) {
    if (body[key] !== undefined) {
      if (key === 'is_active') product.isActive = Boolean(body[key]);
      else product[key] = body[key];
    }
  }
  if (body.unit !== undefined) product.unit = normalizeProductUnit(body.unit);
  if (body.stock !== undefined || body.quantity !== undefined || body.stockQuantity !== undefined) {
    const stock = Number(body.stock ?? body.quantity ?? body.stockQuantity ?? 0);
    if (!Number.isFinite(stock) || stock < 0) return json({ success: false, message: 'Stock must be a non-negative number' }, 400);
    product.stock = stock; product.quantity = stock; product.stockQuantity = stock;
  }
  if (body.images && !Array.isArray(body.images)) product.images = [body.images];
  if (Array.isArray(body.images)) product.images = body.images.map(image => typeof image === 'string' ? { url: image, resourceType: 'image' } : image);
  const image = body.image_url || body.image;
  if (image) { product.images = [{ url: image, resourceType: 'image' }]; product.primaryImage = image; }
  await product.save();
  const normalized = normalizeProduct(product);
  return json({ success: true, message: 'Product updated successfully', data: normalized, product: normalized });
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
    const product = await Product.findByIdAndDelete(id);
    if (!product) return json({ success: false, message: 'Product not found' }, 404);
    return json({ success: true, message: 'Product deleted' });
  } catch (error) {
    return json({ success: false, message: error.message || 'Failed to delete product' }, 500);
  }
}
