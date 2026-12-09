import type { NextConfig } from 'next';

const config: NextConfig = {
  env: { NEXT_PUBLIC_CACHE_VERSION: crypto.randomUUID() },
};
export default config;
