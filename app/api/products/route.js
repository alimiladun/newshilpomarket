import { NextResponse } from 'next/server';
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

export async function GET(request) {
  try {
    await connectDB();
    const { searchParams } = new URL(request.url);
    const q = searchParams.get('q') || searchParams.get('search') || '';
    const category = searchParams.get('category');
    const minPriceParam = searchParams.get('minPrice');
    const maxPriceParam = searchParams.get('maxPrice');
    const minPrice = minPriceParam === null ? null : Number(minPriceParam);
    const maxPrice = maxPriceParam === null ? null : Number(maxPriceParam);
    const sort = searchParams.get('sort') || 'newest';
    const page = Math.max(1, Number(searchParams.get('page')) || 1);
    const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit')) || 20));
    const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    const decoded = token ? verifyToken(token) : null;
    const isAdmin = decoded?.type === 'admin';

    const query = isAdmin
      ? {}
      : {
          $and: [
            { isDeleted: { $ne: true } },
            { isApproved: { $ne: false } },
            { isActive: { $ne: false } },
            { status: { $in: ['active', 'out_of_stock'] } }
          ]
        };
    if (q.trim()) {
      const regex = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$and = [...(query.$and || []), { $or: [{ name: regex }, { title: regex }, { name_bn: regex }, { description: regex }, { category: regex }] }];
    }
    if (category && category !== 'all') query.category = new RegExp(`^${category}$`, 'i');
    if (minPrice !== null && Number.isFinite(minPrice) && minPrice >= 0) query.price = { ...query.price, $gte: minPrice };
    if (maxPrice !== null && Number.isFinite(maxPrice) && maxPrice >= 0) query.price = { ...query.price, $lte: maxPrice };

    let sortQuery = { createdAt: -1 };
    if (sort === 'price_asc' || sort === 'low') sortQuery = { price: 1 };
    if (sort === 'price_desc' || sort === 'high') sortQuery = { price: -1 };

    const [products, total] = await Promise.all([
      Product.find(query)
        .select('_id id name title name_en nameEn nameBn name_bn description description_en descriptionEn descriptionBn description_bn price minPrice priceRange compareAtPrice discountPrice unit stock stockQuantity quantity category images image primaryImage isActive isApproved isDeleted status featured isFeatured createdAt updatedAt')
        .sort(sortQuery)
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Product.countDocuments(query)
    ]);
    const normalizedProducts = products.map(normalizeProduct);
    return NextResponse.json(
      { success: true, data: normalizedProducts, products: normalizedProducts, pagination: { total, page, limit, pages: Math.ceil(total / limit) } },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('GET products:', error);
    return json({ success: false, message: error.message || 'Failed to fetch products' }, 500);
  }
}

export async function POST(request) {
  try {
    await connectDB();
    const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    const decoded = token ? verifyToken(token) : null;
    if (!decoded || (decoded.type !== 'admin' && decoded.type !== 'supplier')) {
      return json({ success: false, message: 'Admin or supplier authentication required' }, 403);
    }
    const body = await request.json();
    const name = String(body.name || body.nameEn || body.name_en || body.title || '').trim();
    const nameBn = body.nameBn || body.name_bn || '';
    const description = body.description || body.descriptionEn || body.description_en || '';
    const descriptionBn = body.descriptionBn || body.description_bn || '';
    const price = parseProductNumber(body.price ?? body.minPrice ?? body.priceRange?.min, 'Price', null);
    if (!name || price === null) return json({ success: false, message: 'A product name and valid price are required' }, 400);
    const images = normalizeProductImages(productImageInputs(body) || []);
    const stock = parseProductNumber(body.stock ?? body.quantity ?? body.stockQuantity, 'Stock', 10);
    const compareAtPrice = parseProductNumber(body.compareAtPrice, 'Compare-at price', 0);
    const discountPrice = parseProductNumber(body.discountPrice, 'Discount price', 0);
    const isActive = parseProductBoolean(body.isActive ?? body.is_active, true);
    const featured = parseProductBoolean(body.featured ?? body.isFeatured);
    const product = await Product.create({
      title: name,
      name,
      nameBn,
      name_bn: nameBn,
      description,
      descriptionBn,
      description_bn: descriptionBn,
      price,
      discountPrice,
      compareAtPrice,
      stock,
      quantity: stock,
      stockQuantity: stock,
      inStock: stock > 0,
      category: String(body.category || 'Other').trim() || 'Other',
      subCategory: body.subCategory || '',
      images,
      primaryImage: images[0]?.url || '',
      sku: body.sku || '',
      unit: normalizeProductUnit(body.unit),
      moq: Number(body.moq || body.minOrder || 1),
      minOrder: Number(body.moq || body.minOrder || 1),
      status: body.status || 'active',
      isActive,
      isApproved: true,
      isDeleted: false,
      featured,
      isFeatured: featured,
      specifications: body.specifications || {}
    });
    const normalized = normalizeProduct(product);
    return json({ success: true, message: 'Product created successfully', data: normalized, product: normalized }, 201);
  } catch (error) {
    if (error instanceof Error && /^(Product images|Price|Stock|Compare-at price|Discount price)/.test(error.message)) {
      return json({ success: false, message: error.message }, 400);
    }
    console.error('POST product:', error);
    return json({ success: false, message: error.message || 'Failed to create product' }, 500);
  }
}
