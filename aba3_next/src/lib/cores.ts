// Cores do painel (as mesmas do app.py em Dash)
export const COR_TITULO = '#1f2528';
export const COR_VERDE = '#008a4f';
export const COR_VERDE_ESCURO = '#00593a';
export const COR_VERDE_CLARO = '#c9e5d4';
export const COR_VERDE_TEXTO = '#3d7a5a';
export const COR_SERC = '#1b5e9e';
export const COR_UIP = '#d35400';

// contorno de cada subsetor do SERC no mapa (fora da escala amarelo–vermelho do calor)
export const CORES_SUBSETOR: Record<string, string> = {
  'Setor Histórico de Baixa Emissão': '#6a1b9a',
  'Setor de Baixa Emissão': '#c2185b',
  'Setor de Transição 01': '#00838f',
  'Setor de Transição 02': '#3949ab',
  'Setor de Transição 03': '#6d4c41',
  'Setor de Transição 04': '#546e7a',
  'Setor Rodoferroviária': '#2e7d32',
};

export function rgba(cor: string, alfa: number) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${alfa})`;
}
