import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The app is client-rendered and talks directly to Supabase.
  // Static export lets Cloudflare Workers serve the generated files
  // without running a server function for every page request.
  output: "export"
};

export default nextConfig;
