'use client';

// Rodapé comum, no padrão do IPPUC: barra verde com a fonte dos dados. Nas páginas de texto (início e
// nota técnica), os créditos e os links vêm logo acima dela.

import { usePathname } from 'next/navigation';
import { REPOSITORIO } from '../lib/dados';

const FONTES: [string, string][] = [
  ['/descritiva', 'IPPUC: alvarás de construção, CVCOs, alvarás comerciais e lotes'],
  ['/indicadores', 'IPPUC: alvarás comerciais'],
  ['/mapa', 'IPPUC: alvarás comerciais, CVCOs e malha territorial'],
];

export default function Rodape() {
  const caminho = usePathname() || '/';
  const daAba = FONTES.find(([p]) => caminho.startsWith(p))?.[1];
  return (
    <footer>
      {!daAba && (
        <div className="portal-creditos">
          <span>Equipe: Edicleia, Gabriela, Lineu, Mateus, Vinicius e Vitor</span>
          <span>
            <a href="https://fujimoto01.github.io/">Vitor Fujimoto</a> ·{' '}
            <a href={REPOSITORIO}>Código</a> ·{' '}
            <a href="https://www.ippuc.org.br/" target="_blank" rel="noopener">IPPUC</a>
          </span>
        </div>
      )}
      <div className="portal-rodape">
        Fonte: {daAba ?? 'IPPUC'}. Desenvolvido por CECD-Lab/UFPR em parceria com o IPPUC
      </div>
    </footer>
  );
}
