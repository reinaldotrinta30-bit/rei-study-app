import type { NextConfig } from "next";

const isGithubPages = process.env.GITHUB_PAGES === "true";
const basePath = isGithubPages ? (process.env.NEXT_PUBLIC_BASE_PATH || "") : "";

const nextConfig: NextConfig = {
  // Para gerar APK ou EXE localmente, descomente a linha abaixo e volte a comentar depois:
  // output: "export",
  ...(isGithubPages
    ? {
        output: "export",
        basePath,
        assetPrefix: basePath,
        trailingSlash: true,
      }
    : {}),
  images: {
    unoptimized: true,
  },
  allowedDevOrigins: [
    "subarctic-sudoku-cattail.ngrok-free.dev",
    "192.168.100.8",
    "10.0.2.2",
    "10.0.2.2:3000",
  ],
};

export default nextConfig;
