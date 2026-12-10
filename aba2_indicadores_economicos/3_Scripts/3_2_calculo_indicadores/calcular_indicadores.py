"""
calcular_indicadores.py: calcula os indicadores econômicos a partir das bases tratadas.

Aplica o que diz 2_Metadados/2_1_configuracoes/indicadores.yaml. Para cada indicador:
  1. confere a configuração (tipo, tabela, colunas, condições, áreas e linhas);
  2. marca como desconhecido todo valor anormal das colunas que ele usa: os da tabela de
     problemas do tratamento e os do seu "deixar_de_fora";
  3. avalia as condições de cada área e linha com três valores: verdadeiro, falso e
     desconhecido (NA). Um alvará que fica desconhecido sai do numerador e do denominador e é
     contado em deixados_de_fora;
  4. soma os alvarás em cada pedaço de mês.
No fim, grava valores_dos_indicadores.csv e resumo_dos_indicadores.json na pasta das tabelas
dos indicadores.

Nenhum indicador, coluna ou valor está escrito aqui: tudo vem do .yaml. Nada para a execução: um
indicador que não pode ser calculado fica de fora, e o que deu errado aparece no fim do relatório
e no topo do resumo. A única exceção é um dos .yaml não poder ser lido. Se nenhum indicador puder
ser calculado (ex.: sem as bases originais), o .csv e o resumo de antes ficam como estavam.
O CPF/CNPJ é lido só para achar o primeiro alvará de cada empresa: nunca é impresso nem gravado.

Para acrescentar uma regra de condição ou um tipo de cálculo: escreva a função e ponha uma linha
no dicionário da sua parte (CONDICOES, TIPOS).

Como rodar, da pasta do projeto:
    py -B 3_Scripts/3_2_calculo_indicadores/calcular_indicadores.py
"""

import datetime as dt
import json
import sys
from importlib import metadata
from pathlib import Path

import numpy as np
import pandas as pd
import pyarrow.parquet as pq
import yaml

PASTA_PROJETO = Path(__file__).resolve().parents[2]
ARQUIVO_CONFIGURACAO = PASTA_PROJETO / "2_Metadados" / "2_1_configuracoes" / "indicadores.yaml"
FORA_DA_SERIE, SEM_DATA = -1, -2     # posição de um alvará que não cai em nenhum pedaço
CHAVES_DO_INDICADOR = {"nome", "indicador", "formula", "unidade", "base_de_dados", "observacoes_ippuc",
                       "tipo", "tabela", "data", "fechamento", "areas", "linhas", "denominador",
                       "numerador", "deixar_de_fora", "notas"}


def mostrar(caminho):
    """O caminho a partir da pasta do projeto, com "/" em qualquer sistema, para imprimir e gravar
    no resumo (um caminho de fora dela fica inteiro)."""
    return (caminho.relative_to(PASTA_PROJETO) if caminho.is_relative_to(PASTA_PROJETO) else caminho).as_posix()


def ler_yaml(caminho):
    try:
        return yaml.safe_load(Path(caminho).read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as erro:
        raise SystemExit(f"PAROU: não foi possível ler {caminho}:\n{erro}")


# =============================================================================
# 1. LEITURA: as tabelas de "tabelas", só com as colunas que os indicadores usam.
#    Cada tabela vira um dicionário: df (os dados), problemas (pos, coluna, motivo: uma linha
#    por valor anormal) e desconhecido (coluna -> as linhas com valor anormal).
# =============================================================================
def nomes_de_condicoes(ind, config):
    """Os nomes de todas as condições que um indicador usa (áreas, linhas, numerador...)."""
    nomes = []
    for area in ind.get("areas") or []:
        nomes += (config.get("areas") or {}).get(area) or []
    for linha in ind.get("linhas") or []:
        nomes += ((config.get("linhas") or {}).get(linha) or {}).get("condicoes") or []
    for chave in ["denominador", "numerador", "deixar_de_fora"]:
        nomes += ind.get(chave) or []
    return list(dict.fromkeys(nomes))


def colunas_da_condicao(cond, tabela, precisa):
    """Anota em 'precisa' (tabela -> colunas) as colunas que uma condição lê, também em outras tabelas."""
    if not isinstance(cond, dict):
        return
    precisa.setdefault(tabela, set()).add(cond.get("coluna"))
    for regra, p in cond.items():
        if regra in ("na_tabela", "fora_da_tabela") and isinstance(p, dict):
            precisa.setdefault(p.get("tabela"), set()).add(p.get("coluna"))
            colunas_da_condicao(p.get("onde"), p.get("tabela"), precisa)
        elif regra == "primeiro_na_area" and isinstance(p, dict):
            precisa[tabela] |= {p.get("data"), p.get("desempate")}


def colunas_por_tabela(config):
    precisa = {}
    for ind in config["indicadores"].values():
        tabela = ind.get("tabela")
        precisa.setdefault(tabela, set()).update([ind.get("data"), ind.get("fechamento")])
        for nome in nomes_de_condicoes(ind, config):
            colunas_da_condicao((config.get("condicoes") or {}).get(nome), tabela, precisa)
    return {t: sorted(c for c in cols if isinstance(c, str)) for t, cols in precisa.items()}


def ler_base_tratada(nome_base, colunas, geral_tratamento):
    """Uma base tratada e a sua tabela de problemas (sem a coluna 'valor', que não é usada aqui)."""
    pasta = PASTA_PROJETO / geral_tratamento["pasta_bases_tratadas"]
    arquivo = nome_base + geral_tratamento["sufixo_base_tratada"]
    caminho = pasta / f"{arquivo}.parquet"
    caminho_problemas = pasta / f"{arquivo}{geral_tratamento['sufixo_problemas']}.parquet"
    for c in (caminho, caminho_problemas):
        if not c.is_file():
            raise FileNotFoundError(f"{mostrar(c)} não existe (rode o tratamento)")
    linha = geral_tratamento["coluna_linha"]
    existentes = pq.read_schema(caminho).names
    df = pd.read_parquet(caminho, columns=[linha] + [c for c in colunas if c in existentes and c != linha])
    problemas = pd.read_parquet(caminho_problemas, columns=[linha, "coluna", "motivo"])
    problemas = problemas[problemas["coluna"].astype(str).isin(df.columns)]
    pos = pd.Index(df[linha]).get_indexer(problemas[linha])
    problemas = pd.DataFrame({"pos": pos, "coluna": problemas["coluna"].astype(str).to_numpy(),
                              "motivo": problemas["motivo"].astype(str).to_numpy()})
    return df, problemas[problemas["pos"] >= 0].reset_index(drop=True), caminho


def ler_tabela_de_referencia(ref, colunas):
    """Um .csv de 2_0 lido como no tratamento: tudo como texto, e só um campo vazio é vazio."""
    caminho = PASTA_PROJETO / ref["arquivo"]
    df = pd.read_csv(caminho, sep=ref.get("separador", ","), dtype=str, keep_default_na=False,
                     na_values=[""], encoding="utf-8", usecols=lambda c: c in colunas)
    return df, pd.DataFrame({"pos": pd.Series(dtype="int64"), "coluna": "", "motivo": ""}), caminho


def ler_tabelas(config, tratamento, resumo):
    tabelas = {}
    precisa = colunas_por_tabela(config)
    for nome, t in config["tabelas"].items():
        try:
            if "base_tratada" in t:
                df, problemas, caminho = ler_base_tratada(t["base_tratada"], precisa.get(nome, []),
                                                          tratamento["geral"])
            else:
                ref = (tratamento.get("tabelas_de_referencia") or {}).get(t.get("tabela_de_referencia"))
                if ref is None:
                    raise KeyError(f"{t.get('tabela_de_referencia')!r} não está em tabelas_de_referencia"
                                   f" do .yaml do tratamento")
                df, problemas, caminho = ler_tabela_de_referencia(ref, precisa.get(nome, []))
        except (OSError, KeyError, ValueError) as erro:
            resumo["o_que_deu_errado"].append(f"tabela {nome}: não foi lida: {erro}")
            print(f"  tabela {nome}: NÃO LIDA: {erro}")
            continue
        desconhecido = {c: np.zeros(len(df), bool) for c in df.columns}
        for coluna, grupo in problemas.groupby("coluna"):
            desconhecido[coluna][grupo["pos"].to_numpy()] = True
        tabelas[nome] = {"nome": nome, "df": df, "problemas": problemas, "desconhecido": desconhecido}
        resumo["entradas"][nome] = {"arquivo": mostrar(caminho), "linhas": len(df)}
        print(f"  tabela {nome}: {len(df):,} linhas, {df.shape[1]} colunas, de {mostrar(caminho)}")
    return tabelas


# =============================================================================
# 2. CONDIÇÕES: uma função por regra do .yaml. Cada uma devolve (resultado, extra):
#    resultado = True/False por linha, NA onde não se sabe; extra = as linhas que a própria
#    regra deixou desconhecidas, com o motivo (ou None). O valor anormal da coluna da condição
#    vira NA em avaliar(), para todas as regras.
#    ctx: a tabela (tab), os seus desconhecidos (desc), a área (area: só para primeiro_na_area),
#    as outras tabelas, os avisos e o cache.
# =============================================================================
def tem_valores(ctx, coluna, valores):
    serie = ctx["tab"]["df"][coluna]
    if pd.api.types.is_datetime64_any_dtype(serie):
        valores = [pd.Timestamp(v) for v in valores]
    for v in valores:
        if not serie.isin([v]).any():
            ctx["avisos"].add(f"tabela {ctx['tab']['nome']}, coluna {coluna}: o valor {v!r} de uma"
                              f" condição não aparece na coluna")
    return pd.Series(serie.isin(valores).to_numpy(), dtype="boolean"), None


def preenchida(ctx, coluna, sim):
    cheia = ctx["tab"]["df"][coluna].notna().to_numpy()
    return pd.Series(cheia if sim else ~cheia, dtype="boolean"), None


def procurar(ctx, coluna, p, dentro):
    """na_tabela (dentro=True) e fora_da_tabela (dentro=False). Uma linha da outra tabela com valor
    anormal (na chave ou no 'onde') não decide nada: o valor que só aparece nela fica desconhecido."""
    outra = ctx["tabelas"][p["tabela"]]
    ctx_outra = dict(ctx, tab=outra, desc=outra["desconhecido"], area=None, chave=(outra["nome"],))
    chave = outra["df"][p["coluna"]]
    certa = ~outra["desconhecido"][p["coluna"]]
    escolhida = np.ones(len(chave), bool)
    if p.get("onde"):
        onde, _ = avaliar(p["onde"], ctx_outra)
        certa &= onde.notna().to_numpy()
        escolhida = onde.fillna(False).to_numpy(bool)
    boas = chave[certa & escolhida].dropna().unique()
    incertas = chave[~certa].dropna().unique()
    serie = ctx["tab"]["df"][coluna]
    achou = serie.isin(boas).to_numpy()
    duvida = ~achou & serie.isin(incertas).to_numpy()
    resultado = pd.Series(achou if dentro else ~achou, dtype="boolean").mask(duvida)
    extra = (pd.DataFrame({"pos": np.flatnonzero(duvida), "coluna": coluna,
                           "motivo": f"incerto_em_{p['tabela']}"}) if duvida.any() else None)
    return resultado, extra


def na_tabela(ctx, coluna, p):
    return procurar(ctx, coluna, p, dentro=True)


def fora_da_tabela(ctx, coluna, p):
    return procurar(ctx, coluna, p, dentro=False)


def primeiro_na_area(ctx, coluna, p):
    """O primeiro alvará de cada valor (ex.: CPF/CNPJ) na área: o de data mais antiga; na mesma
    data, o de menor 'desempate'. Fica desconhecido se o mesmo valor tem um alvará que pode estar
    na área e cuja data (ou desempate) não se sabe, e que por isso pode ter vindo antes."""
    df, desc = ctx["tab"]["df"], ctx["desc"]
    tabela = pd.DataFrame({
        "valor": df[coluna].mask(desc[coluna]),
        "data": df[p["data"]].mask(desc[p["data"]]),
        "desempate": pd.to_numeric(df[p["desempate"]].mask(desc[p["desempate"]]), errors="coerce")})
    area = ctx["area"] if ctx["area"] is not None else pd.Series(True, index=df.index, dtype="boolean")
    pode_estar = area.fillna(True).to_numpy(bool) & tabela["valor"].notna().to_numpy()
    certa = (pode_estar & area.fillna(False).to_numpy(bool) & tabela["data"].notna().to_numpy()
             & tabela["desempate"].notna().to_numpy())
    incerta = pode_estar & ~certa
    primeiras = tabela[certa].sort_values(["data", "desempate"], kind="stable").drop_duplicates("valor")

    resultado = pd.Series(False, index=df.index, dtype="boolean")
    resultado[incerta] = pd.NA
    resultado.loc[primeiras.index] = True
    junta = tabela[incerta].merge(primeiras, on="valor", suffixes=("", "_1o"))
    antes = (junta["data"].isna() | junta["desempate"].isna() | (junta["data"] < junta["data_1o"])
             | ((junta["data"] == junta["data_1o"]) & (junta["desempate"] < junta["desempate_1o"])))
    duvidosas = primeiras.index[primeiras["valor"].isin(junta.loc[antes.to_numpy(bool), "valor"])]
    resultado.loc[duvidosas] = pd.NA
    extra = (pd.DataFrame({"pos": duvidosas.to_numpy(), "coluna": coluna,
                           "motivo": "pode_haver_alvara_anterior"}) if len(duvidosas) else None)
    return resultado, extra


CONDICOES = {   # regra do .yaml: função
    "valores": tem_valores,
    "preenchida": preenchida,
    "na_tabela": na_tabela,
    "fora_da_tabela": fora_da_tabela,
    "primeiro_na_area": primeiro_na_area,
}


def avaliar(cond, ctx):
    """Aplica a regra de uma condição; o valor anormal da sua coluna vira NA."""
    regra = next(k for k in cond if k != "coluna")
    resultado, extra = CONDICOES[regra](ctx, cond["coluna"], cond[regra])
    return resultado.mask(ctx["desc"][cond["coluna"]]), extra


def todas(nomes, ctx):
    """'E' de várias condições (pelo nome), com três valores: False & NA = False, True & NA = NA.
    Devolve o resultado e a lista dos 'extra'. O resultado de cada condição fica no cache."""
    resultado = pd.Series(True, index=ctx["tab"]["df"].index, dtype="boolean")
    extras = []
    for nome in nomes:
        chave = ctx["chave"] + (nome,)
        if chave not in ctx["cache"]:
            ctx["cache"][chave] = avaliar(ctx["condicoes"][nome], ctx)
        parte, extra = ctx["cache"][chave]
        resultado = resultado & parte
        if extra is not None:
            extras.append(extra)
    return resultado, extras


# =============================================================================
# 3. PEDAÇOS DE MÊS: cada mês da série; um mês com um marco dentro vira dois pedaços.
# =============================================================================
def pedacos_de_mes(inicio, fim, datas_dos_marcos):
    cortes = {inicio, *pd.date_range(inicio, fim, freq="MS")}
    cortes |= {d for d in datas_dos_marcos if inicio < d <= fim}
    primeiro = pd.DatetimeIndex(sorted(cortes)).as_unit("us")
    ultimo = pd.DatetimeIndex(list(primeiro[1:] - pd.Timedelta(days=1)) + [fim]).as_unit("us")
    return pd.DataFrame({"primeiro_dia": primeiro, "ultimo_dia": ultimo})


def lugar(datas, pedacos):
    """O número do pedaço de cada data; FORA_DA_SERIE se ela não cai em nenhum, SEM_DATA se é vazia."""
    d = datas.to_numpy(dtype="datetime64[us]")
    inicio = pedacos["primeiro_dia"].to_numpy(dtype="datetime64[us]")
    fim = pedacos["ultimo_dia"].to_numpy(dtype="datetime64[us]")
    pos = np.searchsorted(inicio, d, side="right") - 1
    sem_data = np.isnat(d)
    dentro = ~sem_data & (pos >= 0)
    dentro[dentro] = d[dentro] <= fim[pos[dentro]]
    return np.where(sem_data, SEM_DATA, np.where(dentro, pos, FORA_DA_SERIE))


def somar(pos, contar, n):
    """Quantas linhas marcadas em 'contar' caem em cada um dos n pedaços."""
    return np.bincount(pos[contar & (pos >= 0)], minlength=n)


def bloco(pedacos, numerador, denominador, deixados, marco=None):
    tabela = pedacos.copy()
    tabela["marco"] = marco
    tabela["numerador"], tabela["denominador"], tabela["deixados_de_fora"] = numerador, denominador, deixados
    return tabela


# =============================================================================
# 4. TIPOS DE CÁLCULO: uma função por tipo do .yaml. Cada uma recebe as máscaras de três
#    valores da linha e da área (m: base, den, num; data e fechamento com NaT onde não se sabe)
#    e devolve uma lista de resultados: (bloco de linhas do .csv, máscara dos deixados de fora
#    na série, máscara dos que ficam sem data).
# =============================================================================
def contar(ind, linha, m, pedacos, marcos):
    """contagem e razao: cada alvará no pedaço da sua data."""
    razao = ind["tipo"] == "razao"
    num, den = m["num"], m["den"]
    conta_num = num.fillna(False).to_numpy(bool)
    conta_den = den.fillna(False).to_numpy(bool) & num.notna().to_numpy()
    deixado = num.isna().to_numpy() | (den.isna().to_numpy() if razao else False)
    pos = lugar(m["data"], pedacos)
    n = len(pedacos)
    sem_data = (conta_num | (conta_den if razao else False) | deixado) & (pos == SEM_DATA)
    tabela = bloco(pedacos, somar(pos, conta_num, n), somar(pos, conta_den, n) if razao else pd.NA,
                   somar(pos, deixado, n))
    return [(tabela, deixado & (pos >= 0), sem_data)]


def aberto(m, dia, inclusive):
    """Aberto no dia: fechamento vazio (aceito pelo tratamento) ou depois do dia (ou no dia, se
    inclusive). NA onde a data de fechamento é anormal."""
    fech = m["fechamento"]
    depois = (fech >= dia) if inclusive else (fech > dia)
    return pd.Series((fech.isna() | depois).to_numpy(), dtype="boolean").mask(m["fechamento_desconhecido"])


def permanencia(ind, linha, m, pedacos, marcos):
    """Para cada marco com dados depois dele: denominador = os emitidos antes do marco e abertos
    no dia do marco; numerador = destes, os abertos no último dia de cada pedaço a partir dele."""
    resultados = []
    for marco in marcos:
        depois = pedacos[pedacos["primeiro_dia"] >= marco["data"]].reset_index(drop=True)
        if depois.empty:
            continue
        antes = pd.Series((m["data"] < marco["data"]).to_numpy(), dtype="boolean").mask(m["data"].isna())
        den = m["den"] & antes & aberto(m, marco["data"], inclusive=True)
        sel = m["num"] & antes
        nums = [sel & aberto(m, dia, inclusive=False) for dia in depois["ultimo_dia"]]
        conta_den = den.fillna(False).to_numpy(bool) & nums[0].notna().to_numpy()
        deixado = den.isna().to_numpy() | (den.fillna(False).to_numpy(bool) & nums[0].isna().to_numpy())
        numerador = [int((n & den).fillna(False).sum()) for n in nums]
        tabela = bloco(depois, numerador, int(conta_den.sum()), int(deixado.sum()), marco=marco["id"])
        resultados.append((tabela, deixado, np.zeros(len(deixado), bool)))   # sem pedaço por data
    return resultados


def sobrevivencia(ind, linha, m, pedacos, marcos):
    """Cada alvará no pedaço do dia em que completa 'anos' anos de emitido; sobreviveu se não
    fechou até esse dia (fechar no próprio dia conta como fechado)."""
    aniversario = m["data"] + pd.DateOffset(years=int(linha["anos"]))
    fechou = (m["fechamento"] <= aniversario).to_numpy()
    sobreviveu = pd.Series(~fechou, dtype="boolean").mask(m["fechamento_desconhecido"])
    return contar(dict(ind, tipo="razao"), linha, dict(m, num=m["num"] & sobreviveu, data=aniversario),
                  pedacos, marcos)


TIPOS = {   # tipo do .yaml: função
    "contagem": contar,
    "razao": contar,
    "permanencia": permanencia,
    "sobrevivencia": sobrevivencia,
}


# =============================================================================
# 5. UM INDICADOR
# =============================================================================
def erros_da_condicao(nome, cond, tabela, tabelas):
    """Os erros de uma condição aplicada a uma tabela: regra que não existe, coluna que falta..."""
    if not isinstance(cond, dict) or "coluna" not in cond:
        return [f"condição {nome}: falta 'coluna'"]
    erros = []
    regras = [k for k in cond if k != "coluna"]
    if len(regras) != 1 or regras[0] not in CONDICOES:
        return [f"condição {nome}: precisa de uma regra de {sorted(CONDICOES)}; tem {regras}"]
    if cond["coluna"] not in tabela["df"].columns:
        erros.append(f"condição {nome}: a coluna {cond['coluna']!r} não está na tabela {tabela['nome']}")
    regra, p = regras[0], cond[regras[0]]
    if regra in ("na_tabela", "fora_da_tabela"):
        if not isinstance(p, dict) or p.get("tabela") not in tabelas:
            erros.append(f"condição {nome}: a tabela {p.get('tabela') if isinstance(p, dict) else p!r}"
                         f" não existe ou não foi lida")
        else:
            if p.get("coluna") not in tabelas[p["tabela"]]["df"].columns:
                erros.append(f"condição {nome}: a coluna {p.get('coluna')!r} não está na tabela {p['tabela']}")
            if p.get("onde"):
                erros += erros_da_condicao(f"{nome} (onde)", p["onde"], tabelas[p["tabela"]], tabelas)
    elif regra == "primeiro_na_area":
        for chave in ("data", "desempate"):
            if not isinstance(p, dict) or p.get(chave) not in tabela["df"].columns:
                erros.append(f"condição {nome}: primeiro_na_area precisa de {chave!r}, uma coluna da"
                             f" tabela {tabela['nome']}")
    elif regra == "valores" and not isinstance(p, list):
        erros.append(f"condição {nome}: 'valores' precisa ser uma lista")
    return erros


def erros_do_indicador(ind, config, tabelas):
    erros = [f"chave desconhecida {c!r}" for c in ind if c not in CHAVES_DO_INDICADOR]
    if ind.get("tipo") not in TIPOS:
        erros.append(f"o tipo {ind.get('tipo')!r} não existe (tipos: {sorted(TIPOS)})")
    if ind.get("tipo") == "contagem" and ind.get("denominador"):
        erros.append("uma contagem não tem denominador")
    if ind.get("tabela") not in tabelas:
        return erros + [f"a tabela {ind.get('tabela')!r} não existe em 'tabelas' ou não foi lida"]
    tabela = tabelas[ind["tabela"]]
    datas = ["data"] + (["fechamento"] if ind.get("tipo") in ("permanencia", "sobrevivencia") else [])
    for chave in datas:
        coluna = ind.get(chave)
        if coluna not in tabela["df"].columns:
            erros.append(f"{chave}: a coluna {coluna!r} não está na tabela {tabela['nome']}")
        elif not pd.api.types.is_datetime64_any_dtype(tabela["df"][coluna]):
            erros.append(f"{chave}: a coluna {coluna!r} não é uma data")
    for chave, onde in (("areas", "areas"), ("linhas", "linhas")):
        if not ind.get(chave):
            erros.append(f"falta '{chave}'")
        erros += [f"{chave}: {n!r} não existe em '{onde}'" for n in ind.get(chave) or []
                  if n not in (config.get(onde) or {})]
    if ind.get("tipo") == "sobrevivencia":
        erros += [f"linha {n}: falta 'anos' (um número inteiro)" for n in ind.get("linhas") or []
                  if not isinstance(((config.get("linhas") or {}).get(n) or {}).get("anos"), int)]
    for nome in nomes_de_condicoes(ind, config):
        if nome not in (config.get("condicoes") or {}):
            erros.append(f"a condição {nome!r} não existe em 'condicoes'")
        else:
            erros += erros_da_condicao(nome, config["condicoes"][nome], tabela, tabelas)
    return erros


def colunas_usadas(nomes, ind, config):
    """As colunas da tabela do indicador que uma combinação de condições usa."""
    usadas = [ind["data"]] + ([ind["fechamento"]] if ind.get("fechamento") else [])
    for nome in nomes:
        cond = config["condicoes"][nome]
        usadas.append(cond["coluna"])
        if "primeiro_na_area" in cond:
            usadas += [cond["primeiro_na_area"]["data"], cond["primeiro_na_area"]["desempate"]]
    return list(dict.fromkeys(usadas))


def por_coluna_e_motivo(deixado, usadas, problemas, extras):
    """Quantos alvarás deixados de fora têm cada valor anormal (um alvará com dois conta nos dois)."""
    p = pd.concat([problemas[problemas["coluna"].isin(usadas)], *extras], ignore_index=True)
    p = p[deixado[p["pos"].to_numpy()]]
    contagem = {}
    for (coluna, motivo), n in p.groupby(["coluna", "motivo"]).size().items():
        contagem.setdefault(coluna, {})[motivo] = int(n)
    return contagem


def calcular_indicador(id_ind, ind, config, tabelas, marcos, avisos, cache):
    """Calcula um indicador; devolve (as linhas do .csv, o resumo do indicador)."""
    tabela = tabelas[ind["tabela"]]
    df = tabela["df"]
    deixar = tuple(ind.get("deixar_de_fora") or [])
    ctx = {"tab": tabela, "desc": tabela["desconhecido"], "area": None, "tabelas": tabelas,
           "avisos": avisos, "cache": cache, "condicoes": config["condicoes"], "chave": (tabela["nome"],)}

    # os valores anormais só deste indicador (deixar_de_fora)
    desc, problemas = dict(tabela["desconhecido"]), [tabela["problemas"]]
    for nome in deixar:
        marcar, _ = todas([nome], ctx)
        marcar = marcar.fillna(False).to_numpy(bool)
        coluna = config["condicoes"][nome]["coluna"]
        desc[coluna] = desc[coluna] | marcar
        problemas.append(pd.DataFrame({"pos": np.flatnonzero(marcar), "coluna": coluna, "motivo": nome}))
    problemas = pd.concat(problemas, ignore_index=True)
    ctx.update(desc=desc, chave=(tabela["nome"], deixar))

    data = df[ind["data"]].mask(desc[ind["data"]])
    conhecidas = data.dropna()
    inicio = pd.Timestamp(config["geral"]["inicio_das_series"])
    pedacos = pedacos_de_mes(inicio, conhecidas.max(), [mc["data"] for mc in marcos])
    base_m = {"data": data}
    if ind.get("fechamento"):
        base_m["fechamento"] = df[ind["fechamento"]].mask(desc[ind["fechamento"]])
        base_m["fechamento_desconhecido"] = desc[ind["fechamento"]]

    linhas_csv, resultados = [], []
    for nome_area in ind["areas"]:
        ctx_area = dict(ctx, chave=ctx["chave"] + (nome_area,))
        area, extras_area = todas(config["areas"][nome_area], dict(ctx_area, chave=ctx["chave"] + ("",)))
        ctx_area["area"] = area
        for id_linha in ind["linhas"]:
            linha = config["linhas"][id_linha]
            base, extras_linha = todas(linha.get("condicoes") or [], ctx_area)
            den, extras_den = todas(ind.get("denominador") or [], ctx_area)
            num, extras_num = todas(ind.get("numerador") or [], ctx_area)
            m = dict(base_m, den=area & base & den)
            m["num"] = m["den"] & num
            nomes = (config["areas"][nome_area] + (linha.get("condicoes") or [])
                     + (ind.get("denominador") or []) + (ind.get("numerador") or []))
            usadas = colunas_usadas(nomes, ind, config)
            extras = extras_area + extras_linha + extras_den + extras_num
            for tabela_csv, deixado, sem_data in TIPOS[ind["tipo"]](ind, linha, m, pedacos, marcos):
                tabela_csv.insert(0, "area", nome_area)
                tabela_csv.insert(0, "linha", id_linha)
                tabela_csv.insert(0, "indicador", id_ind)
                linhas_csv.append(tabela_csv)
                ultimo = tabela_csv.iloc[-1]
                resultados.append({
                    "linha": id_linha, "area": nome_area, "marco": tabela_csv["marco"].iloc[0],
                    "colunas_usadas": usadas,
                    "numerador": int(ultimo["numerador"] if ind["tipo"] == "permanencia"
                                     else tabela_csv["numerador"].sum()),
                    "denominador": (None if ind["tipo"] == "contagem" else
                                    int(ultimo["denominador"] if ind["tipo"] == "permanencia"
                                        else tabela_csv["denominador"].sum())),
                    "deixados_de_fora": int(ultimo["deixados_de_fora"] if ind["tipo"] == "permanencia"
                                            else tabela_csv["deixados_de_fora"].sum()),
                    "deixados_por_coluna_e_motivo": por_coluna_e_motivo(deixado, usadas, problemas, extras),
                    "sem_data": int(sem_data.sum()),
                    "sem_data_por_motivo": por_coluna_e_motivo(sem_data, [ind["data"]], problemas, [])
                                           .get(ind["data"], {})})
    resumo = {"calculado": True, "tipo": ind["tipo"], "tabela": ind["tabela"],
              "periodo": {"primeiro_dia": f"{pedacos['primeiro_dia'].iloc[0]:%Y-%m-%d}",
                          "ultimo_dia": f"{pedacos['ultimo_dia'].iloc[-1]:%Y-%m-%d}",
                          "pedacos": len(pedacos)},
              "resultados": resultados}
    return linhas_csv, resumo


def imprimir(id_ind, ind, resumo):
    """O relatório de um indicador: uma linha por linha do gráfico e área (e marco)."""
    print(f"\n{id_ind} ({ind['tipo']}): {ind.get('nome')}")
    print(f"  período: {resumo['periodo']['primeiro_dia']} a {resumo['periodo']['ultimo_dia']},"
          f" {resumo['periodo']['pedacos']} pedaços de mês")
    tabela = pd.DataFrame(resumo["resultados"]).drop(
        columns=["colunas_usadas", "deixados_por_coluna_e_motivo", "sem_data_por_motivo"])
    if tabela["marco"].isna().all():
        tabela = tabela.drop(columns="marco")
    if ind["tipo"] == "contagem":
        tabela = tabela.drop(columns="denominador")
    print("  " + tabela.to_string(index=False).replace("\n", "\n  "))
    if ind["tipo"] == "permanencia":
        print("  (permanencia: numerador e denominador do último pedaço de cada marco)")
    for r in resumo["resultados"]:
        motivos = "; ".join(f"{c} {m} {n:,}" for c, ms in r["deixados_por_coluna_e_motivo"].items()
                            for m, n in ms.items())
        if motivos:
            print(f"  deixados de fora, {r['linha']} / {r['area']}"
                  + (f" / {r['marco']}" if r["marco"] else "") + f": {motivos}")


# =============================================================================
# 6. TODOS OS INDICADORES
# =============================================================================
def gravar_csv(valores, caminho, geral, colunas):
    """Grava o .csv, relê com os dtypes de 'colunas' e compara. Devolve um aviso, se diferente."""
    caminho.parent.mkdir(parents=True, exist_ok=True)
    valores.to_csv(caminho, sep=geral["separador"], index=False, encoding=geral["codificacao"],
                   date_format="%Y-%m-%d")
    datas = [c for c, t in colunas.items() if t.startswith("datetime")]
    relido = pd.read_csv(caminho, sep=geral["separador"], encoding=geral["codificacao"],
                         keep_default_na=False, na_values=[""], parse_dates=datas,
                         dtype={c: t for c, t in colunas.items() if c not in datas}).astype(colunas)
    try:
        pd.testing.assert_frame_equal(valores.reset_index(drop=True), relido)
    except AssertionError as erro:
        return f"{caminho.name}: o arquivo relido não é igual ao gravado ({erro})"
    print(f"\ngravado {mostrar(caminho)} ({len(valores):,} linhas); relido: igual")


def main(arquivo_configuracao=ARQUIVO_CONFIGURACAO):
    """Calcula tudo, grava o .csv e o resumo, e devolve o resumo (rodar_tudo.py o usa)."""
    inicio = dt.datetime.now()
    print(f"calcular_indicadores.py | {inicio:%Y-%m-%d %H:%M}")
    config = ler_yaml(arquivo_configuracao)
    geral = config["geral"]
    tratamento = ler_yaml(PASTA_PROJETO / geral["configuracao_do_tratamento"])
    colunas = {c: d["dtype"] for c, d in geral["colunas_do_arquivo_valores"].items()}

    resumo = {"o_que_deu_errado": [], "executado_em": f"{inicio:%Y-%m-%d %H:%M}",
              "versoes": {"python": sys.version.split()[0],
                          **{p: metadata.version(p) for p in ["pandas", "numpy", "pyarrow", "pyyaml"]}},
              "entradas": {}, "indicadores": {}, "saidas": []}
    arquivo_tratamento = (PASTA_PROJETO / tratamento["geral"]["pasta_bases_tratadas"]
                          / tratamento["geral"]["arquivo_resumo"])
    if arquivo_tratamento.is_file():
        resumo["entradas"]["tratamento_executado_em"] = json.loads(
            arquivo_tratamento.read_text(encoding="utf-8")).get("executado_em")
    else:
        resumo["o_que_deu_errado"].append(f"{mostrar(arquivo_tratamento)} não existe")

    print("\nLEITURA")
    tabelas = ler_tabelas(config, tratamento, resumo)
    marcos = sorted(({**mc, "data": pd.Timestamp(mc["data"])} for mc in config.get("marcos") or []),
                    key=lambda mc: mc["data"])
    avisos, cache, linhas_csv = set(), {}, []

    print("\n" + "=" * 100 + "\nINDICADORES\n" + "=" * 100)
    for id_ind, ind in config["indicadores"].items():
        erros = erros_do_indicador(ind, config, tabelas)
        if erros:
            print(f"\n{id_ind}: NÃO CALCULADO: " + "; ".join(erros))
            resumo["indicadores"][id_ind] = {"calculado": False, "erros": erros}
            resumo["o_que_deu_errado"].append(f"{id_ind}: NÃO CALCULADO: " + "; ".join(erros))
            continue
        linhas, resumo_ind = calcular_indicador(id_ind, ind, config, tabelas, marcos, avisos, cache)
        linhas_csv += linhas
        resumo["indicadores"][id_ind] = resumo_ind
        imprimir(id_ind, ind, resumo_ind)
        sem_pedacos = [mc["id"] for mc in marcos if ind["tipo"] == "permanencia"
                       and mc["id"] not in {r["marco"] for r in resumo_ind["resultados"]}]
        if sem_pedacos:
            print(f"  marcos sem dados depois deles (ficam sem linhas): {', '.join(sem_pedacos)}")
    resumo["o_que_deu_errado"] += [f"aviso: {a}" for a in sorted(avisos)]

    pasta = PASTA_PROJETO / geral["pasta_tabelas_indicadores"]
    arquivo_valores, arquivo_resumo = pasta / geral["arquivo_valores"], pasta / geral["arquivo_resumo"]
    if not linhas_csv:      # nada calculado: um .csv vazio apagaria os números de antes
        resumo["o_que_deu_errado"].append(f"nenhum indicador calculado: os arquivos de {mostrar(pasta)}"
                                          f" não foram trocados")
    else:
        valores = pd.concat(linhas_csv, ignore_index=True)[list(colunas)].astype(colunas)
        aviso = gravar_csv(valores, arquivo_valores, geral, colunas)
        if aviso:
            resumo["o_que_deu_errado"].append(aviso)
        resumo["saidas"] = [mostrar(arquivo_valores), mostrar(arquivo_resumo)]
        arquivo_resumo.write_text(json.dumps(resumo, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"resumo gravado em {mostrar(arquivo_resumo)}")

    print("\n" + "=" * 100 + "\nRESUMO\n" + "=" * 100)
    feitos = [i for i, r in resumo["indicadores"].items() if r["calculado"]]
    print(f"  calculados: {len(feitos)} de {len(resumo['indicadores'])} ({', '.join(feitos)})")
    print("O que deu errado:" if resumo["o_que_deu_errado"] else "O que deu errado: nada.")
    for texto in resumo["o_que_deu_errado"]:
        print(f"  - {texto}")
    return resumo


if __name__ == "__main__":
    main()
