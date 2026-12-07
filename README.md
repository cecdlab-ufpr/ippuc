# Curitiba de Volta ao Centro – IPPUC

Projeto do CECD-Lab (Coordenadoria de Estatística e Ciência de Dados da UFPR) em parceria com o
Instituto de Pesquisa e Planejamento Urbano de Curitiba (IPPUC): painel de monitoramento do Programa
Curitiba de Volta ao Centro (Lei Complementar nº 150/2025 e Decretos nº 418 a 422/2025).

Este repositório guarda a **Aba 3 – mapa interativo dos alvarás comerciais**, em duas versões:

| Pasta | O que é |
|---|---|
| `aba3_mapa/` | Painel em Python (Dash + Plotly). `preparar_dados.py` trata as bases e grava `aba3_mapa/dados/`; `app.py` sobe o painel |
| `aba3_next/` | Mesma aba como site estático (Next.js + MapLibre), com até 6 mapas lado a lado e nota técnica. Ver `aba3_next/README.md` |

## Dados

Os arquivos já tratados que os mapas usam estão no repositório (`aba3_mapa/dados/` e
`aba3_next/public/dados/`). Não têm CNPJ, nome ou razão social: cada alvará tem só localização,
atividade (CNAE), anos de emissão e fechamento, tipo de negócio e o recorte (SERC, subsetor, bairro).

As bases originais enviadas pelo IPPUC **não** estão aqui. Para gerar os dados de novo, coloque na raiz:

- `03_tratados/` – alvarás comerciais de Curitiba e do SERC e a planilha de lotes do SERC
- `05_shapes.zip` – perímetros oficiais do SERC e dos subsetores

e rode, a partir da raiz:

    python aba3_mapa/preparar_dados.py
    python aba3_next/scripts/exportar_dados.py
    python aba3_next/scripts/cortar_ruas.py

A malha de bairros, regionais e ruas vem do site de downloads do IPPUC (`aba3_mapa/geo/baixar_malha_ippuc.py`).

## Rodar

- Dash: `pip install -r aba3_mapa/requirements.txt` e `python aba3_mapa/app.py` (http://127.0.0.1:8050)
- Site: `cd aba3_next`, `npm install`, `npm run build` e `python -m http.server 3001 --directory out`
  (http://127.0.0.1:3001)
