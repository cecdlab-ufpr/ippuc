"""
Conteúdo da página de documentação do painel (dados, tratamento e leitura de cada gráfico).

Cada seção é (id da âncora, título no índice, texto em Markdown). Para editar o texto,
basta mudar o Markdown abaixo — o app monta o índice e a página automaticamente.
"""

SECOES = [
    ("sobre", "Sobre o painel", """
## Sobre o painel

O **Painel Curitiba de Volta ao Centro** é desenvolvido pelo CECD-Lab/UFPR em parceria com o
**Instituto de Pesquisa e Planejamento Urbano de Curitiba (IPPUC)**. O objetivo é facilitar a
visualização e o monitoramento técnico do Programa Curitiba de Volta ao Centro — regulamentado pela
Lei Complementar nº 150/2025 e pelos Decretos nº 418 a 422/2025 — e favorecer a transparência pública.

Esta página documenta a **Aba 3 – Mapa interativo**, que mostra onde estão os alvarás comerciais da
cidade, como o Setor Especial da Região Central (**SERC**) muda ao longo do tempo e qual é a
participação do centro (ou de uma parte dele) no total de Curitiba.

> Protótipo em desenvolvimento. Números e regras podem mudar à medida que as bases forem revisadas
> com o IPPUC.
"""),

    ("bases", "Bases de dados", """
## Bases de dados

Todas as bases estão na pasta `03_tratados/` do projeto. A chave que liga as bases é a
**Indicação Fiscal** (código de 8 dígitos de cada lote).

| Base | O que contém | Registros | Uso nesta aba |
|---|---|---:|---|
| `alvaras_comerciais_curitiba_limpo_20260923.csv` | Alvarás comerciais (de funcionamento) de toda a cidade, já tratados, com latitude/longitude | 1.144.693 | Base principal do mapa e dos gráficos |
| `alvaras_comerciais_serc_limpo_20260923.csv` | Subconjunto dos alvarás localizados no SERC | 113.544 | Define quais alvarás pertencem ao SERC |
| `Lotes Serc 260923.xlsx` | Todos os lotes do SERC, com coordenadas (UTM), bairro, zoneamento, subsetor e marcação de UIP | 5.017 lotes | Subsetor de cada alvará e lotes UIP |
| `05_shapes.zip` – `serc_limites` e `serc_subsetores` (IPPUC) | Polígonos oficiais do SERC e dos seus 7 subsetores (SIRGAS 2000 / UTM 22S) | 1 + 9 polígonos | Perímetros do SERC e dos subsetores no mapa |
| Divisa de bairros e de regionais (IPPUC) | Polígonos oficiais dos 75 bairros e das 10 administrações regionais, baixados de [ippuc.org.br/geodownloads](https://ippuc.org.br/geodownloads/geo.htm) (SIRGAS 2000) | 75 + 10 polígonos | Fundo do mapa, filtros de bairro e regional |
| Eixo de ruas (IPPUC) | Eixo das vias de Curitiba com a hierarquia viária, do mesmo site | ~40 mil trechos | Ruas no fundo do mapa |
| `CNAE_Detalhado_Completo_semvazio.csv` (dicionário) | Classificação CNAE com seção, denominação e as atividades estratégicas do Decreto 420 | 1.332 atividades | Filtros e nomes das atividades |

As bases de **alvarás de construção** e **CVCO** e as planilhas de **indicadores** não entram nesta aba;
elas alimentam as Abas 1 e 2 do painel.
"""),

    ("tratamento", "Tratamento dos dados", """
## Tratamento dos dados

O script `aba3_mapa/preparar_dados.py` lê as bases originais e gera os arquivos leves usados pelo
painel (`aba3_mapa/dados/`). Ele deve ser executado de novo sempre que as bases forem atualizadas.

1. **Coordenadas.** Só entram no mapa alvarás com latitude e longitude (99% da base; 11.411 alvarás
   sem coordenada ficam de fora).
2. **Recorte de tempo.** São mantidos os alvarás **vigentes em algum momento de 2015 a 2025**: emitidos
   até 2025 e não fechados antes de 2015. Isso permite calcular aberturas, fechamentos e estoque no
   mesmo recorte. Resultado: **969.517 alvarás**, dos quais **90.477 no SERC**.
3. **SERC.** Um alvará é considerado do SERC quando aparece na base `alvaras_comerciais_serc`
   (ligação pelo campo `OBJECTID`).
4. **Atividade econômica.** O código da atividade principal (`cod_ativ_principal_rev`) é cruzado com o
   dicionário CNAE. Cerca de **21%** dos alvarás têm código antigo, sem correspondência na CNAE
   revisada, e aparecem como *Não classificado (código antigo)*.
5. **Lotes do SERC.** Pela Indicação Fiscal, cada alvará recebe a marcação de **UIP** (Unidade de
   Interesse de Preservação) e o **subsetor** do SERC. 89% dos alvarás do SERC encontram o seu lote.
6. **Coordenadas dos lotes.** Os lotes vêm em UTM zona 22S (SIRGAS 2000) e são convertidos para
   latitude/longitude em WGS 84. A conversão foi conferida contra as coordenadas dos alvarás (diferença mediana
   abaixo de 1 cm).
7. **Perímetro do SERC.** Polígono oficial do IPPUC (shape `serc_limites`, em `05_shapes.zip`),
   convertido de UTM para latitude/longitude. Tem 5,18 km² e contém 100% dos alvarás marcados como SERC.
8. **Perímetro dos subsetores.** Polígonos oficiais do IPPUC (shape `serc_subsetores`). O shape traz
   9 polígonos para 7 subsetores: ST-01 e ST-02 têm duas partes cada, juntadas num único subsetor.
   Todos os alvarás com subsetor (vindo do lote) caem dentro do polígono do seu subsetor.
9. **Bairros e regionais.** O script `aba3_mapa/geo/baixar_malha_ippuc.py` baixa os shapefiles de
   divisa de bairros e de regionais do IPPUC, converte para latitude/longitude e simplifica o contorno
   (cerca de 12 m). A regional de cada bairro é a de maior área em comum. Cada alvará recebe o bairro
   e a regional em que cai (100% dos alvarás com coordenada).
10. **Ruas.** O mesmo script baixa o eixo de ruas do IPPUC (cerca de 40 mil trechos), descarta as vias
   oficiais ainda não implantadas, junta os trechos por hierarquia viária e simplifica o traçado
   (cerca de 3 m). Ficam dois arquivos: ruas principais (hierarquias 1 a 3: estruturais, arteriais e
   coletoras) e ruas locais.
"""),

    ("campos", "Campos utilizados", """
## Campos utilizados

Campos do arquivo `alvaras_mapa.parquet`, gerado pelo tratamento.

| Campo | Origem | Descrição |
|---|---|---|
| `lat`, `lon` | `latitude`, `longitude` | Localização do estabelecimento. Prioridade das fontes: lote atual > lote histórico > geocodificação |
| `serc` | base SERC | Verdadeiro quando o alvará está no SERC |
| `ano_emissao` | `ano_emissao_ac` | Ano de emissão do alvará |
| `ano_fechamento` | `ano_fechamento_ac` | Ano de baixa/cancelamento (vazio quando continua aberto) |
| `ativo` | `situacao_ac_simplificada` | Situação atual: ativo (ATIVO+) ou não ativo |
| `tipo_negocio` | `tipo_negocio_simplificado` | Empresa, autônomo ou MEI |
| `tipo_local` | `tipo` | Classificação do estabelecimento: local, apoio ou remoto |
| `secao`, `atividade` | dicionário CNAE | Seção da CNAE e denominação da atividade principal |
| `decreto_420` | dicionário CNAE | Grupo de atividade estratégica do Decreto 420, quando houver |
| `uip`, `subsetor` | Lotes SERC | Lote com UIP e subsetor do SERC |
| `bairro`, `regional` | malha do IPPUC (`geo/bairros.geojson`) | Bairro e administração regional em que o alvará cai |

O dicionário completo das bases originais está em `dicionario_de_dados/`.
"""),

    ("indicadores", "Indicadores", """
## Indicadores

O painel trabalha com três indicadores, escolhidos no filtro **Indicador**. Os números sempre respeitam
os demais filtros (atividade, funcionamento, tipo de negócio, UIP).

| Indicador | Como é calculado |
|---|---|
| **Aberturas** | Alvarás com ano de emissão dentro do período escolhido |
| **Fechamentos** | Alvarás com ano de fechamento (baixa/cancelamento) dentro do período |
| **Saldo líquido** | Aberturas − fechamentos no período |
| **Estoque ativo** | Alvarás abertos no fim do último ano do período: emitidos até esse ano e fechados depois dele. Alvarás sem ano de fechamento contam só se a situação atual for ativa |
| **Participação** | Valor da região ÷ valor de Curitiba inteira, com os mesmos filtros |
"""),

    ("filtros", "Filtros", """
## Filtros

- **Período** – intervalo de anos (2015 a 2025). Para *estoque ativo*, vale o último ano do intervalo.
- **Indicador** – aberturas, fechamentos ou estoque ativo (ver *Indicadores*).
- **Seção CNAE** – grandes grupos de atividade (comércio, serviços, indústria…).
- **Atividades estratégicas (Decreto 420)** – grupos de atividades incentivadas pelo programa:
  apoio e serviço, gastronomia e alimentação, economia criativa, turismo e comércio/serviço de
  proximidade.

Os filtros abaixo ficam no bloco recolhido **Mais filtros**. Quando algum deles está diferente do
padrão, o título do bloco mostra quantos estão ativos.

- **Atividade detalhada (CNAE)** – uma ou mais atividades específicas. A lista se ajusta à seção escolhida.
- **Funcionamento** – classificação `local`, `apoio` ou `remoto` da base tratada (regra com prioridade
  local > apoio > remoto, conforme o dicionário de dados). Por padrão o painel mostra `local` e `apoio`,
  deixando de fora os cadastros `remoto`, que tendem a não representar atividade física no endereço.
- **Tipo de negócio** – empresa, autônomo ou MEI.
- **Patrimônio (UIP)** – *Somente alvarás em UIP* restringe tudo aos lotes com Unidade de Interesse de
  Preservação; *Mostrar lotes UIP no mapa* apenas desenha os 356 lotes UIP do SERC.

Ficam sempre visíveis, além do período, do indicador e dos filtros de seção e de atividades estratégicas:

- **Regional** e **Bairro** – escolhem uma das 10 regionais ou um dos 75 bairros de Curitiba. O mapa
  aproxima a área escolhida e o cartão e os gráficos passam a mostrar essa área.
- **Região selecionada** – a região dos gráficos: SERC, Curitiba, restante da cidade, subsetores do
  SERC, regionais ou bairros. Fica sincronizada com os filtros de regional e bairro e aproxima o mapa
  na região escolhida.
- **Perímetros** – caixa no canto superior esquerdo do mapa que mostra ou esconde o contorno do SERC,
  de cada um dos subsetores (SHBE, SBE, ST-01 a ST-04 e SRF; o nome completo aparece ao parar o mouse)
  e das regionais.
- **Ver Curitiba inteira** – botão no canto superior direito do mapa que volta para a cidade toda.
"""),

    ("graficos", "Como ler cada gráfico", """
## Como ler cada gráfico

### Números do topo
Mostram o indicador escolhido, no período e com os filtros aplicados, para **Curitiba**, **SERC** e
**restante da cidade**, além da **participação do SERC** no total. À direita fica o lembrete do
indicador e do período que estão sendo exibidos.

### Mapa
O fundo do mapa usa só bases do IPPUC, sem mapa da internet: a divisa oficial dos bairros e o eixo
de ruas. As ruas principais aparecem sempre; as ruas locais, a partir da escala de um bairro. Dá para
**arrastar** o mapa com o mouse e **aproximar ou afastar com a roda**, sempre dentro dos arredores de
Curitiba. O mapa também aproxima sozinho quando uma região é escolhida nos filtros e volta para a
cidade toda com o botão **Ver Curitiba inteira**. Clicar no mapa não seleciona região: a região é
escolhida só pelos filtros.

- **Mapa de calor** – quanto mais escura a mancha, maior a concentração de alvarás. Os alvarás são
  agrupados numa grade que depende do tamanho da área visível (cerca de 40 m quando a vista é do
  tamanho do SERC ou de um bairro; 110 m na escala de uma regional; 220 m na cidade inteira). Ao
  arrastar ou dar zoom, os dados se ajustam à nova área. A cor é relativa ao que aparece na tela: o tom
  mais forte equivale às áreas mais densas da vista. Por isso, a cor serve para comparar lugares
  **dentro do mesmo mapa**, não entre filtros ou zooms diferentes.
- **Linha azul** – perímetro oficial do SERC. As linhas coloridas são os subsetores, e a cinza-escura,
  as regionais (ligadas na caixa **Perímetros**).
- **Contorno escuro** – região selecionada.
- **Pontos laranja** – lotes UIP do SERC (quando a camada está ligada).

### Região selecionada
Cartão com o nome da região, o valor do indicador e sua **participação no total da cidade**. A tabela
abaixo traz aberturas, fechamentos, saldo líquido e estoque ativo da região ao lado do total de
Curitiba e do percentual que a região representa.

### Principais atividades na região
As sete atividades com mais alvarás na região, para o indicador e o período escolhidos. O comprimento
da barra é a quantidade na região; o **rótulo em %** mostra quanto essa atividade na região representa
do total da mesma atividade na cidade. Exemplo: *Serviços advocatícios 23%* significa que 23% das
aberturas de escritórios de advocacia de Curitiba no período ocorreram no SERC.

### Evolução anual na região
- **Barras** – valor do indicador na região em cada ano (anos fora do período escolhido ficam em verde-claro).
- **Linha** – participação da região no total da cidade naquele ano (eixo da direita, em %).
- **Linha pontilhada "programa"** – marca indicativa do início do Programa Curitiba de Volta ao Centro
  (fim de 2024 / LC 150/2025), para comparar antes e depois.
"""),

    ("limitacoes", "Limitações", """
## Limitações e cuidados

- Cerca de **21%** dos alvarás têm código de atividade antigo e ficam como *Não classificado*.
- **2026** está fora do recorte (ano incompleto).
- Alvarás com situação *não ativo* e sem ano de fechamento não entram no estoque, mas também não
  aparecem como fechamentos.
- A participação de atividades raras pode variar muito de um ano para outro (poucos casos).
- A marca do programa no gráfico anual é indicativa e deve ser validada com a equipe do IPPUC.
"""),

    ("creditos", "Créditos", """
## Créditos e fontes

- **Realização:** CECD-Lab – Coordenadoria de Estatística e Ciência de Dados da UFPR, em parceria com o
  IPPUC.
- **Equipe:** Edicleia, Gabriela, Lineu, Mateus, Vinicius e Vitor.
- **Dados:** alvarás comerciais e lotes do SERC fornecidos pelo IPPUC (tratamento CECD-Lab).
- **Mapa:** divisa de bairros, divisa de regionais e eixo de ruas do
  [IPPUC](https://ippuc.org.br/geodownloads/geo.htm).
- **Ferramentas:** Python, pandas, shapely, Plotly e Dash.
- **Links:** [IPPUC](https://www.ippuc.org.br/) · [Hipervisor IPPUC](https://hipervisor.ippuc.org.br/)
"""),
]
