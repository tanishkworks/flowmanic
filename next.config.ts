import type { NextConfig } from 'next';

const CDN = process.env.NEXT_PUBLIC_CDN_URL || undefined;

// The database address is known when the site is built. Without it (a local copy), any Supabase project will do.
const db = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : 'https://*.supabase.co';
const GOOGLE = 'https://accounts.google.com';
const RAZORPAY = 'https://*.razorpay.com';

/**
 * What a page may load and talk to. Next.js writes small scripts into the page itself, so 'unsafe-inline' has to stay
 * while pages are cached. A new outside service has to be added here before it works.
 */
const contentSecurityPolicy = Object.entries({
  'default-src': ["'self'", CDN],
  // The PDF reader in the resume checker uses WebAssembly and a worker
  'script-src': ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'", CDN, GOOGLE, RAZORPAY, 'https://plausible.io', process.env.NODE_ENV === 'development' && "'unsafe-eval'"],
  'style-src': ["'self'", "'unsafe-inline'", CDN, GOOGLE],
  'img-src': ["'self'", 'data:', 'blob:', 'https:'],
  'font-src': ["'self'", 'data:', CDN],
  'connect-src': ["'self'", db, db.replace('https:', 'wss:'), CDN, GOOGLE, RAZORPAY, 'https://plausible.io', 'data:', 'blob:', process.env.NODE_ENV === 'development' && 'ws:'],
  'worker-src': ["'self'", 'blob:'],
  'frame-src': [GOOGLE, RAZORPAY],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'", RAZORPAY],
  'frame-ancestors': ["'self'"],
})
  .map(([rule, from]) => `${rule} ${from.filter(Boolean).join(' ')}`)
  .join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
];

const nextConfig: NextConfig = {
  // Self-contained server bundle for Docker (only traced node_modules are copied)
  output: 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,

  // Behind Nginx (which already gzips) set DISABLE_NEXT_COMPRESSION=true
  compress: process.env.DISABLE_NEXT_COMPRESSION !== 'true',

  // CDN: hashed JS/CSS/fonts under /_next/static are served from the CDN host
  assetPrefix: CDN,

  // pg / ioredis stay as real Node modules instead of being bundled
  serverExternalPackages: ['pg', 'ioredis'],

  // Lint is not part of the build (no ESLint dependency shipped); types still are
  eslint: { ignoreDuringBuilds: true },

  images: {
    // Only the old agency site shows a picture through Next's image resizer. Everywhere else its address answers 404.
    unoptimized: process.env.NEXT_PUBLIC_SITE_MODE !== 'agency',
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 60 * 60 * 24 * 30,
    deviceSizes: [640, 828, 1080, 1440, 1920],
    imageSizes: [96, 256, 384],
  },

  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      {
        // Illustrations in /public/art change rarely: cache a week, revalidate in background
        source: '/art/:file*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=86400' }],
      },
      {
        source: '/api/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
      },
    ];
  },
};

export default nextConfig;
