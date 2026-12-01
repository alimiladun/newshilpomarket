import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/database';
import Product from '@/models/Product';
import { verifyToken } from '@/lib/tokenUtils';
import { normalizeProduct, normalizeProductUnit } from '@/lib/productResponse';

const json = (body, status = 200) => NextResponse.json(body, { status });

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
      : { $or: [{ isActive: true }, { status: { $in: ['active', 'out_of_stock'] } }] };
    if (q.trim()) {
      const regex = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$and = [{ $or: [{ name: regex }, { title: regex }, { name_bn: regex }, { description: regex }, { category: regex }] }];
    }
    if (category && category !== 'all') query.category = new RegExp(`^${category}$`, 'i');
    if (minPrice !== null && Number.isFinite(minPrice) && minPrice >= 0) query.price = { ...query.price, $gte: minPrice };
    if (maxPrice !== null && Number.isFinite(maxPrice) && maxPrice >= 0) query.price = { ...query.price, $lte: maxPrice };

    let sortQuery = { createdAt: -1 };
    if (sort === 'price_asc' || sort === 'low') sortQuery = { price: 1 };
    if (sort === 'price_desc' || sort === 'high') sortQuery = { price: -1 };

    const [products, total] = await Promise.all([
      Product.find(query)
        .select('_id id name title name_en nameEn nameBn name_bn description description_en descriptionEn descriptionBn description_bn price minPrice priceRange compareAtPrice discountPrice unit stock stockQuantity quantity category images image primaryImage isActive status featured isFeatured createdAt updatedAt')
        .sort(sortQuery)
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Product.countDocuments(query)
    ]);
    const normalizedProducts = products.map(normalizeProduct);
    const cacheControl = isAdmin
      ? 'no-store'
      : 'public, s-maxage=30, stale-while-revalidate=60';
    return NextResponse.json(
      { success: true, data: normalizedProducts, products: normalizedProducts, pagination: { total, page, limit, pages: Math.ceil(total / limit) } },
      { headers: { 'Cache-Control': cacheControl } }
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
    const name = body.name || body.nameEn || body.name_en || body.nameBn || body.name_bn || body.title;
    const nameBn = body.nameBn || body.name_bn || '';
    const description = body.description || body.descriptionEn || body.description_en || body.descriptionBn || body.description_bn || '';
    const descriptionBn = body.descriptionBn || body.description_bn || '';
    const price = Number(body.price ?? body.minPrice ?? body.priceRange?.min);
    if (!name || !Number.isFinite(price) || price < 0) return json({ success: false, message: 'A product name and valid price are required' }, 400);
    const rawImages = Array.isArray(body.images)
      ? body.images
      : (body.imageUrl || body.image_url || body.image ? [body.imageUrl || body.image_url || body.image] : []);
    const images = rawImages.map(image => typeof image === 'string' ? { url: image, resourceType: 'image' } : image);
    const stock = Number(body.stock ?? body.quantity ?? body.stockQuantity ?? 0);
    if (!Number.isFinite(stock) || stock < 0) return json({ success: false, message: 'Stock must be a non-negative number' }, 400);
    const product = await Product.create({
      title: name,
      name,
      nameBn,
      name_bn: nameBn,
      description,
      descriptionBn,
      description_bn: descriptionBn,
      price,
      discountPrice: Number(body.discountPrice || body.compareAtPrice || 0),
      compareAtPrice: Number(body.compareAtPrice || body.discountPrice || 0),
      stock,
      quantity: stock,
      stockQuantity: stock,
      inStock: stock > 0,
      category: body.category || 'Other',
      subCategory: body.subCategory || '',
      images,
      primaryImage: body.primaryImage || images[0]?.url || images[0] || '',
      sku: body.sku || '',
      unit: normalizeProductUnit(body.unit),
      moq: Number(body.moq || body.minOrder || 1),
      minOrder: Number(body.moq || body.minOrder || 1),
      status: body.status || (stock > 0 ? 'active' : 'out_of_stock'),
      isActive: body.isActive ?? body.is_active ?? (stock > 0),
      featured: Boolean(body.featured ?? body.isFeatured),
      isFeatured: Boolean(body.featured ?? body.isFeatured),
      specifications: body.specifications || {}
    });
    const normalized = normalizeProduct(product);
    return json({ success: true, message: 'Product created successfully', data: normalized, product: normalized }, 201);
  } catch (error) {
    console.error('POST product:', error);
    return json({ success: false, message: error.message || 'Failed to create product' }, 500);
  }
}
