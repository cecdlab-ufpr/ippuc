'use client';

// Cabeçalho comum a todas as páginas: as abas à esquerda e a logo do IPPUC à direita.

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BASE_PATH } from '../lib/dados';

const ABAS: [string, string][] = [
  ['/', 'Início'],
  ['/descritiva/', '01 · Estatística descritiva'],
  ['/indicadores/', '02 · Indicadores econômicos'],
  ['/mapa/', '03 · Mapa interativo'],
  ['/notas/', 'Nota técnica'],
];

export default function Cabecalho() {
  const caminho = usePathname() || '/';
  const norm = caminho.endsWith('/') ? caminho : `${caminho}/`;
  const ativa = (href: string) => (href === '/' ? norm === '/' : norm.startsWith(href));
  return (
    <header className="portal-top">
      <nav className="portal-links" aria-label="Navegação principal">
        {ABAS.map(([href, rotulo]) => (
          <Link key={href} href={href} aria-current={ativa(href) ? 'page' : undefined}>
            {rotulo}
          </Link>
        ))}
      </nav>
      <Link className="portal-brand" href="/" aria-label="IPPUC, Curitiba de Volta ao Centro: página inicial">
        <img src={`${BASE_PATH}/logos/ippuc.svg`} alt="IPPUC" />
      </Link>
    </header>
  );
}
