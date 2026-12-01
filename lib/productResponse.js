function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export function normalizeProductUnit(value) {
  const unit = text(value);
  return unit && !/^\d+(?:\.\d+)?$/.test(unit) ? unit : 'piece';
}

function numericValue(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function imageUrl(value) {
  const candidate = typeof value === 'string'
    ? value.trim()
    : text(value?.url || value?.secure_url);
  const localUpload = candidate.match(/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(\/uploads\/[^?#]*)/i);
  if (localUpload) return localUpload[1];
  return /^(https?:\/\/|\/|data:image\/)/i.test(candidate) ? candidate : '';
}

function imageUrls(product) {
  const candidates = [
    ...(Array.isArray(product.images) ? product.images : []),
    product.image,
    product.primaryImage
  ];
  return [...new Set(candidates.map(imageUrl).filter(Boolean))];
}

export function normalizeProduct(product) {
  const source = product?.toObject ? product.toObject() : product || {};
  const id = String(source._id ?? source.id ?? '');
  const name = text(source.name) || text(source.nameEn) || text(source.title) || text(source.name_en) || text(source.nameBn) || text(source.name_bn) || 'Untitled product';
  const nameBn = text(source.nameBn) || text(source.name_bn);
  const description = text(source.description) || text(source.descriptionEn) || text(source.description_en) || text(source.descriptionBn) || text(source.description_bn);
  const descriptionBn = text(source.descriptionBn) || text(source.description_bn);
  const priceCandidates = [
    numericValue(source.price),
    numericValue(source.minPrice),
    numericValue(source.priceRange?.min),
    numericValue(Array.isArray(source.priceRange) ? source.priceRange[0] : null)
  ].filter(value => value !== null);
  const price = priceCandidates.find(value => value > 0) ?? priceCandidates[0] ?? 0;
  const compareAtPrice = numericValue(source.compareAtPrice) ?? numericValue(source.discountPrice);
  const discountPrice = numericValue(source.discountPrice) ?? numericValue(source.compareAtPrice);
  const stock = numericValue(source.stock) ?? numericValue(source.stockQuantity) ?? numericValue(source.quantity) ?? 0;
  const isActive = typeof source.isActive === 'boolean'
    ? source.isActive
    : typeof source.is_active === 'boolean'
      ? source.is_active
      : source.status !== 'draft';
  const images = imageUrls(source);

  return {
    ...source,
    id,
    _id: id,
    name,
    title: name,
    name_en: text(source.name_en) || name,
    nameBn,
    name_bn: nameBn,
    description,
    description_en: text(source.descriptionEn) || text(source.description_en) || description,
    descriptionBn,
    description_bn: descriptionBn,
    price,
    ...(compareAtPrice === null ? {} : { compareAtPrice }),
    ...(discountPrice === null ? {} : { discountPrice }),
    unit: normalizeProductUnit(source.unit),
    stock,
    quantity: stock,
    category: text(source.category) || 'Other',
    isActive,
    is_active: isActive,
    images,
    primaryImage: imageUrl(source.primaryImage) || images[0] || '',
    image: imageUrl(source.image) || images[0] || ''
  };
}
