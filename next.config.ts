import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: "/affiliates", destination: "/partners", permanent: true },
      { source: "/affiliate", destination: "/partners", permanent: true },
    ];
  },
};

export default nextConfig;
