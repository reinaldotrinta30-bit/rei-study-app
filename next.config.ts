import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // output: 'export', <-- DESATIVADO PARA A VERCEL CONSTRUIR A API
  images: { 
    unoptimized: true 
  },
  // trailingSlash: true, <-- DESATIVADO PARA NÃO QUEBRAR A ROTA DO NOB
  allowedDevOrigins: [
    'subarctic-sudoku-cattail.ngrok-free.dev',
    '192.168.100.8',
    '10.0.2.2',
    '10.0.2.2:3000'
  ], 
};

export default nextConfig;
