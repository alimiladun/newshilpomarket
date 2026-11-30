import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/database';
import Product from '@/models/Product';
import { verifyToken } from '@/lib/tokenUtils';

// GET - Fetch single product by ID
export async function GET(request, { params }) {
  try {
    await connectDB();

    const { id } = await params;
    
    // Select only the fields the detail page actually renders
    const DETAIL_FIELDS =
      'name name_bn description description_bn category price unit minOrder maxOrder inStock stockQuantity images primaryImage supplierName supplier location specifications shipping rating reviewCount isFeatured tags slug createdAt';

    const product = await Product.findById(id)
      .select(DETAIL_FIELDS)
      .populate('supplier', 'companyName email phone profileImage address isVerified isApproved rating')
      .lean();

    if (!product) {
      return NextResponse.json({
        success: false,
        message: 'Product not found'
      }, { status: 404 });
    }

    // Increment view count fire-and-forget (non-blocking)
    Product.findByIdAndUpdate(id, { $inc: { viewCount: 1 } }).exec().catch(err => console.error('View count update error:', err));

    const response = NextResponse.json({
      success: true,
      product
    }, { status: 200 });

    // Cache product detail for 2 min; stale-while-revalidate for 5 min
    response.headers.set('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=300');
    return response;

  } catch (error) {
    console.error('Get product error:', error);
    return NextResponse.json({
      success: false,
      message: error.message || 'Server error',
      error: process.env.NODE_ENV === 'development' ? error.stack : undefined
    }, { status: 500 });
  }
}

// PUT - Update product
export async function PUT(request, { params }) {
  try {
    await connectDB();

    const token = request.headers.get('authorization')?.replace('Bearer ', '');
    const decoded = token ? verifyToken(token) : null;
    const isAdmin = decoded?.type === 'admin' || decoded?.role === 'admin';
    if (!decoded || (!isAdmin && decoded.type !== 'supplier')) {
      return NextResponse.json({
        success: false,
        message: 'Supplier or admin authentication required'
      }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();

    // Verify product belongs to this supplier
    const product = await Product.findById(id);
    if (!product) {
      return NextResponse.json({
        success: false,
        message: 'Product not found'
      }, { status: 404 });
    }

    if (!isAdmin && product.supplier.toString() !== decoded.id) {
      return NextResponse.json({
        success: false,
        message: 'Unauthorized to update this product'
      }, { status: 403 });
    }

    // Prepare update data
    const images = Array.isArray(body.images)
      ? body.images.map(image => typeof image === 'string' ? { url: image, resourceType: 'image' } : image)
      : product.images;
    const stockValue = body.stockQuantity ?? body.stock;
    const updateData = {
      name: body.name ?? product.name,
      name_bn: body.name_bn ?? product.name_bn ?? product.name,
      description: body.description ?? product.description,
      description_bn: body.description_bn ?? product.description_bn ?? product.description,
      category: body.category ?? product.category,
      categoryId: body.categoryId ?? product.categoryId,
      price: body.price === undefined ? product.price : parseFloat(body.price),
      unit: body.unit || product.unit || 'pieces',
      minOrder: body.minOrder === undefined ? product.minOrder : parseInt(body.minOrder),
      maxOrder: body.maxOrder === undefined ? product.maxOrder : parseInt(body.maxOrder),
      stockQuantity: stockValue === undefined ? product.stockQuantity : parseInt(stockValue),
      inStock: body.inStock === undefined
        ? (stockValue === undefined ? product.inStock : parseInt(stockValue) > 0)
        : Boolean(body.inStock),
      isActive: body.isActive ?? body.is_active ?? product.isActive,
      images,
      primaryImage: Object.prototype.hasOwnProperty.call(body, 'primaryImage')
        ? body.primaryImage
        : (images.length > 0 ? images[0].url : product.primaryImage),
      specifications: body.specifications ?? product.specifications,
      tags: body.tags ?? product.tags,
      location: body.location ?? body.origin ?? product.location,
      shipping: {
        ...product.shipping?.toObject?.(),
        ...body.shipping,
        deliveryTime: body.leadTime ? `${body.leadTime} days` : body.shipping?.deliveryTime || product.shipping?.deliveryTime,
        shippingCost: body.shipping?.shippingCost || body.shippingCost || product.shipping?.shippingCost,
        freeShippingThreshold: body.shipping?.freeShippingThreshold ?? body.freeShippingThreshold ?? product.shipping?.freeShippingThreshold,
        international: body.shipping?.international ?? body.internationalShipping ?? product.shipping?.international
      }
    };

    // Update product
    const updatedProduct = await Product.findByIdAndUpdate(
      id,
      { $set: updateData },
      { new: true, runValidators: true }
    );

    console.log('Product updated:', id);

    return NextResponse.json({
      success: true,
      message: 'Product updated successfully',
      product: updatedProduct
    }, { status: 200 });

  } catch (error) {
    console.error('Update product error:', error);
    return NextResponse.json({
      success: false,
      message: error.message || 'Failed to update product'
    }, { status: 500 });
  }
}

// DELETE - Delete product
export async function DELETE(request, { params }) {
  try {
    await connectDB();

    const token = request.headers.get('authorization')?.replace('Bearer ', '');
    const decoded = token ? verifyToken(token) : null;
    const isAdmin = decoded?.type === 'admin' || decoded?.role === 'admin';
    if (!decoded || (!isAdmin && decoded.type !== 'supplier')) {
      return NextResponse.json({
        success: false,
        message: 'Supplier or admin authentication required'
      }, { status: 401 });
    }

    const { id } = await params;

    // Verify product belongs to this supplier
    const product = await Product.findById(id);
    if (!product) {
      return NextResponse.json({
        success: false,
        message: 'Product not found'
      }, { status: 404 });
    }

    if (!isAdmin && product.supplier.toString() !== decoded.id) {
      return NextResponse.json({
        success: false,
        message: 'Unauthorized to delete this product'
      }, { status: 403 });
    }

    // Soft delete - mark as inactive
    await Product.findByIdAndUpdate(id, { isActive: false });

    console.log('Product deleted:', id);

    return NextResponse.json({
      success: true,
      message: 'Product deleted successfully'
    }, { status: 200 });

  } catch (error) {
    console.error('Delete product error:', error);
    return NextResponse.json({
      success: false,
      message: error.message || 'Failed to delete product'
    }, { status: 500 });
  }
}

// PATCH - Quick partial update (e.g. stock toggle, price change)
export async function PATCH(request, { params }) {
  try {
    await connectDB();

    const token = request.headers.get('authorization')?.replace('Bearer ', '');
    const decoded = token ? verifyToken(token) : null;
    const isAdmin = decoded?.type === 'admin' || decoded?.role === 'admin';
    if (!decoded || (!isAdmin && decoded.type !== 'supplier')) {
      return NextResponse.json({
        success: false,
        message: 'Supplier or admin authentication required'
      }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();

    const product = await Product.findById(id);
    if (!product) {
      return NextResponse.json({
        success: false,
        message: 'Product not found'
      }, { status: 404 });
    }

    if (!isAdmin && product.supplier.toString() !== decoded.id) {
      return NextResponse.json({
        success: false,
        message: 'Unauthorized'
      }, { status: 403 });
    }

    // Apply allowed partial updates
    const updates = {};
    if (body.inStock !== undefined) updates.inStock = Boolean(body.inStock);
    if (body.price !== undefined) updates.price = parseFloat(body.price);
    if (body.stockQuantity !== undefined) updates.stockQuantity = parseInt(body.stockQuantity);
    if (body.minOrder !== undefined) updates.minOrder = parseInt(body.minOrder);

    const updated = await Product.findByIdAndUpdate(
      id,
      { $set: updates },
      { new: true }
    );

    return NextResponse.json({
      success: true,
      message: 'Product updated successfully',
      product: updated
    }, { status: 200 });

  } catch (error) {
    console.error('Patch product error:', error);
    return NextResponse.json({
      success: false,
      message: error.message || 'Failed to update product'
    }, { status: 500 });
  }
}
