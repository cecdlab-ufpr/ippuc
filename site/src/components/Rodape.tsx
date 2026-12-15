// Rodapé das páginas de texto (início e notas): créditos e links.

import { REPOSITORIO } from '../lib/dados';

export default function Rodape() {
  return (
    <footer className="portal-footer">
      <span>
        Projeto do CECD-Lab/UFPR em parceria com o IPPUC · Equipe: Edicleia, Gabriela, Lineu, Mateus, Vinicius e Vitor ·
        Dados: IPPUC
      </span>
      <span>
        <a href="https://fujimoto01.github.io/">Vitor Fujimoto</a> ·{' '}
        <a href={REPOSITORIO}>Código</a> ·{' '}
        <a href="https://www.ippuc.org.br/" target="_blank" rel="noopener">IPPUC</a>
      </span>
    </footer>
  );
}
