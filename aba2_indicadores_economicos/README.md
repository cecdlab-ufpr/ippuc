# Indicadores econômicos do Curitiba de Volta ao Centro

Esta pasta calcula os indicadores econômicos do programa Curitiba de Volta ao Centro a partir das
bases de alvarás do IPPUC, e os mostra num painel.

## 1. O que é

- **Os indicadores:** ECO-01 a ECO-08, da aba Econômico da planilha de indicadores do IPPUC. O
  nome, a fórmula e as regras de cada um estão em `2_Metadados/2_1_configuracoes/indicadores.yaml`.
  ECO-09 e ECO-10 não são calculados: precisam da RAIS identificada, que o projeto não tem.
- **As áreas:** Curitiba, SERC e Curitiba (sem SERC). ECO-03 e ECO-04 só têm o SERC.
- **As duas entregas:**
  - as tabelas em `1_Dados/1_3_tabelas_indicadores/`, que qualquer ferramenta lê (Excel, R,
    Python…);
  - o painel, que só lê essas tabelas.

## 2. Ver o painel

Basta esta pasta como está no repositório: as tabelas de `1_3` já estão nele.

```
cd aba2_indicadores_economicos
py -m pip install -r requirements.txt
py -B 3_Scripts/3_3_dashboard/app.py
```

- O `cd` entra nesta pasta a partir da raiz do repositório da equipe. Todos os comandos deste
  README são rodados de dentro dela.
- O segundo comando instala os pacotes (seção 3); só é preciso uma vez.
- Depois, abra http://127.0.0.1:8052 no navegador. Para fechar o painel, Ctrl+C no terminal.
- A porta é a `porta` de `painel.yaml`. Não é a 8050 para o painel poder ficar aberto junto com
  o mapa da aba 3, que usa a 8050.

## 3. Instalar

- **Python:** o projeto foi rodado com Python 3.15. O `requirements.txt` também instala em
  Python 3.12, 3.13 e 3.14 (no Windows, no Linux e no Mac), mas o projeto não foi rodado
  nelas. Em 3.11 não instala: o numpy dessa versão não existe para o 3.11.
- **Os pacotes**, de dentro desta pasta: `py -m pip install -r requirements.txt`. O
  `requirements.txt` fixa a versão exata de cada pacote, para todos terem os mesmos números.
- **No Linux e no Mac**, use `python3` no lugar de `py`, aqui e nos comandos abaixo.
- O `-B` dos comandos só evita que o Python crie pastas `__pycache__`.

## 4. Recalcular tudo (só com as bases originais)

As bases originais não estão no repositório: têm CPF/CNPJ, e um CPF identifica uma pessoa. Para
recalcular os indicadores, é preciso receber os arquivos do IPPUC e pô-los nesta pasta. O
`.gitignore` desta pasta deixa esses arquivos fora do git, então eles não vão para o repositório
por engano.

### 4.1 Pôr as bases na pasta

1. **Rode uma vez** `py -B 3_Scripts/rodar_tudo.py`. Depois de um clone, as pastas das bases
   não existem (o git não guarda pastas vazias): a execução as cria e diz, em "O que deu errado",
   que estão vazias. Os números de `1_3` não mudam.
2. **Ponha o arquivo de cada base na sua pasta.** O nome do arquivo não importa, mas cada pasta
   deve ter só um arquivo `.csv` ou `.xlsx`:

   ```
   1_Dados/1_1_bases_originais/
     Alvaras_Comerciais_Curitiba/   os alvarás comerciais da cidade
     Alvaras_Comerciais_SERC/       os alvarás comerciais do SERC
     Lotes_SERC/                    os lotes do SERC
     Alvaras_Construcao_Curitiba/   os alvarás de construção
     CVCOs_Curitiba/                os CVCOs
   ```

- **De que bases cada indicador precisa:**
  - os alvarás comerciais, da cidade e do SERC: todos os indicadores. Sem um dos dois, nenhum
    indicador é calculado;
  - Lotes SERC: ECO-03 e ECO-04. Sem ele, os outros indicadores são calculados;
  - os alvarás de construção e o CVCO: nenhum indicador, por enquanto. Eles são tratados, mas, se
    faltarem, o tratamento só avisa.
- As pastas são as seções de `bases` em `2_Metadados/2_1_configuracoes/tratamento_das_bases.yaml`:
  uma base nova no `.yaml` ganha a sua pasta na execução seguinte.

### 4.2 Um extrato novo

Tire o arquivo antigo da pasta da base (guarde-o fora de `1_1`, se quiser) e ponha o novo. Não é
preciso mudar o `.yaml`, a não ser que o extrato tenha mudado de forma:
- uma coluna mudou de nome: o `nome_bruto` da variável (o registro avisa; seção 4.3);
- num `.csv`, o separador de colunas mudou: `separador`, na seção da base;
- o `.xlsx` tem mais de uma aba: a aba certa, em `planilha`, na seção da base.

O nome do arquivo lido fica no registro de cada execução. Os scripts nunca mudam os arquivos
originais.

### 4.3 Rodar e conferir

1. **Rode tudo:** `py -B 3_Scripts/rodar_tudo.py` (cerca de 1 a 2 minutos). Ele trata as bases
   e calcula os indicadores, e grava:
   - as bases tratadas e as tabelas de problemas, em `1_Dados/1_2_bases_tratadas/` (fora do
     git, porque também têm CPF/CNPJ);
   - as tabelas dos indicadores, em `1_3`;
   - o registro da execução, na pasta `pasta_dos_registros` de `rodar_tudo.yaml`.
2. **Leia o topo do registro** (o `.md`).
   - Em "O que deu errado", os avisos mais comuns depois de pôr as bases:

     | Aviso | O que quer dizer e o que fazer |
     |---|---|
     | `a pasta … não tem nenhum arquivo .csv ou .xlsx: ponha nela o arquivo da base` | A pasta da base está vazia. A base não é tratada |
     | `há 2 arquivos na pasta … (…): deixe só o da base` | Há mais de um arquivo na pasta (ex.: o extrato antigo ficou). A base não é tratada até sobrar um |
     | `o arquivo … não pôde ser lido: …` | O motivo vem depois dos dois-pontos. Ex.: um `.xlsx` com mais de uma aba (ponha a certa em `planilha`) ou um arquivo estragado |
     | `a coluna '…' não está no arquivo (a mais parecida é '…')` | O extrato mudou o nome de uma coluna. Ponha o nome novo no `nome_bruto` da variável |
     | `a coluna '…' do arquivo não está no .yaml e fica de fora` | O extrato tem uma coluna nova. Ela é ignorada até entrar no `.yaml` |
     | `…: o dtype lido é …, o .yaml diz …` | Uma coluna veio com outro tipo (ex.: texto numa coluna que era de números). Confira os valores |

   - Um valor diferente do esperado (um vazio onde não pode, um valor fora da lista…) não é um
     erro: vai para a tabela de problemas da base e conta em `deixados_de_fora`.
   - Em "O que mudou desde a última execução", uma mudança inesperada (outro número de linhas,
     muito mais alvarás deixados de fora) é sinal de que o extrato mudou.
3. **Feche e abra o painel** de novo, para ele ler os números novos.

Sem as bases originais, o tratamento diz que todas as pastas estão vazias e nenhum indicador é
calculado. Nesse caso os arquivos de `1_3` ficam como estavam.

Cada etapa também roda sozinha:
- `py -B 3_Scripts/3_1_tratamento_dos_dados/tratar_bases.py`;
- `py -B 3_Scripts/3_2_calculo_indicadores/calcular_indicadores.py`.

## 5. Mudanças comuns

Os scripts só aplicam os arquivos `.yaml` de `2_Metadados/2_1_configuracoes/`. Para mudar o que
eles fazem, mude o `.yaml`, não o código. Cada `.yaml` começa explicando as suas chaves e tem uma
seção "MUDANÇAS COMUNS".

| O que mudar | Onde |
|---|---|
| Extrato novo de uma base | seção 4.2 |
| Uma coluna mudou de nome no extrato | `tratamento_das_bases.yaml`: o `nome_bruto` da variável (seção 4.3) |
| Marco novo | `indicadores.yaml`: uma linha em `marcos` |
| Um filtro (ex.: o que é atividade estratégica) | `indicadores.yaml`: a condição em `condicoes` |
| Um texto ou a aparência do painel | `indicadores.yaml` (nome, notas) ou `painel.yaml` (título, cores) |
| Uma etapa nova | `rodar_tudo.yaml` |

Depois de mudar, rode `rodar_tudo.py` de novo e leia "O que deu errado".

## 6. As tabelas de `1_3`

- **`valores_dos_indicadores.csv`:** uma linha por indicador, linha do gráfico, área, marco
  (só ECO-05) e pedaço de mês.
  - Um pedaço de mês é um mês inteiro, ou parte de um mês: um mês com um marco dentro vira dois
    pedaços.
  - O que é cada coluna, o separador e a codificação estão em `indicadores.yaml`, em `geral`.
  - `deixados_de_fora` conta os alvarás que ficaram de fora por terem um valor anormal numa
    coluna que o indicador usa.
- **O valor de um período** junta os seus pedaços:
  - contagem: a soma dos numeradores;
  - razão e sobrevivência: 100 × a soma dos numeradores ÷ a soma dos denominadores (nunca a média
    das porcentagens);
  - permanência (ECO-05): o numerador ÷ o denominador do último pedaço do período, para o marco
    escolhido.
- **`resumo_dos_indicadores.json`:**
  - o que foi lido e o que deu errado;
  - para cada indicador, os alvarás contados e os deixados de fora, por coluna e motivo.

## 7. Regras que valem sempre

- Nenhuma base, coluna, valor ou indicador está escrito no código: tudo vem dos `.yaml`.
- **Valores anormais** (um vazio onde não pode, um valor fora da lista ou do intervalo, a data
  1900-01-01, um código fora da tabela CNAE…) vão para a tabela de problemas da base. Ficam de
  fora dos indicadores que usam aquela coluna, contados em `deixados_de_fora`.
- **Nada para a execução:** o que deu errado é impresso e fica no topo do resumo e do registro.
- As bases originais nunca são mudadas.
- **`1_1` e `1_2` nunca vão para o git:** têm CPF/CNPJ. O CPF/CNPJ nunca é impresso nem gravado
  fora delas.

## 8. Pastas

```
1_Dados/
  1_1_bases_originais/       as bases do IPPUC, uma subpasta por base (fora do git)
  1_2_bases_tratadas/        as bases tratadas e as tabelas de problemas (fora do git)
  1_3_tabelas_indicadores/   os valores dos indicadores e o resumo
2_Metadados/
  2_0_documentos_ippuc/      documentos do IPPUC; só a tabela CNAE está no git
  2_1_configuracoes/         tratamento_das_bases.yaml, indicadores.yaml, painel.yaml, rodar_tudo.yaml
3_Scripts/
  rodar_tudo.py              roda as etapas em ordem e grava o registro
  3_1_tratamento_dos_dados/  tratar_bases.py
  3_2_calculo_indicadores/   calcular_indicadores.py
  3_3_dashboard/             app.py (o painel) e assets/estilo.css
requirements.txt             os pacotes de Python, com a versão exata
```
