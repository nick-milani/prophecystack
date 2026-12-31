import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      // Add your redirects here
      // Example: Redirect www to non-www
      // {
      //   source: '/:path*',
      //   has: [
      //     {
      //       type: 'host',
      //       value: 'www.example.com',
      //     },
      //   ],
      //   destination: 'https://example.com/:path*',
      //   permanent: true,
      // },
    ];
  },
};

export default nextConfig;
