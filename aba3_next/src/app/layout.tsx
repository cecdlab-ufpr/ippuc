import type { Metadata, Viewport } from 'next';
import { Roboto } from 'next/font/google';
import './globals.css';

const roboto = Roboto({ subsets: ['latin'], weight: ['400', '500', '700'], variable: '--fonte', display: 'swap' });

export const metadata: Metadata = { title: 'Curitiba de Volta ao Centro · Mapa' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={roboto.variable}>
      <body className="cantos-retos bg-fundo font-sans text-texto antialiased">{children}</body>
    </html>
  );
}
