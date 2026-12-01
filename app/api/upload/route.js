import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import cloudinary from '@/lib/cloudinary';
import { verifyToken } from '@/lib/tokenUtils';

const UPLOAD_DIRECTORY = path.join(process.cwd(), 'public', 'uploads');
const MAX_FILE_SIZE = 10 * 1024 * 1024;

function uploadResponse(request, file, buffer) {
  return mkdir(UPLOAD_DIRECTORY, { recursive: true })
    .then(async () => {
      const extension = path.extname(file.name || '').replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12);
      const filename = `${Date.now()}-${randomUUID()}${extension}`;
      await writeFile(path.join(UPLOAD_DIRECTORY, filename), buffer, { flag: 'wx' });
      const url = new URL(`/uploads/${filename}`, request.url).toString();
      return NextResponse.json({ success: true, url, data: { url, publicId: '', resourceType: 'image', fallback: true } });
    });
}

export async function POST(request) {
  try {
    const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) {
      return NextResponse.json({
        success: false,
        message: 'Authentication required'
      }, { status: 401 });
    }

    const decoded = verifyToken(token);
    if (!decoded || !['admin', 'supplier'].includes(decoded.type)) {
      return NextResponse.json({
        success: false,
        message: decoded ? 'Admin or supplier access required' : 'Invalid authentication'
      }, { status: decoded ? 403 : 401 });
    }

    const formData = await request.formData();
    const file = formData.get('file');
    const folder = formData.get('folder') || 'products';
    const resourceType = formData.get('resourceType') || 'image'; // image or video

    if (!file || typeof file.arrayBuffer !== 'function') {
      return NextResponse.json({ success: false, message: 'Select a file to upload' }, { status: 400 });
    }
    if (file.size === 0) return NextResponse.json({ success: false, message: 'The selected file is empty' }, { status: 400 });
    if (file.size > MAX_FILE_SIZE) return NextResponse.json({ success: false, message: 'File size must be 10 MB or less' }, { status: 413 });
    if (resourceType === 'image' && !file.type.startsWith('image/')) {
      return NextResponse.json({ success: false, message: 'Please upload a valid image file' }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    const cloudinaryConfigured = [process.env.CLOUDINARY_CLOUD_NAME, process.env.CLOUDINARY_API_KEY, process.env.CLOUDINARY_API_SECRET]
      .every(value => value && !/^(your[-_ ]|placeholder|change[-_ ]?me|xxx|<)/i.test(value.trim()));
    if (cloudinaryConfigured) {
      try {
        const result = await new Promise((resolve, reject) => {
          cloudinary.uploader.upload_stream(
            {
              folder: `shilpomarket/${String(folder).replace(/[^a-zA-Z0-9/_-]/g, '') || 'products'}`,
              resource_type: resourceType,
              transformation: resourceType === 'image' ? [
                { width: 1200, height: 1200, crop: 'limit' },
                { quality: 'auto' },
                { fetch_format: 'auto' }
              ] : undefined
            },
            (error, result) => error ? reject(error) : resolve(result)
          ).end(buffer);
        });
        const url = result.secure_url || result.url;
        if (!url) throw new Error('Cloudinary returned no image URL');
        return NextResponse.json({
          success: true,
          url,
          data: { url, publicId: result.public_id, resourceType: result.resource_type, format: result.format, width: result.width, height: result.height }
        });
      } catch (error) {
        console.error('Cloudinary upload failed; saving the image locally:', error);
      }
    }

    return await uploadResponse(request, file, buffer);

  } catch (error) {
    console.error('Upload error:', error);
    return NextResponse.json({
      success: false,
      message: error.message || 'Could not save the uploaded file'
    }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const token = request.headers.get('authorization')?.replace('Bearer ', '');
    if (!token) {
      return NextResponse.json({
        success: false,
        message: 'Authentication required'
      }, { status: 401 });
    }

    const decoded = verifyToken(token);
    if (!decoded || !['admin', 'supplier'].includes(decoded.type)) {
      return NextResponse.json({
        success: false,
        message: decoded ? 'Admin or supplier access required' : 'Invalid authentication'
      }, { status: decoded ? 403 : 401 });
    }

    const { publicId } = await request.json();

    if (!publicId) {
      return NextResponse.json({
        success: false,
        message: 'Public ID is required'
      }, { status: 400 });
    }

    // Delete from Cloudinary
    await cloudinary.uploader.destroy(publicId);

    return NextResponse.json({
      success: true,
      message: 'File deleted successfully'
    }, { status: 200 });

  } catch (error) {
    console.error('Delete error:', error);
    return NextResponse.json({
      success: false,
      message: error.message || 'Failed to delete file'
    }, { status: 500 });
  }
}
