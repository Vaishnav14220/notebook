import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: {
    HYPERBROWSER_API_KEY: process.env.HYPERBROWSER_API_KEY,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    OPENAI_SUMMARY_MODEL: process.env.OPENAI_SUMMARY_MODEL,
    VEO3_API_KEY: process.env.VEO3_API_KEY,
    ELEVENLABS_API_KEY: process.env.ELEVENLABS_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
    VEO_MODEL: process.env.VEO_MODEL,
  },
  async headers() {
    // In dev, prefer revalidation (not `no-store`) so large chunks can stay cached and avoid timeouts,
    // while still reducing the chance of stale assets after rebuilds/restarts.
    if (process.env.NODE_ENV !== "development") return [];

    return [
      {
        source: "/_next/static/:path*",
        headers: [{ key: "Cache-Control", value: "no-cache, must-revalidate" }],
      },
    ];
  },
  webpack: (config, { dev, isServer }) => {
    // Some Windows setups can be slow to serve large dev chunks; bump the timeout to avoid ChunkLoadError(timeouts).
    if (dev && !isServer) {
      config.output = config.output || {};
      config.output.chunkLoadTimeout = 300000; // 5 minutes
    }
    return config;
  },
};

export default nextConfig;
