# Curitiba de Volta ao Centro

Painel de monitoramento do programa **Curitiba de Volta ao Centro** (Lei Complementar nº 150/2025 e
Decretos nº 418 a 422/2026), com as três abas num site estático só e no mesmo visual:

| Aba | Endereço | O que mostra |
|---|---|---|
| Início | `/` | Apresentação, o SERC no mapa da cidade e o acesso às abas |
| 1. Estatística descritiva | `/descritiva/` | Alvarás de construção, CVCOs, alvarás comerciais e lotes do SERC, comparados com o resto da cidade |
| 2. Indicadores econômicos | `/indicadores/` | Os indicadores ECO-01 a ECO-08 ao longo do tempo, com os marcos do programa |
| 3. Mapa interativo | `/mapa/` | Mapa de calor dos alvarás comerciais e CVCOs (obras concluídas) em pontos, juntos ou separados, com até 6 mapas lado a lado |
| Nota técnica | `/notas/` | Uma página só, com uma parte por aba (mesmas seções em todas): fontes, regras, uso e limitações. O botão "Nota técnica" no topo de cada aba leva à parte dela |

Publicado em **https://cecdlab-ufpr.github.io/ippuc/**.

O projeto é do CECD-Lab (Coordenadoria de Estatística e Ciência de Dados da UFPR) em parceria com o
Instituto de Pesquisa e Planejamento Urbano de Curitiba (IPPUC). Equipe: Edicleia, Gabriela, Lineu,
Mateus, Vinicius e Vitor. O painel em Python e o preparo das bases estão nas outras pastas deste
repositório. Esta versão refaz as Abas 1 e 2 em Next.js,
a partir dos mesmos dados tratados e com as mesmas regras de cálculo, para que o painel inteiro rode no
navegador, sem servidor, e fique com a mesma identidade visual em todas as páginas.

## Identidade visual

O site segue o "Padrão gráfico para desenvolvimento de dashboards" do IPPUC:

- **Estrutura:** barras superior e inferior e título do mapa em `#00A859`; barra dos títulos em `#727376`, com
  detalhe e molduras em `#BDBFC1`; fundo do mapa em `#CFDAD6`. Ficam em `tailwind.config.ts` e `src/app/globals.css`.
- **Gráficos:** escalas roxa, laranja, ciano e verde do manual, em `src/lib/cores.ts`. Verde e laranja não entram
  juntos num gráfico, porque quase não se distinguem por daltônicos. O mapa de calor mantém a escala do amarelo ao
  vermelho, e parte dos subsetores usa cores fora do manual, que não tem tons suficientes.
- **Fontes:** o manual pede Helvetica LT Std, que é paga. O site usa a da máquina, se houver, e Helvetica/Arial nos
  textos, Roboto Condensed nos títulos, Anton nos números e Archivo Black nos rótulos.
- **Logos:** `public/logos/`, extraídas em vetor do PDF do manual.

## Rodar

    npm install          # só na primeira vez
    npm run dev          # desenvolvimento: http://localhost:3000
    npm run build        # site pronto na pasta out/

A cada push na `main` que mude esta pasta, o GitHub Actions (`.github/workflows/site.yml`, na raiz do
repositório) compila com `NEXT_PUBLIC_BASE_PATH=/ippuc` e grava o site no ramo `gh-pages`, publicado
pelo GitHub Pages.

## Dados

Tudo em `public/dados/`, já tratado, sem CPF, CNPJ, nome ou razão social:

- `descritiva.json` (Aba 1): totais agregados de construção, CVCO, alvarás comerciais e lotes;
- `indicadores.json` (Aba 2): a tabela de valores dos indicadores, por mês, e os textos de cada indicador;
- `alvaras.bin.gz`, `alvaras.json`, malha e `tiles/` (Aba 3): uma linha por alvará, com localização e atividade;
- `cvcos.json` (Aba 3): um ponto por CVCO, com uso, ano, unidades e área, sem Indicação Fiscal nem endereço.

Para atualizar, a partir dos dados já atualizados nas outras pastas (os comandos partem desta pasta, `site/`):

    python scripts/exportar_abas_1_2.py "../painel_integrado"   # Abas 1 e 2
    python scripts/exportar_dados.py      # Aba 3 (ver no script de que pasta rodar)
    python scripts/exportar_cvcos.py "<bases tratadas>" "../aba3_mapa"   # pontos de CVCO
    python scripts/cortar_ruas.py         # blocos das ruas do mapa

## Onde está cada coisa

- `src/app/` – uma pasta por página (`descritiva`, `indicadores`, `mapa`, `notas`) e a página inicial
- `src/components/Cabecalho.tsx` – barra verde com o título e as logos, e a faixa das abas, comuns a todas as páginas
- `src/components/Rodape.tsx` – barra verde com a fonte dos dados de cada aba
- `src/components/Quadro.tsx` – quadro, cartões, botões de alternar, dica (ⓘ) e botão "Dados" (tabela e CSV)
- `src/components/Graficos.tsx` – gráficos em SVG (colunas, barras, linhas e halteres)
- `src/components/Controles.tsx` – filtros da barra lateral (faixa de anos, seleção múltipla, opções)
- `src/lib/indicadores.ts` – regras da Aba 2: períodos, atalhos, marcos, tipos de indicador e observações
- `src/lib/cvco.ts` – pontos de CVCO do mapa: carga, cores e contagem por local
- `src/lib/calculo.ts`, `calor.ts`, `calorGL.ts`, `dados.ts` – contas e desenho do mapa de calor da Aba 3
- `scripts/` – exportação dos dados
