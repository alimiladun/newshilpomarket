import { NextResponse } from 'next/server';
import cloudinary from '@/lib/cloudinary';
import { verifyToken } from '@/lib/tokenUtils';

const MAX_FILE_SIZE = 10 * 1024 * 1024;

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

    if (request.headers.get('content-type')?.includes('application/json')) {
      const { url } = await request.json();
      let parsedUrl;
      try {
        parsedUrl = new URL(typeof url === 'string' ? url.trim() : '');
      } catch {
        return NextResponse.json({ success: false, message: 'A valid HTTPS image URL is required' }, { status: 400 });
      }
      if (parsedUrl.protocol !== 'https:' || !parsedUrl.hostname) {
        return NextResponse.json({ success: false, message: 'A valid HTTPS image URL is required' }, { status: 400 });
      }
      return NextResponse.json({ success: true, url: parsedUrl.toString() });
    }

    const formData = await request.formData();
    const file = formData.get('file');

    if (!file || typeof file.arrayBuffer !== 'function') {
      return NextResponse.json({ success: false, message: 'Select a file to upload' }, { status: 400 });
    }
    if (file.size === 0) return NextResponse.json({ success: false, message: 'The selected file is empty' }, { status: 400 });
    if (file.size > MAX_FILE_SIZE) return NextResponse.json({ success: false, message: 'File size must be 10 MB or less' }, { status: 413 });
    if (!file.type.startsWith('image/')) {
      return NextResponse.json({ success: false, message: 'Please upload a valid image file' }, { status: 400 });
    }

    const credentials = [
      process.env.CLOUDINARY_CLOUD_NAME,
      process.env.CLOUDINARY_API_KEY,
      process.env.CLOUDINARY_API_SECRET
    ];
    if (credentials.some(value => !value?.trim())) {
      return NextResponse.json({
        success: false,
        message: 'Cloudinary credentials are not configured'
      }, { status: 500 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await new Promise((resolve, reject) => {
      cloudinary.uploader.upload_stream(
        { folder: 'shilpomarket', resource_type: 'auto' },
        (error, uploadResult) => error ? reject(error) : resolve(uploadResult)
      ).end(buffer);
    });
    const url = result?.secure_url;
    if (typeof url !== 'string' || !url.startsWith('https://')) {
      throw new Error('Cloudinary did not return a secure HTTPS URL');
    }
    return NextResponse.json({
      success: true,
      url,
      secure_url: url,
      data: { url, secure_url: url, publicId: result.public_id, resourceType: result.resource_type, format: result.format, width: result.width, height: result.height }
    });

  } catch (error) {
    console.error('Upload error:', error);
    const message = error instanceof Error
      ? error.message
      : error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
        ? error.message
        : String(error);
    return NextResponse.json({
      success: false,
      message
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
