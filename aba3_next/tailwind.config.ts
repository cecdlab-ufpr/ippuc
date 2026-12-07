import type { Config } from 'tailwindcss';

// mesmas cores do painel em Dash (aba3_mapa/assets/estilo.css)
export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        marinho: '#1f2528',
        azul: '#1b5e9e',
        'verde-ippuc': '#009d5a',
        destaque: '#008a4f',
        escuro: '#00593a', // cabeçalho e marcações (o "azul do portal" deste site)
        filete: '#8cc63f', // filete do cabeçalho e aba ativa
        tinta: '#334155',
        linha: '#e5e9f0',
        'destaque-claro': '#e6f4ec',
        'destaque-borda': '#b9dcc8',
        fundo: '#ecedec',
        cartao: '#ffffff',
        borda: '#dcdfde',
        texto: '#23292b',
        suave: '#6f7778',
      },
      fontFamily: { sans: ['var(--fonte)', 'Roboto', 'Segoe UI', 'system-ui', 'sans-serif'] },
      screens: { desk: '861px' },
    },
  },
  plugins: [],
} satisfies Config;
