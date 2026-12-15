import type { Config } from 'tailwindcss';

// Cores e fontes do "Padrão gráfico para desenvolvimento de dashboards" do IPPUC (ver README)
export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        destaque: '#00a859', // barras superior e inferior, título do mapa, números, botões
        borda: '#bdbfc1', // molduras e detalhe da barra dos títulos
        critico: '#ed3237',
        atencao: '#ffcc29',
        informacao: '#00afef',
        ciano: '#00a1a6',
        escuro: '#231f20', // preto dos títulos e textos do manual
        texto: '#231f20',
        tinta: '#3a3a3c',
        suave: '#727376',
        linha: '#dcddde',
        'destaque-claro': '#e6f4ec',
        'destaque-borda': '#b9dcc8',
        fundo: '#ffffff',
      },
      // Helvetica LT Std, se instalada; senão, equivalentes livres (carregadas em app/layout.tsx)
      fontFamily: {
        sans: ['"Helvetica LT Std"', '"Helvetica Neue"', 'Helvetica', 'Arial', 'sans-serif'],
        cond: ['"Helvetica LT Std Cond"', 'var(--fonte-cond)', '"Arial Narrow"', 'sans-serif'],
        ultra: ['"Helvetica LT Std Ultra Compressed"', 'var(--fonte-ultra)', 'Impact', 'sans-serif'],
        negra: ['"Helvetica LT Std Black"', 'var(--fonte-negra)', '"Arial Black"', 'sans-serif'],
      },
      screens: { desk: '861px' },
    },
  },
  plugins: [],
} satisfies Config;
