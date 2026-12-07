import type { NextConfig } from 'next';

// Site 100% estático: `npm run build` gera a pasta out/, que pode ir para qualquer hospedagem de arquivos
// (GitHub Pages, servidor da UFPR). BASE_PATH é o subcaminho, se houver (ex.: /painel-ippuc).
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';

const config: NextConfig = {
  output: 'export',
  basePath,
  trailingSlash: true, // nota-tecnica/index.html: abre em qualquer servidor de arquivos, sem precisar do .html
  images: { unoptimized: true },
  reactStrictMode: true,
};

export default config;
