import type { NextConfig } from "next";

// Versión publicada: en Netlify es el commit; el POS abierto la compara para actualizarse solo.
const build = process.env.COMMIT_REF?.slice(0, 12) || `local-${Date.now()}`;

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_BUILD_ID: build },
};

export default nextConfig;
