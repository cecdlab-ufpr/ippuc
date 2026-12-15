// Cores de conteúdo do painel, tiradas das escalas do manual do IPPUC (página 03): roxo, laranja, ciano e
// verde. As do manual que entram juntas num gráfico foram escolhidas para também se distinguirem por
// daltônicos (por isso o verde não aparece ao lado do laranja).
export const ROXO = '#64449b';
export const LARANJA = '#f58323';
export const CIANO = '#00a1a6';
export const CIANO_CLARO = '#6ccce0';
export const VERDE = '#06a74c';
export const PRETO = '#231f20';

export const COR_TITULO = PRETO;
export const COR_SERC = ROXO;
export const COR_RESTO = LARANJA;
export const COR_CURITIBA = CIANO;
export const COR_UIP = '#dc7526';

/** Cor de cada área nos gráficos da Aba 2. */
export const CORES_AREA: Record<string, string> = {
  Curitiba: COR_CURITIBA, SERC: COR_SERC, 'Curitiba (sem SERC)': COR_RESTO,
};

// contorno de cada subsetor do SERC no mapa (fora da escala amarelo–vermelho do calor); são mais
// categorias do que a paleta do manual comporta, por isso há cores fora dela
export const CORES_SUBSETOR: Record<string, string> = {
  'Setor Histórico de Baixa Emissão': '#72bf44',
  'Setor de Baixa Emissão': '#c2185b',
  'Setor de Transição 01': '#00a1a6',
  'Setor de Transição 02': '#3949ab',
  'Setor de Transição 03': '#6d4c41',
  'Setor de Transição 04': '#546e7a',
  'Setor Rodoferroviária': '#2e7d32',
};

export function rgba(cor: string, alfa: number) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${alfa})`;
}
