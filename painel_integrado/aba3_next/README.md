# Aba 3 – protótipo em Next.js

Mapa da `aba3_mapa` (Dash) refeito como **site estático**: Next.js + React + Tailwind, com o mapa em
MapLibre direto (sem Plotly). Não tem servidor Python: o navegador baixa os alvarás uma vez (4,1 MB) e faz
todas as contas. Por isso pode ir para o GitHub Pages ou qualquer hospedagem de arquivos.

A página é só o mapa, com até **6 mapas lado a lado** para comparar locais de Curitiba (botões "Comparar"
no topo, como no ParanáChuva). Os filtros e os perímetros ficam na barra da esquerda e valem para todos os
mapas; cada mapa escolhe o seu local no próprio cabeçalho.

## Atualizar os dados

Depois de rodar `aba3_mapa/preparar_dados.py` (na pasta do projeto):

    python aba3_next/scripts/exportar_dados.py
    python aba3_next/scripts/cortar_ruas.py      # precisa de: pip install mapbox-vector-tile mercantile

O primeiro grava `public/dados/` (alvarás em `alvaras.bin.gz` + `alvaras.json`, UIPs e a malha do IPPUC).
O segundo corta as ruas em blocos vetoriais (`public/tiles/ruas/{z}/{x}/{y}.pbf`, zoom 9 a 14, ~0,9 MB):
o mapa só baixa os blocos da área que está na tela.

## Rodar

    cd aba3_next
    npm install          # só na primeira vez
    npm run dev          # desenvolvimento: http://localhost:3000
    npm run build        # gera o site pronto na pasta out/

Para ver o site gerado: `python -m http.server 3001 --directory out` e abrir http://127.0.0.1:3001.
Para publicar num subcaminho (ex.: GitHub Pages em `/painel-ippuc`), gerar com
`NEXT_PUBLIC_BASE_PATH=/painel-ippuc npm run build` e criar um arquivo vazio `.nojekyll` dentro de `out/`.

## Como o mapa de calor funciona

A cada mudança de filtro, uma passada pela base conta os alvarás por célula nos 3 níveis de grade da
cidade inteira (0,0004°, 0,001° e 0,002°). Essas células vão uma vez para a placa de vídeo e são
compartilhadas pelos mapas abertos. Arrastar e dar zoom não recalcula nada: o mapa só escolhe o nível
pela área visível e recalibra a cor (as áreas mais densas da vista chegam ao vermelho, mesma regra do
Dash). O desenho é uma camada própria em WebGL (`calorGL.ts`) com o mesmo núcleo do heatmap do MapLibre.
A escala no canto do mapa mostra quantos alvarás por km² correspondem ao vermelho naquela vista.

## Onde está cada coisa

- `scripts/exportar_dados.py` – empacota a base (uma coluna por vetor tipado, linhas ordenadas por posição)
- `scripts/cortar_ruas.py` – blocos vetoriais das ruas
- `src/lib/dados.ts` – baixa, descompacta e monta as grades do calor
- `src/lib/calculo.ts` – filtros e contagens por local (mesmas regras do `app.py`)
- `src/lib/calor.ts` – células do calor por nível e calibração da cor pela vista
- `src/lib/calorGL.ts` – camada WebGL do calor
- `src/components/Mapa.tsx` – mapa, camadas, escala do calor
- `src/components/Controles.tsx` – filtros da barra lateral
- `src/app/page.tsx` – página, grade de mapas e layout (celular abaixo de 861 px)
- `src/app/nota-tecnica/page.tsx` – nota técnica (fontes, tratamento, indicadores, leitura do mapa, limitações),
  no formato do "Sobre os dados" do portal; aberta pelo botão "Nota técnica" do cabeçalho. Números da nota
  são texto fixo: conferir quando as bases forem atualizadas.
