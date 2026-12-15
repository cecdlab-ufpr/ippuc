import type { Metadata, Viewport } from 'next';
import Cabecalho from '../components/Cabecalho';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Curitiba de Volta ao Centro', template: '%s · Curitiba de Volta ao Centro' },
  description:
    'Painel de monitoramento do programa Curitiba de Volta ao Centro: estatística descritiva, indicadores econômicos e mapa interativo dos alvarás.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="cantos-retos bg-fundo font-sans text-texto antialiased">
        <Cabecalho />
        {children}
      </body>
    </html>
  );
}
