import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Los drivers de Postgres se cargan desde node_modules en la función de Netlify.
  serverExternalPackages: ["@netlify/database", "@neondatabase/serverless", "pg", "ws"],
};

export default nextConfig;
