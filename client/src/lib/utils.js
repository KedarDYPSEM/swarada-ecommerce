import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * Combines class names with Tailwind merge
 */
export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

/**
 * Formats a number to Indian Rupee (₹) currency format
 * e.g. 14999 -> ₹14,999
 */
export function formatPrice(price) {
  if (price === null || price === undefined) return '₹0';
  const numericPrice = typeof price === 'string' ? parseFloat(price) : price;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(numericPrice);
}

/**
 * Calculates discount percentage
 */
export function calculateDiscount(mrp, sellingPrice) {
  if (!mrp || !sellingPrice || mrp <= sellingPrice) return 0;
  return Math.round(((mrp - sellingPrice) / mrp) * 100);
}

/**
 * Extracts YouTube video ID from any standard YouTube URL
 * Supports watch?v=, youtu.be/, shorts/, embed/, live/
 */
export function getYouTubeVideoId(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  const regExp = /(?:youtube\.com\/(?:watch\?.*v=|embed\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
  const match = trimmed.match(regExp);
  return match ? match[1] : null;
}

/**
 * Builds an autoplaying embed URL for YouTube
 */
export function getYouTubeEmbedUrl(
  url,
  { isBackground = false, autoPlay = true, loop = true, muted = true, controls = true } = {}
) {
  const videoId = getYouTubeVideoId(url);
  if (!videoId) return null;
  const params = new URLSearchParams();
  if (autoPlay) params.set('autoplay', '1');
  if (muted) params.set('mute', '1');
  if (loop) {
    params.set('loop', '1');
    params.set('playlist', videoId);
  }
  params.set('playsinline', '1');
  params.set('rel', '0');
  params.set('modestbranding', '1');
  if (isBackground || !controls) {
    params.set('controls', '0');
    params.set('showinfo', '0');
    params.set('disablekb', '1');
  } else {
    params.set('controls', '1');
  }
  return `https://www.youtube.com/embed/${videoId}?${params.toString()}`;
}

export const DEFAULT_PRODUCT_IMAGE = '/default-product.png';

export function getProductCoverImage(product, fallback = DEFAULT_PRODUCT_IMAGE) {
  if (!product) return fallback;
  const coverUrl =
    product.images?.find((img) => img?.isPrimary && img?.url)?.url ||
    product.images?.find((img) => img?.url)?.url;
  if (coverUrl) return coverUrl;

  const variantUrl = product.variants?.find((v) => v?.imageUrl)?.imageUrl;
  if (variantUrl) return variantUrl;

  return product.primaryImage || product.imageUrl || fallback;
}

export function getProductGalleryImages(product, fallback = DEFAULT_PRODUCT_IMAGE) {
  if (!product) return [fallback];
  const coverUrls = (product.images || []).map((img) => img?.url).filter(Boolean);
  if (coverUrls.length > 0) return coverUrls;

  const variantUrls = [];
  for (const v of product.variants || []) {
    if (v?.imageUrl && !variantUrls.includes(v.imageUrl)) {
      variantUrls.push(v.imageUrl);
    }
  }
  if (variantUrls.length > 0) return variantUrls;

  if (product.primaryImage) return [product.primaryImage];
  if (product.imageUrl) return [product.imageUrl];
  return [fallback];
}
