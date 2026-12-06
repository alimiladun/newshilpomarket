import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/database';
import Product from '@/models/Product';
import { verifyToken } from '@/lib/tokenUtils';
import { normalizeProduct, normalizeProductUnit } from '@/lib/productResponse';
import { normalizeProductImages, parseProductBoolean, parseProductNumber, productImageInputs } from '@/lib/productInput';

const json = (body, status = 200) => NextResponse.json(body, {
  status,
  headers: { 'Cache-Control': 'no-store, max-age=0' }
});

export const dynamic = 'force-dynamic';
const adminAuth = request => {
  const decoded = verifyToken(request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || '');
  return decoded?.type === 'admin' || decoded?.type === 'supplier' ? decoded : null;
};

export async function GET(request, { params }) {
  try {
    await connectDB();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return json({ success: false, message: 'Invalid product id' }, 400);
    const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    const decoded = token ? verifyToken(token) : null;
    const isAdmin = decoded?.type === 'admin';
    const visibilityFilter = isAdmin
      ? {}
      : {
          isDeleted: { $ne: true },
          isApproved: { $ne: false },
          isActive: { $ne: false },
          status: { $in: ['active', 'out_of_stock'] }
        };
    const product = await Product.findOne({ _id: id, ...visibilityFilter }).lean();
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
    try {
      product.price = parseProductNumber(body.price ?? body.minPrice ?? body.priceRange.min, 'Price', null);
      if (product.price === null) return json({ success: false, message: 'Price must be a non-negative number' }, 400);
    } catch (error) {
      return json({ success: false, message: error.message }, 400);
    }
  }
  const englishNameFields = ['name', 'nameEn', 'name_en', 'title'];
  if (englishNameFields.some(key => body[key] !== undefined)) {
    const name = String(body.name ?? body.nameEn ?? body.name_en ?? body.title ?? '').trim();
    if (!name) return json({ success: false, message: 'Product name is required' }, 400);
    product.name = name;
    product.title = name;
  }
  if (body.nameBn !== undefined || body.name_bn !== undefined) {
    const nameBn = body.nameBn !== undefined || body.name_bn !== undefined
      ? body.nameBn ?? body.name_bn ?? ''
      : product.nameBn || product.name_bn || '';
    product.nameBn = nameBn;
    product.name_bn = nameBn;
  }
  if (body.description !== undefined || body.descriptionEn !== undefined || body.description_en !== undefined) {
    const description = body.description ?? body.descriptionEn ?? body.description_en ?? '';
    product.description = description;
  }
  if (body.descriptionBn !== undefined || body.description_bn !== undefined) {
    const descriptionBn = body.descriptionBn ?? body.description_bn ?? '';
    product.descriptionBn = descriptionBn;
    product.description_bn = descriptionBn;
  }
  for (const field of ['compareAtPrice', 'discountPrice']) {
    if (body[field] !== undefined) {
      try {
        product[field] = parseProductNumber(body[field], field === 'compareAtPrice' ? 'Compare-at price' : 'Discount price', null);
        if (product[field] === null) {
          return json({ success: false, message: `${field} must be a non-negative number` }, 400);
        }
      } catch (error) {
        return json({ success: false, message: error.message }, 400);
      }
    }
  }
  if (body.category !== undefined) product.category = String(body.category ?? '').trim() || 'Other';
  if (body.subCategory !== undefined) product.subCategory = String(body.subCategory ?? '').trim();
  if (body.sku !== undefined) product.sku = String(body.sku ?? '').trim();
  if (body.specifications !== undefined) product.specifications = body.specifications;
  for (const field of ['moq', 'minOrder']) {
    if (body[field] !== undefined) {
      const value = Number(body[field]);
      if (!Number.isInteger(value) || value < 1) return json({ success: false, message: `${field} must be a positive integer` }, 400);
      product[field] = value;
    }
  }
  if (body.featured !== undefined || body.isFeatured !== undefined) {
    product.featured = parseProductBoolean(body.featured ?? body.isFeatured);
    product.isFeatured = product.featured;
  }
  if (body.isActive !== undefined || body.is_active !== undefined) {
    product.isActive = parseProductBoolean(body.isActive ?? body.is_active);
  }
  if (body.isApproved !== undefined) product.isApproved = parseProductBoolean(body.isApproved);
  if (body.isDeleted !== undefined) product.isDeleted = parseProductBoolean(body.isDeleted);
  if (body.status !== undefined) {
    if (!['active', 'draft', 'out_of_stock'].includes(body.status)) {
      return json({ success: false, message: 'Invalid product status' }, 400);
    }
    product.status = body.status;
  }
  if (body.unit !== undefined) product.unit = normalizeProductUnit(body.unit);
  if (body.stock !== undefined || body.quantity !== undefined || body.stockQuantity !== undefined) {
    let stock;
    try {
      stock = parseProductNumber(body.stock ?? body.quantity ?? body.stockQuantity, 'Stock', null);
      if (stock === null) return json({ success: false, message: 'Stock must be a non-negative number' }, 400);
    } catch (error) {
      return json({ success: false, message: error.message }, 400);
    }
    product.stock = stock; product.quantity = stock; product.stockQuantity = stock;
  }
  const imageInputs = productImageInputs(body);
  if (imageInputs !== undefined) {
    try {
      product.images = normalizeProductImages(imageInputs);
      product.primaryImage = product.images[0]?.url || '';
    } catch (error) {
      return json({ success: false, message: error.message }, 400);
    }
  }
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
