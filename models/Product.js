import mongoose from 'mongoose';

const productSchema = new mongoose.Schema({
  // Basic Information
  name: {
    type: String,
    required: [true, 'Product name is required'],
    trim: true,
    maxlength: [200, 'Product name cannot exceed 200 characters']
  },
  name_bn: {
    type: String,
    trim: true,
    maxlength: [200, 'Product name cannot exceed 200 characters']
  },
  description: {
    type: String,
    required: false,
    default: 'উচ্চমানের পাইকারি কাঁচামাল। সরাসরি প্রস্তুতকারক ও মিল থেকে সরবরাহ। | High quality wholesale raw materials.',
    trim: true,
    maxlength: [5000, 'Description cannot exceed 5000 characters']
  },
  description_bn: {
    type: String,
    trim: true,
    maxlength: [5000, 'Description cannot exceed 5000 characters']
  },
  
  // Pricing
  price: {
    type: Number,
    required: [true, 'Price is required'],
    min: [0, 'Price cannot be negative']
  },
  unit: {
    type: String,
    required: [true, 'Unit is required'],
    default: 'tons',
    enum: [
      'kg', 'tons', 'ton', 'pieces', 'piece', 'meters', 'meter',
      'liters', 'liter', 'units', 'boxes', 'box', 'pallets',
      'mon', 'bag', 'bags', 'cft', 'sqft', 'bundle', 'bundles', 'feet', 'foot', 'thak', 'drum'
    ]
  },
  
  // Order Limits
  minOrder: {
    type: Number,
    required: [true, 'Minimum order quantity is required'],
    min: [0, 'Minimum order cannot be negative']
  },
  maxOrder: {
    type: Number,
    default: 10000
  },
  
  // Stock Management
  inStock: {
    type: Boolean,
    default: true
  },
  stockQuantity: {
    type: Number,
    default: 0,
    min: [0, 'Stock quantity cannot be negative']
  },
  
  // Category
  category: {
    type: String,
    required: [true, 'Category is required'],
    trim: true
  },
  categoryId: {
    type: Number,
    required: [true, 'Category ID is required']
  },
  
  // Images and Videos
  images: [{
    url: {
      type: String,
      required: true
    },
    publicId: {
      type: String
    },
    resourceType: {
      type: String,
      enum: ['image', 'video'],
      default: 'image'
    }
  }],
  
  // Primary image for thumbnails
  primaryImage: {
    type: String
  },
  
  // Supplier Information
  supplier: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Supplier',
    required: [true, 'Supplier is required']
  },
  supplierName: {
    type: String,
    required: true
  },
  
  // Location
  location: {
    type: String,
    trim: true
  },
  
  // Specifications (flexible key-value pairs)
  specifications: {
    type: Map,
    of: String,
    default: {}
  },
  
  // Shipping Information
  shipping: {
    deliveryTime: {
      type: String,
      default: '7-14 business days'
    },
    shippingCost: {
      type: String,
      default: 'Calculated at checkout'
    },
    freeShippingThreshold: {
      type: Number,
      default: 0
    },
    international: {
      type: Boolean,
      default: false
    }
  },
  
  // Ratings and Reviews
  rating: {
    type: Number,
    default: 0,
    min: [0, 'Rating cannot be less than 0'],
    max: [5, 'Rating cannot be more than 5']
  },
  reviewCount: {
    type: Number,
    default: 0
  },
  
  // Product Status
  isActive: {
    type: Boolean,
    default: true
  },
  isFeatured: {
    type: Boolean,
    default: false
  },
  
  // Analytics
  viewCount: {
    type: Number,
    default: 0
  },
  orderCount: {
    type: Number,
    default: 0
  },
  
  // Additional Fields
  tags: [{
    type: String,
    trim: true
  }],
  
  // SEO
  slug: {
    type: String,
    unique: true,
    sparse: true
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Compound indexes for the most common query patterns
productSchema.index({ isActive: 1, createdAt: -1 });                          // Default "all active" list
productSchema.index({ isActive: 1, isFeatured: 1, createdAt: -1 });           // Featured products
productSchema.index({ isActive: 1, inStock: 1, createdAt: -1 });              // In-stock filter
productSchema.index({ isActive: 1, category: 1, createdAt: -1 });             // Category list (default sort)
productSchema.index({ isActive: 1, category: 1, price: 1 });                  // Category + price filter/sort
productSchema.index({ isActive: 1, category: 1, rating: -1 });                // Category + rating sort
productSchema.index({ isActive: 1, category: 1, inStock: 1, price: 1 });      // Category + inStock + price (most common filtered query)
productSchema.index({ supplier: 1, isActive: 1, createdAt: -1 });             // Supplier's product list

// Text search index — name weighted 10x, tags 5x, description 1x
productSchema.index({ name: 'text', description: 'text', tags: 'text' }, {
  weights: { name: 10, tags: 5, description: 1 }
});

// Supporting indexes
productSchema.index({ isActive: 1, price: 1 });       // Price sort without category filter
productSchema.index({ isActive: 1, rating: -1 });      // Rating sort without category filter

// Generate slug before saving
productSchema.pre('save', function(next) {
  if (this.isModified('name') && !this.slug) {
    this.slug = this.name
      .toLowerCase()
      .replace(/[^\w\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .trim();
    
    // Add ID to ensure uniqueness
    if (this._id) {
      this.slug = `${this.slug}-${this._id.toString().slice(-6)}`;
    }
  }
  next();
});

// Method to increment view count
productSchema.methods.incrementViewCount = async function() {
  this.viewCount += 1;
  await this.save();
};

// Method to update stock after order
productSchema.methods.updateStock = async function(quantity) {
  if (this.stockQuantity >= quantity) {
    this.stockQuantity -= quantity;
    this.orderCount += 1;
    if (this.stockQuantity === 0) {
      this.inStock = false;
    }
    await this.save();
    return true;
  }
  return false;
};

if (process.env.NODE_ENV === 'development' && mongoose.models.Product) {
  delete mongoose.models.Product;
}

const Product = mongoose.models.Product || mongoose.model('Product', productSchema);

export default Product;
