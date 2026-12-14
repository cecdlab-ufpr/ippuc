import type { Metadata, Viewport } from 'next';
import './globals.css';



export const metadata: Metadata = { title: 'Curitiba de Volta ao Centro · Mapa' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" >
      <head><link rel="stylesheet" href="/institucional/portal.css"/></head>
      <body className="cantos-retos bg-fundo font-sans text-texto antialiased"><header className="portal-top"><a className="portal-brand" href="/"><img src="/institucional/ippuc.svg" alt="IPPUC"/><span>Curitiba de Volta ao Centro</span></a><nav className="portal-links" aria-label="Navegação principal"><a href="/">Início</a><a href="/descritiva/">01 · Estatística descritiva</a><a href="/indicadores/">02 · Indicadores econômicos</a><a href="/mapa/" aria-current="page">03 · Mapa interativo</a><a href="/notas/">Notas técnicas</a></nav></header>{children}</body>
    </html>
  );
}
