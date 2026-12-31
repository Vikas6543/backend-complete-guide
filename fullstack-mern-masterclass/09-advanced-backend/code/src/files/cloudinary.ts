import { createHash } from 'node:crypto';

export interface CloudinaryConfig { cloudName: string; apiKey: string; apiSecret: string }
type Params = Record<string, string | number>;

/** Sorted "name=value" pairs, then the secret, then a hash. Valid for one hour. */
export function signParams(params: Params, apiSecret: string, algorithm: 'sha1' | 'sha256' = 'sha256'): string {
  const text = Object.entries(params).map(([name, value]) => `${name}=${value}`).sort().join('&');
  return createHash(algorithm).update(text + apiSecret).digest('hex');
}
/** The browser posts the file with exactly these fields to `url`. Everything we decide is signed. */
export function createImageUpload(config: CloudinaryConfig, publicId: string, now = Date.now()) {
  const params = { allowed_formats: 'jpg,png,webp', folder: 'products', overwrite: 'false', public_id: publicId, timestamp: Math.floor(now / 1000) };
  return { url: `https://api.cloudinary.com/v1_1/${config.cloudName}/image/upload`, fields: { ...params, api_key: config.apiKey, signature: signParams(params, config.apiSecret) } };
}
/** Cloudinary creates sizes when they are first requested, and keeps them on its CDN. */
export const imageUrl = (config: CloudinaryConfig, publicId: string, width: number): string =>
  `https://res.cloudinary.com/${config.cloudName}/image/upload/c_limit,w_${width},f_auto,q_auto/products/${publicId}`;
