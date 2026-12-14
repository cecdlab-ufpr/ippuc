# Curitiba de Volta ao Centro · Aba 1: Estatística descritiva

Painel interativo, integrado em Dash, que apresenta estatísticas descritivas de Curitiba para acompanhar o programa **Curitiba de Volta ao Centro** (LC 150/2025 e Decretos 418 a 422/2026).

O painel compara três recortes:

- **SERC**: Setor Especial da Região Central;
- **Restante da cidade**: Curitiba sem o SERC;
- **Curitiba**: a cidade inteira (SERC + restante).

## O que o painel mostra

| Bloco | Conteúdo |
|---|---|
| Cartões do topo | Alvarás de construção, área liberada, unidades residenciais licenciadas, CVCOs, unidades com CVCO, alvarás comerciais emitidos e lotes do SERC. Cada cartão mostra o valor no SERC, o valor em Curitiba e a % do SERC |
| Residencial x comercial | Construções aprovadas por ano, separadas em uso residencial e comercial, por recorte e por base (alvarás ou CVCOs) |
| Participação do SERC | % de Curitiba que acontece no SERC, ano a ano, em quatro medidas |
| Distribuições | Perfil do SERC e do restante da cidade por uso do imóvel, tipo de negócio e situação dos alvarás comerciais |
| Atividades | As atividades com mais alvarás comerciais no SERC e as atividades estratégicas do Decreto 420/2026 |
| Crescimento | Atividades que mais e menos cresceram no SERC, frente à cidade, entre 2015–2019 e 2021–2025 |
| Lotes do SERC | Lotes por subsetor, bairro ou zoneamento, e quantos têm UIP |

Cada quadro tem um ícone ⓘ, que explica como ler o gráfico, e um botão **Dados**, que abre a tabela e permite baixá-la em CSV.

### Filtros (barra lateral)

- **Período**: barra deslizante com o ano inicial e o ano final. Vale para todos os quadros. As bases de construção e CVCO começam em 2016.
- **Funcionamento** (local, apoio, remoto) e **Tipo de negócio** (Autonomo, Empresa, Mei): valem só para os alvarás comerciais.
  - *local*: a atividade é exercida no endereço;
  - *apoio*: o endereço apoia a atividade;
  - *remoto*: o endereço é só de cadastro.

## Execução

A aba está integrada ao portal principal. Execute `ABRIR_PAINEL.bat` na raiz e acesse `/descritiva/`. O código visual está em `app_dash.py`; o tratamento original permanece em `preparar_dados.py`.

## De onde vêm os dados

O painel **não** lê as bases originais. Ele lê só a pasta `dados/`, com arquivos pequenos já agregados. Assim, o repositório pode ser público sem expor dados individuais.

As bases originais ficam fora do repositório:

| Arquivo | Conteúdo |
|---|---|
| `alvarás 2015 2025 260922.xlsx` | Alvarás de construção (2016–2025) |
| `cvco 2015 2025 260916.xlsx` | CVCOs: certificados de conclusão de obra (2016–2025) |
| `alvaras_comerciais_curitiba_limpo_20260923.csv` | Alvarás comerciais de Curitiba |
| `alvaras_comerciais_serc_limpo_20260923.csv` | Alvarás comerciais do SERC (subconjunto do arquivo de Curitiba) |
| `Lotes Serc 260923.xlsx` | Lotes do SERC |
| `Dicionário/CNAE_Detalhado_Completo_semvazio.csv` | Nome, setor e classificação no Decreto 420 de cada atividade (CNAE) |

### Atualizar os dados

Quando chegarem bases novas, coloque-as em uma pasta e rode:

```bash
python preparar_dados.py "/caminho/para/a/pasta/Dados"
```

O script regrava os arquivos de `dados/`. Se os nomes das bases mudarem, ajuste-os em `preparar_dados.py`.

## Regras de tratamento

- Curitiba já inclui o SERC. Restante da cidade = Curitiba menos o SERC.
- CVCO: saem as regularizações e os casos marcados pelo IPPUC, que só existem no SERC.
- Área: área liberada nos alvarás de construção; área construída nos CVCOs.
- Alvarás comerciais: o recorte SERC vem do `OBJECTID` do arquivo do SERC, e a atividade vem do CNAE principal revisado. Autônomos não têm CNAE.
- Marco do programa: 2025 (LC 150/2025), marcado com uma linha pontilhada nos gráficos.

### Pontos a confirmar com o IPPUC

- Entre 2020 e 2021, o número de alvarás comerciais emitidos na cidade quase dobra. Pode ser uma mudança de cadastro.
- As bases de alvarás de construção e de CVCO começam em 2016.

