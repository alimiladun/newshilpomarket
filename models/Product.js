import mongoose from 'mongoose';

const imageSchema = new mongoose.Schema({
  url: { type: String, required: true },
  publicId: String,
  resourceType: { type: String, enum: ['image', 'video'], default: 'image' }
}, { _id: false });

const productSchema = new mongoose.Schema({
  title: { type: String, trim: true, maxlength: 200 },
  name: { type: String, trim: true, maxlength: 200 },
  nameBn: { type: String, trim: true, maxlength: 200, default: '' },
  name_bn: { type: String, trim: true, maxlength: 200 },
  description: { type: String, trim: true, maxlength: 5000, default: '' },
  descriptionBn: { type: String, trim: true, maxlength: 5000, default: '' },
  description_bn: { type: String, trim: true, maxlength: 5000, default: '' },
  price: { type: Number, required: true, min: 0 },
  discountPrice: { type: Number, min: 0, default: 0 },
  compareAtPrice: { type: Number, min: 0, default: 0 },
  stock: { type: Number, default: 0, min: 0 },
  quantity: { type: Number, default: 0, min: 0 },
  stockQuantity: { type: Number, default: 0, min: 0 },
  inStock: { type: Boolean, default: true },
  category: { type: String, trim: true, default: 'Other' },
  subCategory: { type: String, trim: true, default: '' },
  categoryId: { type: Number, default: 10 },
  images: { type: [mongoose.Schema.Types.Mixed], default: [] },
  primaryImage: String,
  sku: { type: String, trim: true, default: '' },
  unit: {
    type: String,
    trim: true,
    default: 'piece',
    set: value => {
      const unit = typeof value === 'string' ? value.trim() : '';
      return unit && !/^\d+(?:\.\d+)?$/.test(unit) ? unit : 'piece';
    }
  },
  moq: { type: Number, default: 1, min: 1 },
  minOrder: { type: Number, default: 1, min: 1 },
  maxOrder: { type: Number, default: 10000, min: 1 },
  status: { type: String, enum: ['active', 'draft', 'out_of_stock'], default: 'active' },
  isActive: { type: Boolean, default: true },
  isApproved: { type: Boolean, default: true },
  isDeleted: { type: Boolean, default: false },
  featured: { type: Boolean, default: false },
  isFeatured: { type: Boolean, default: false },
  specifications: { type: mongoose.Schema.Types.Mixed, default: {} },
  supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', required: false },
  supplierName: { type: String, default: 'ShilpoMarket Admin' },
  location: { type: String, default: '' },
  shipping: { type: mongoose.Schema.Types.Mixed, default: {} },
  tags: [String],
  rating: { type: Number, default: 0, min: 0, max: 5 },
  reviewCount: { type: Number, default: 0 },
  viewCount: { type: Number, default: 0 },
  orderCount: { type: Number, default: 0 },
  slug: { type: String, unique: true, sparse: true }
}, { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } });

productSchema.index({ isActive: 1, createdAt: -1 });
productSchema.index({ category: 1, price: 1 });
productSchema.index({ category: 1 });
productSchema.index({ createdAt: -1 });
productSchema.index({ price: 1 });

productSchema.pre('validate', function(next) {
  if (!this.name && this.title) this.name = this.title;
  if (!this.title && this.name) this.title = this.name;
  this.nameBn = this.nameBn || this.name_bn || '';
  this.name_bn = this.nameBn;
  this.descriptionBn = this.descriptionBn || this.description_bn || '';
  this.description_bn = this.descriptionBn;
  if (!this.stock && this.stockQuantity) this.stock = this.stockQuantity;
  if (!this.quantity && this.stockQuantity) this.quantity = this.stockQuantity;
  if (!this.stockQuantity && (this.stock || this.quantity)) this.stockQuantity = this.stock || this.quantity;
  if (!this.slug && this.name) {
    const base = this.name.toLowerCase().replace(/[^\w\s-]/g, '').replace(/\s+/g, '-').trim();
    this.slug = `${base}-${this._id ? this._id.toString().slice(-6) : Date.now().toString().slice(-6)}`;
  }
  next();
});

productSchema.pre('save', function(next) {
  this.stock = Math.max(0, Number(this.stock || this.quantity || this.stockQuantity || 0));
  this.stockQuantity = this.stock;
  this.quantity = this.stock;
  this.inStock = this.stock > 0;
  const explicitlyInactive = this.isActive === false || this.status === 'draft';
  this.status = explicitlyInactive ? 'draft' : (this.stock > 0 ? 'active' : 'out_of_stock');
  this.isActive = !explicitlyInactive;
  this.isFeatured = this.featured;
  next();
});

if (process.env.NODE_ENV === 'development' && mongoose.models.Product) {
  delete mongoose.models.Product;
}

export default mongoose.models.Product || mongoose.model('Product', productSchema);
