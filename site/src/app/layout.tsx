import type { Metadata, Viewport } from 'next';
import { Anton, Archivo_Black, Roboto_Condensed } from 'next/font/google';
import Cabecalho from '../components/Cabecalho';
import Rodape from '../components/Rodape';
import './globals.css';

// O manual do IPPUC pede a família Helvetica LT Std, que é paga. Estas são as equivalentes livres dos
// três cortes que o navegador não tem: condensado (títulos), ultracomprimido (números) e black (rótulos).
const cond = Roboto_Condensed({ subsets: ['latin'], weight: ['500', '700'], variable: '--fonte-cond' });
const ultra = Anton({ subsets: ['latin'], weight: '400', variable: '--fonte-ultra' });
const negra = Archivo_Black({ subsets: ['latin'], weight: '400', variable: '--fonte-negra' });

export const metadata: Metadata = {
  title: { default: 'Curitiba de Volta ao Centro', template: '%s · Curitiba de Volta ao Centro' },
  description:
    'Painel de monitoramento do programa Curitiba de Volta ao Centro: estatística descritiva, indicadores econômicos e mapa interativo dos alvarás.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${cond.variable} ${ultra.variable} ${negra.variable}`}>
      <body className="cantos-retos flex min-h-screen flex-col bg-fundo font-sans text-texto antialiased">
        <Cabecalho />
        <div className="flex-1">{children}</div>
        <Rodape />
      </body>
    </html>
  );
}
