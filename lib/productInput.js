export function productImageInputs(body) {
  const imageFields = ['images', 'imageUrl', 'image_url', 'image', 'primaryImage'];
  const hasImageInput = imageFields.some(field => Object.prototype.hasOwnProperty.call(body, field));
  if (!hasImageInput) return undefined;

  if (Array.isArray(body.images) && body.images.length) return body.images;
  if (body.images && !Array.isArray(body.images)) return [body.images];
  const image = body.imageUrl ?? body.image_url ?? body.image ?? body.primaryImage;
  return image ? [image] : [];
}

export function normalizeProductImages(images) {
  return (images || []).flatMap(image => {
    const url = typeof image === 'string' ? image.trim() : String(image?.url || image?.secure_url || '').trim();
    if (!url) return [];

    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error('Product images must be valid HTTPS URLs');
    }
    if (parsed.protocol !== 'https:' || !parsed.hostname) {
      throw new Error('Product images must be valid HTTPS URLs');
    }

    return [{
      url: parsed.toString(),
      ...(typeof image === 'object' && image?.publicId ? { publicId: image.publicId } : {}),
      resourceType: 'image'
    }];
  });
}

export function parseProductBoolean(value, fallback = false) {
  if (value === undefined || value === null) return fallback;
  return value === true || value === 'true' || value === 1 || value === '1';
}

export function parseProductNumber(value, field, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`${field} must be a non-negative number`);
  }
  return parsed;
}
