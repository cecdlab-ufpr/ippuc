'use client';

// Cabeçalho comum a todas as páginas, no padrão do IPPUC: barra verde com o título do painel e as logos
// do IPPUC e da Prefeitura; as abas ficam numa faixa branca logo abaixo.

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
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
  // no celular a faixa das abas rola para o lado: a aba aberta fica sempre à vista
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const n = nav.current, a = n?.querySelector<HTMLElement>('[aria-current]');
    if (n && a) n.scrollLeft = a.offsetLeft - (n.clientWidth - a.offsetWidth) / 2;
  }, [norm]);
  return (
    <header className="portal-top">
      <div className="portal-barra">
        <Link className="portal-titulo" href="/">Curitiba de Volta ao Centro</Link>
        <div className="portal-logos">
          <a href="https://www.ippuc.org.br/" target="_blank" rel="noopener"><img src={`${BASE_PATH}/logos/ippuc-branca.svg`} alt="IPPUC" /></a>
          <a href="https://www.curitiba.pr.gov.br/" target="_blank" rel="noopener"><img src={`${BASE_PATH}/logos/prefeitura-branca.svg`} alt="Prefeitura de Curitiba" /></a>
        </div>
      </div>
      <nav ref={nav} className="portal-links" aria-label="Navegação principal">
        {ABAS.map(([href, rotulo]) => (
          <Link key={href} href={href} aria-current={ativa(href) ? 'page' : undefined}>
            {rotulo}
          </Link>
        ))}
      </nav>
    </header>
  );
}
