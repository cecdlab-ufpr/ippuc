# Curitiba de Volta ao Centro – IPPUC

Painel de monitoramento do programa **Curitiba de Volta ao Centro**, feito pelo CECD-Lab
(Coordenadoria de Estatística e Ciência de Dados da UFPR) em parceria com o Instituto de Pesquisa e
Planejamento Urbano de Curitiba (IPPUC).

O programa foi criado pela Lei Complementar nº 150/2025 e regulamentado pelos Decretos nº 418 a
422/2026. O painel acompanha o que acontece no SERC (Setor Especial da Região Central) e compara com
o resto da cidade.

## As abas

Cada aba é um painel independente, com a sua pasta:

| Aba | Pasta | O que mostra | Feita em |
|---|---|---|---|
| 1. Estatística descritiva | [`painel 1/painel/`](painel%201/painel/) | Alvarás de construção, CVCOs (certificados de conclusão de obra), alvarás comerciais e lotes do SERC, comparados com o resto da cidade | Python (Streamlit) |
| 2. Indicadores econômicos | [`aba2_indicadores_economicos/`](aba2_indicadores_economicos/) | Os indicadores ECO-01 a ECO-08 do IPPUC, ao longo do tempo | Python (Dash) |
| 3. Mapa interativo | [`aba3_mapa/`](aba3_mapa/) | Mapa dos alvarás comerciais, por região da cidade | Python (Dash) |
| 3. Mapa interativo, versão site | [`aba3_next/`](aba3_next/) | O mesmo mapa como site estático, com até 6 mapas lado a lado e nota técnica | Next.js e MapLibre |
| **As três abas, versão site** | [`site/`](site/) | O painel inteiro num site estático, publicado em https://cecdlab-ufpr.github.io/ippuc/ | Next.js e MapLibre |

Detalhes de cada uma: [Aba 1](painel%201/painel/README.md),
[Aba 2](aba2_indicadores_economicos/README.md) e [Aba 3, versão site](aba3_next/README.md).

## Como rodar

Os dados que os painéis leem já estão no repositório. Comece por:

```
git clone https://github.com/cecdlab-ufpr/ippuc.git
cd ippuc
```

Os comandos abaixo partem dessa pasta. Use um ambiente virtual (`python -m venv`) para cada aba: elas
pedem versões diferentes dos mesmos pacotes. A Aba 2, por exemplo, não abre com pandas 2.

**Aba 1** (Python 3.10 ou mais novo): abre em http://localhost:8501

```
cd "painel 1/painel"
pip install -r requirements.txt
streamlit run app.py
```

**Aba 2** (Python 3.12 ou mais novo): abre em http://127.0.0.1:8052

```
cd aba2_indicadores_economicos
pip install -r requirements.txt
python 3_Scripts/3_3_dashboard/app.py
```

**Aba 3, em Dash**: abre em http://127.0.0.1:8050

```
pip install -r aba3_mapa/requirements.txt
python aba3_mapa/app.py
```

**Aba 3, versão site** (precisa do Node.js): abre em http://127.0.0.1:3001

```
cd aba3_next
npm install
npm run build
python -m http.server 3001 --directory out
```

## Dados

O repositório é público e guarda só dados tratados, sem CPF, CNPJ, nome ou razão social:

- **Abas 1 e 2:** totais já somados.
- **Aba 3:** uma linha por alvará, com localização, indicação fiscal do lote, atividade (CNAE), anos
  de emissão e fechamento, tipo de negócio e região (SERC, subsetor, bairro).

As bases originais do IPPUC não estão aqui, e as da Aba 2 têm CPF/CNPJ. **Não as envie para o
repositório.** O `.gitignore` cobre as pastas usadas pelas Abas 2 e 3, mas não as da Aba 1: guarde
essas fora da pasta do projeto.

### Atualizar os dados

Só para quem tem as bases originais.

- **Aba 1:** `python "painel 1/painel/preparar_dados.py" "<pasta das bases>"`. Os arquivos
  necessários estão no [README da Aba 1](painel%201/painel/README.md).
- **Aba 2:** ponha as bases em `1_Dados/1_1_bases_originais/` e rode `python 3_Scripts/rodar_tudo.py`,
  de dentro da pasta da aba. O passo a passo está na seção 4 do
  [README da Aba 2](aba2_indicadores_economicos/README.md).
- **Aba 3:** ponha na raiz do repositório:
  - `03_tratados/`: alvarás comerciais de Curitiba e do SERC e a planilha de lotes do SERC;
  - `05_shapes.zip`: perímetros oficiais do SERC e dos subsetores;
  - `dicionario_de_dados/CNAE_Detalhado_Completo_semvazio.csv`: a tabela CNAE. Há uma cópia em
    `aba2_indicadores_economicos/2_Metadados/2_0_documentos_ippuc/`.

  Depois, rode a partir da raiz:

  ```
  pip install -r aba3_mapa/requirements.txt pyshp pyproj mapbox-vector-tile mercantile
  python aba3_mapa/preparar_dados.py
  python aba3_next/scripts/exportar_dados.py
  python aba3_next/scripts/cortar_ruas.py
  ```

  A malha de bairros, regionais e ruas vem do site do IPPUC e já está em `aba3_mapa/geo/`. Para
  baixá-la de novo, use `aba3_mapa/geo/baixar_malha_ippuc.py`.
