function text(value) {
  return typeof value === 'string' ? value.trim() : '';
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
  const name = text(source.name) || text(source.title) || text(source.name_en) || 'Untitled product';
  const description = text(source.description) || text(source.description_en) || text(source.description_bn);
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
  const images = imageUrls(source);

  return {
    ...source,
    id,
    _id: id,
    name,
    title: name,
    name_en: text(source.name_en) || name,
    description,
    description_en: text(source.description_en) || description,
    price,
    ...(compareAtPrice === null ? {} : { compareAtPrice }),
    ...(discountPrice === null ? {} : { discountPrice }),
    unit: text(source.unit) || 'piece',
    stock,
    quantity: stock,
    category: text(source.category) || 'Other',
    images,
    primaryImage: imageUrl(source.primaryImage) || images[0] || '',
    image: imageUrl(source.image) || images[0] || ''
  };
}
