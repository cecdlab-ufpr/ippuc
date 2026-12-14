"""Prepara os dados do painel "Curitiba de Volta ao Centro" - Aba 1.

O QUE ESTE SCRIPT FAZ
    Lê as bases originais (planilhas e CSVs do IPPUC), aplica as regras de
    tratamento, soma tudo nos recortes usados pelo painel e grava arquivos
    pequenos em formato .parquet na pasta ./dados. O painel (app.py) lê só esses
    arquivos, por isso ele roda rápido e pode ser publicado sem as bases originais.

QUANDO RODAR
    Só quando chegarem bases novas. Depois de rodar, basta reabrir o painel.

COMO RODAR
    python preparar_dados.py "<pasta Dados>"

    A pasta indicada deve conter:
      - alvarás 2015 2025 260922.xlsx            (alvarás de construção)
      - cvco 2015 2025 260916.xlsx               (CVCOs: obras concluídas)
      - alvaras_comerciais_curitiba_limpo_20260923.csv
      - alvaras_comerciais_serc_limpo_20260923.csv
      - Lotes Serc 260923.xlsx
      - Dicionário/CNAE_Detalhado_Completo_semvazio.csv
    Se os nomes dos arquivos mudarem, ajuste-os nas linhas que leem cada base.

O QUE SAI (pasta ./dados)
    construcao.parquet              alvarás de construção e CVCOs somados
    comerciais_emissoes.parquet     alvarás comerciais emitidos por ano
    comerciais_fechamentos.parquet  alvarás comerciais encerrados por ano
    comerciais_situacao.parquet     situação atual dos alvarás comerciais
    lotes.parquet                   lotes do SERC por bairro, subsetor e zoneamento
"""
# ---- Bibliotecas ----------------------------------------------------------------
# sys: lê o caminho da pasta informado na linha de comando.
# pathlib: monta caminhos de arquivos que funcionam em qualquer sistema.
# numpy: usado para classificar cada linha como SERC ou restante da cidade.
# pandas: lê as planilhas e faz as somas.
import sys
from pathlib import Path

import numpy as np
import pandas as pd

# ---- Configurações -----------------------------------------------------------------
# ORIGEM: pasta das bases originais (o primeiro argumento do comando; se não houver, "Dados").
# DESTINO: pasta "dados" ao lado deste script, onde o painel procura os arquivos. É criada se não existir.
# ANO_INI, ANO_FIM: anos considerados para os alvarás comerciais.
ORIGEM = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("Dados")
DESTINO = Path(__file__).resolve().parent / "dados"
DESTINO.mkdir(exist_ok=True)
ANO_INI, ANO_FIM = 2015, 2025

# Nas bases, o subsetor do SERC vem como sigla; este dicionário troca a sigla pelo nome completo.
SUBSETORES = {
    "SBE": "Setor de Baixa Emissão", "SHBE": "Setor Histórico de Baixa Emissão",
    "SRF": "Setor Rodoferroviária", "ST01": "Setor de Transição 01",
    "ST02": "Setor de Transição 02", "ST03": "Setor de Transição 03",
    "ST04": "Setor de Transição 04",
}


# recorte(): nas bases de construção, a coluna do SERC só vem preenchida quando o imóvel está
# dentro do SERC. Então: preenchida -> "SERC"; vazia -> "Restante da cidade".
# Curitiba total é sempre a soma dos dois, calculada depois no painel.
def recorte(serie):
    return np.where(serie.notna(), "SERC", "Restante da cidade")


# ---- Alvarás de construção e CVCO --------------------------------------
# Alvarás de construção: licenças para construir. Cada linha é um alvará.
# Acrescenta: nome da base, recorte (SERC ou restante), nome do subsetor e a área liberada.
alv = pd.read_excel(ORIGEM / "alvarás 2015 2025 260922.xlsx")
alv = alv.assign(
    base="Alvarás de construção", recorte=recorte(alv["SERC"]),
    subsetor=alv["SERC"].map(SUBSETORES), area_m2=alv["Área Liberada"],
)

# CVCO: Certificado de Vistoria de Conclusão de Obra (a obra terminou). Cada linha é um CVCO.
cvco = pd.read_excel(ORIGEM / "cvco 2015 2025 260916.xlsx")
# Regularizações e casos marcados pelo IPPUC (só existem no SERC) ficam fora.
cvco = cvco[cvco["Requisitos de exclusão (Serc)"].isna()]
# Mesmos acréscimos dos alvarás; aqui a área é a área construída.
cvco = cvco.assign(
    base="CVCO", recorte=recorte(cvco["Serc"]),
    subsetor=cvco["Serc"].map(SUBSETORES), area_m2=cvco["Área construída"],
)

# Junta as duas bases e soma por: base, ano, recorte, subsetor, bairro, uso, finalidade e UIP.
#   - UIP vira verdadeiro/falso (o imóvel é ou não Unidade de Interesse de Preservação);
#   - uso vazio vira "Não informado", para não sumir das contas;
#   - para cada grupo: número de documentos, área total e unidades residenciais e não residenciais.
# No fim, os nomes das colunas passam para minúsculas e sem acento, como o painel espera.
cols = ["base", "Ano", "recorte", "subsetor", "Bairro", "Uso - Volta ao Centro", "Finalidade", "UIP"]
construcao = (
    pd.concat([alv, cvco])
    .assign(UIP=lambda d: d["UIP"].notna(), **{"Uso - Volta ao Centro": lambda d: d["Uso - Volta ao Centro"].fillna("Não informado")})
    .groupby(cols, dropna=False)
    .agg(documentos=("Alvará", "size"), area_m2=("area_m2", "sum"),
         unidades_residenciais=("Unidades residenciais", "sum"),
         unidades_nao_residenciais=("Unidades não residenciais", "sum"))
    .reset_index()
    .rename(columns={"Ano": "ano", "Bairro": "bairro", "Uso - Volta ao Centro": "uso", "Finalidade": "finalidade", "UIP": "uip"})
)
construcao.to_parquet(DESTINO / "construcao.parquet", index=False)

# ---- Alvarás comerciais -------------------------------------------------
# Alvarás de funcionamento de comércio e serviço. Lê só as colunas necessárias, para economizar memória:
#   OBJECTID = identificador do alvará; situação; tipo de negócio (empresa, MEI, autônomo);
#   anos de emissão e de fechamento; tipo (local, apoio, remoto); código da atividade (CNAE).
usar = ["OBJECTID", "situacao_ac_simplificada", "tipo_negocio_simplificado",
        "ano_emissao_ac", "ano_fechamento_ac", "tipo", "cod_ativ_principal_rev"]
serc_ids = pd.read_csv(ORIGEM / "alvaras_comerciais_serc_limpo_20260923.csv", sep=";", usecols=["OBJECTID"])["OBJECTID"]
com = pd.read_csv(ORIGEM / "alvaras_comerciais_curitiba_limpo_20260923.csv", sep=";", usecols=usar, low_memory=False)
# O arquivo do SERC é um subconjunto do de Curitiba: o recorte sai pelo OBJECTID.
com["recorte"] = np.where(com["OBJECTID"].isin(serc_ids), "SERC", "Restante da cidade")

# Dicionário de CNAE: a partir do código da atividade, traz o nome da atividade, o setor e
# se ela é estratégica pelo Decreto 420/2025. Autônomos não têm CNAE e recebem um rótulo próprio.
cnae = pd.read_csv(ORIGEM / "Dicionário" / "CNAE_Detalhado_Completo_semvazio.csv", dtype=str).set_index("Código Atividade Revisado")
com["atividade"] = com["cod_ativ_principal_rev"].map(cnae["Denominação"]).fillna("Sem CNAE (autônomo)")
com["setor"] = com["cod_ativ_principal_rev"].map(cnae["Setor"]).fillna("Sem CNAE (autônomo)")
com["decreto_420"] = com["cod_ativ_principal_rev"].map(cnae["Decreto 420 Ctba. De volta ao Centro Corrigido"]).fillna("Não estratégica")
# Funcionamento vazio vira "não informado"; e as colunas ganham nomes mais curtos.
com["tipo"] = com["tipo"].fillna("não informado")
com = com.rename(columns={"tipo_negocio_simplificado": "tipo_negocio", "situacao_ac_simplificada": "situacao"})

# As três tabelas comerciais são somadas por recorte, funcionamento e tipo de negócio
# (as dimensões dos filtros da barra lateral do painel).
dims = ["recorte", "tipo", "tipo_negocio"]

# Emissões: alvarás emitidos entre 2015 e 2025, contados por ano, filtros, setor, Decreto 420 e atividade.
emitidos = com[com["ano_emissao_ac"].between(ANO_INI, ANO_FIM)]
(emitidos.groupby(["ano_emissao_ac", *dims, "setor", "decreto_420", "atividade"]).size()
 .rename("alvaras").reset_index().rename(columns={"ano_emissao_ac": "ano"})
 .to_parquet(DESTINO / "comerciais_emissoes.parquet", index=False))

# Fechamentos: alvarás encerrados entre 2015 e 2025, contados por ano e filtros.
fechados = com[com["ano_fechamento_ac"].between(ANO_INI, ANO_FIM)]
(fechados.groupby(["ano_fechamento_ac", *dims]).size()
 .rename("alvaras").reset_index().rename(columns={"ano_fechamento_ac": "ano"})
 .astype({"ano": int})
 .to_parquet(DESTINO / "comerciais_fechamentos.parquet", index=False))

# Situação: retrato atual de todos os alvarás (ativo ou não ativo), sem recorte de ano.
(com.groupby(["situacao", *dims]).size().rename("alvaras").reset_index()
 .to_parquet(DESTINO / "comerciais_situacao.parquet", index=False))

# ---- Lotes do SERC ------------------------------------------------------
# Cada linha da planilha é um lote dentro do SERC. Marca se o lote tem UIP, alvará e CVCO
# (verdadeiro/falso) e conta quantos lotes há em cada combinação de bairro, subsetor e zoneamento.
lotes = pd.read_excel(ORIGEM / "Lotes Serc 260923.xlsx")
(lotes.assign(uip=lotes["UIP"].notna(), com_alvara=lotes["Alvará"].notna(), com_cvco=lotes["CVCO"].notna())
 .groupby(["Bairro", "Subsetor", "Zoneamento sigla", "uip", "com_alvara", "com_cvco"], dropna=False).size()
 .rename("lotes").reset_index()
 .rename(columns={"Bairro": "bairro", "Subsetor": "subsetor", "Zoneamento sigla": "zoneamento"})
 .to_parquet(DESTINO / "lotes.parquet", index=False))

# ---- Resumo ------------------------------------------------------------------------
# Mostra na tela quais arquivos foram gravados, com o número de linhas e o tamanho de cada um.
print("Dados agregados gravados em", DESTINO)
for f in sorted(DESTINO.glob("*.parquet")):
    print(f"  {f.name}: {len(pd.read_parquet(f)):,} linhas, {f.stat().st_size/1024:.0f} KB")
