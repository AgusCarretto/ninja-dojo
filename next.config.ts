import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Permite abrir `next dev` desde el celular por la IP de la red local
  // (sin esto Next bloquea los JS de desarrollo y la página no hidrata).
  allowedDevOrigins: ['192.168.1.*'],
};

export default nextConfig;
