import type { NextConfig } from 'next';
import { networkInterfaces } from 'node:os';

// LAN addresses of this machine, so a phone on the same Wi-Fi can use `npm run dev:phone`
const lanHosts = Object.values(networkInterfaces())
  .flat()
  .filter((n) => n && n.family === 'IPv4' && !n.internal)
  .map((n) => n!.address);

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  // LAN IPs for phone testing, plus Cloudflare quick-tunnel URLs
  allowedDevOrigins: [...lanHosts, '*.trycloudflare.com'],
  async rewrites() {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!supabaseUrl) return [];
    // Proxy Storage through the app so photo URLs work from any device (see toAppStorageUrl)
    return [{ source: '/storage/v1/:path*', destination: `${supabaseUrl}/storage/v1/:path*` }];
  },
};

export default nextConfig;
