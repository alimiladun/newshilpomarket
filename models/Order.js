import mongoose from 'mongoose';

const orderItemSchema = new mongoose.Schema({
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  title: { type: String, required: true },
  price: { type: Number, required: true, min: 0 },
  quantity: { type: Number, required: true, min: 1 },
  image: { type: String, default: '' }
}, { _id: false });

const orderSchema = new mongoose.Schema({
  orderNumber: { type: String, required: true, unique: true },
  buyerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Buyer', required: false },
  buyer: { type: mongoose.Schema.Types.ObjectId, ref: 'Buyer', required: false },
  buyerModel: { type: String, enum: ['Buyer', 'Supplier'], default: 'Buyer' },
  customerInfo: {
    name: { type: String, required: true },
    email: { type: String, default: '' },
    phone: { type: String, required: true },
    address: { type: String, required: true },
    city: { type: String, default: '' },
    postalCode: { type: String, default: '' }
  },
  items: { type: [orderItemSchema], required: true, validate: v => v.length > 0 },
  subtotal: { type: Number, required: true, min: 0 },
  shippingFee: { type: Number, default: 0, min: 0 },
  discount: { type: Number, default: 0, min: 0 },
  totalAmount: { type: Number, required: true, min: 0 },
  paymentMethod: { type: String, enum: ['cod', 'cash_on_delivery', 'bkash', 'nagad', 'card', 'bank_transfer'], default: 'cod' },
  paymentStatus: { type: String, enum: ['pending', 'processing', 'paid', 'completed', 'failed', 'refunded'], default: 'pending' },
  orderStatus: { type: String, enum: ['pending', 'confirmed', 'processing', 'shipped', 'shipping', 'delivered', 'cancelled', 'rejected'], default: 'pending' },
  trackingNumber: String,
  deliveryAddress: String,
  billingAddress: String,
  contactPhone: String,
  shippingCost: { type: Number, default: 0 },
  quantity: Number,
  unitPrice: Number,
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
  productSnapshot: mongoose.Schema.Types.Mixed,
  supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier' },
  paymentDetails: mongoose.Schema.Types.Mixed,
  specialRequirements: { type: String, default: '' },
  buyerNotes: String,
  adminNotes: String,
  confirmedAt: Date,
  shippedAt: Date,
  deliveredAt: Date,
  cancelledAt: Date
}, { timestamps: true });

orderSchema.index({ buyer: 1, createdAt: -1 });
orderSchema.index({ buyerId: 1, createdAt: -1 });
orderSchema.index({ orderStatus: 1, createdAt: -1 });
orderSchema.index({ createdAt: -1 });

export default mongoose.models.Order || mongoose.model('Order', orderSchema);
