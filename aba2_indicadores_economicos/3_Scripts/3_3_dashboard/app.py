"""
app.py: o painel dos indicadores econômicos, em Plotly Dash.

O painel SÓ LÊ: os números vêm do .csv de valores (1_Dados/1_3_tabelas_indicadores) e os textos,
do indicadores.yaml; a aparência, do painel.yaml e de assets/estilo.css. Ele não calcula nada a
partir das bases: só junta os pedaços de mês do período escolhido. Assim, os números do painel são
os mesmos que qualquer outra ferramenta lê no .csv.

Como um período é calculado
    O .csv tem uma linha por pedaço de mês (um mês com um marco dentro tem dois pedaços).
    Escolhendo os meses à mão (De / Até), entram os meses inteiros; com um atalho, entram
    exatamente os dias do atalho (ex.: "Antes do marco" com a LC 150 vai até 17/12/2025).
    Cada tipo de indicador junta os pedaços do período assim:
      * contagem: soma os pedaços;
      * razão e sobrevivência: soma os numeradores e os denominadores e divide no fim (nunca
        soma porcentagens). Na sobrevivência, cada mês é o mês em que os alvarás completam os
        anos da linha;
      * permanência: não soma. O valor é o ponto da curva do marco escolhido no último dia do
        período; um período que termina antes do marco não tem valor.
    Os cartões, os gráficos, as observações e a tabela mostram só o período escolhido.

Nada para o painel: uma diferença entre o .csv e o indicadores.yaml é impressa como
AVISO, e o painel abre com o que os dois têm em comum. Ele só não abre sem o .csv ou com a porta
em uso.

Como abrir, da pasta do projeto:
    py -B 3_Scripts/3_3_dashboard/app.py
    e abra no navegador o endereço que ele imprime (a porta está no painel.yaml).
"""

import math
import socket
from pathlib import Path

import pandas as pd
import plotly.graph_objects as go
import yaml
from dash import Dash, Input, Output, State, ctx, dcc, html, no_update

PASTA_PROJETO = Path(__file__).resolve().parents[2]
ARQUIVO_CONFIGURACAO = PASTA_PROJETO / "2_Metadados" / "2_1_configuracoes" / "painel.yaml"
COMANDO_RODAR_TUDO = "py -B 3_Scripts/rodar_tudo.py"

# Os tipos de indicador que o painel sabe mostrar (os de TIPOS em calcular_indicadores.py). Um tipo
# novo precisa de uma regra aqui para juntar os pedaços de um período.
TIPOS_PORCENTAGEM = ("razao", "sobrevivencia")    # 100 x soma dos numeradores / soma dos denominadores
TIPOS_CONHECIDOS = ("contagem", *TIPOS_PORCENTAGEM, "permanencia")


def ler_yaml(caminho):
    try:
        return yaml.safe_load(Path(caminho).read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as erro:
        raise SystemExit(f"PAROU: não foi possível ler {caminho}:\n{erro}")


# =============================================================================
# 1. CONFIGURAÇÕES: painel.yaml e indicadores.yaml
# =============================================================================
PAINEL = ler_yaml(ARQUIVO_CONFIGURACAO)
CONFIG = ler_yaml(PASTA_PROJETO / PAINEL["configuracao_dos_indicadores"])
GRAFICO = PAINEL["grafico"]
COR = GRAFICO["cores"]
AREA_SEPARADA = PAINEL["area_com_grafico_proprio"]
JANELA_OBSERVACOES = PAINEL["observacoes"]["janela_meses"]
QUANTAS_OBSERVACOES = PAINEL["observacoes"]["quantas"]
AVISOS = []      # as diferenças entre o .csv e os .yaml: impressas quando o painel abre


# =============================================================================
# 2. OS DADOS
# =============================================================================
def numero(n):
    """Um número com o ponto dos milhares, como se escreve em português: 62156 -> '62.156'."""
    return f"{int(n):,}".replace(",", ".")


def porcentagem(p):
    """Uma porcentagem com uma casa e a vírgula: 9.2056 -> '9,2%'."""
    return f"{p:.1f}%".replace(".", ",")


def data_br(d):
    return f"{pd.Timestamp(d):%d/%m/%Y}"


def mes_br(mes):
    """'2025-12' -> '12/2025'."""
    return f"{mes[5:]}/{mes[:4]}"


def ler_valores(geral):
    """O .csv de valores, com o dtype de cada coluna de indicadores.yaml (colunas_do_arquivo_valores)."""
    caminho = PASTA_PROJETO / geral["pasta_tabelas_indicadores"] / geral["arquivo_valores"]
    if not caminho.is_file():
        raise SystemExit(f"PAROU: {caminho.relative_to(PASTA_PROJETO).as_posix()} não existe."
                         f" Rode antes: {COMANDO_RODAR_TUDO}")
    colunas = {c: d["dtype"] for c, d in geral["colunas_do_arquivo_valores"].items()}
    datas = [c for c, t in colunas.items() if t.startswith("datetime")]
    return pd.read_csv(caminho, sep=geral["separador"], encoding=geral["codificacao"], keep_default_na=False,
                       na_values=[""], parse_dates=datas,
                       dtype={c: t for c, t in colunas.items() if c not in datas}).astype(colunas)


def com_os_meses(valores):
    """
    Acrescenta a cada pedaço de mês as colunas que o painel mostra:
        mes                     "2025-12"
        parte                   "mês inteiro", "dias 01 a 17" (mês partido por um marco), "dia 31"
        mes_completo_nos_dados  False no último mês, se os dados terminam antes do fim dele
    """
    p, u = valores["primeiro_dia"], valores["ultimo_dia"]
    fim_do_mes = p + pd.offsets.MonthEnd(0)       # MonthEnd(0): o último dia do mês da data
    inteiro = (p.dt.day == 1) & (u == fim_do_mes)
    valores["mes"] = p.dt.strftime("%Y-%m")
    valores["parte"] = ["mês inteiro" if i else (f"dia {a.day:02d}" if a == b else f"dias {a.day:02d} a {b.day:02d}")
                        for i, a, b in zip(inteiro, p, u)]
    valores["mes_completo_nos_dados"] = (fim_do_mes <= u.max()).to_numpy()
    return valores


def atalhos(pedacos, marcos, meses_ultimos):
    """
    Os atalhos do período, calculados dos pedaços (isto é, dos dados) e dos marcos: quando chega
    um extrato novo, "Depois do marco" e "Últimos N meses" andam sozinhos. Uma linha por atalho:
    id, nome, primeiro_dia, ultimo_dia, disponivel (False: ainda sem dados) e observacao.
    """
    inicio, fim = pedacos["primeiro_dia"].iloc[0], pedacos["ultimo_dia"].iloc[-1]
    dfim, um_dia = data_br(fim), pd.Timedelta(days=1)
    linhas = [{"id": "todo_periodo", "nome": "Todo o período", "primeiro_dia": inicio, "ultimo_dia": fim,
               "disponivel": True, "observacao": None}]
    for id_marco, m in marcos.iterrows():
        antes_fim = m["data"] - um_dia
        linhas.append({"id": f"antes_{id_marco}", "nome": f"Antes do marco ({m['nome']})", "primeiro_dia": inicio,
                       "ultimo_dia": min(antes_fim, fim), "disponivel": bool(m["data"] > inicio),
                       "observacao": (f"os dados terminam em {dfim}, antes do marco: o período ainda não está completo"
                                      if antes_fim > fim else None)})
        tem_depois = bool(m["data"] <= fim)
        linhas.append({"id": f"depois_{id_marco}", "nome": f"Depois do marco ({m['nome']})",
                       "primeiro_dia": m["data"], "ultimo_dia": fim if tem_depois else pd.NaT, "disponivel": tem_depois,
                       "observacao": (f"até {dfim}, a última data dos dados" if tem_depois
                                      else f"ainda sem dados: os dados terminam em {dfim}")})
    for ano in range(inicio.year, fim.year + 1):
        a, b = max(pd.Timestamp(f"{ano}-01-01"), inicio), min(pd.Timestamp(f"{ano}-12-31"), fim)
        linhas.append({"id": f"ano_{ano}", "nome": str(ano), "primeiro_dia": a, "ultimo_dia": b, "disponivel": True,
                       "observacao": (f"até {dfim}: o ano ainda não terminou nos dados"
                                      if b < pd.Timestamp(f"{ano}-12-31") else None)})
    primeiro_mes = (fim.to_period("M") - (meses_ultimos - 1)).start_time
    linhas.append({"id": "ultimos_meses", "nome": f"Últimos {meses_ultimos} meses",
                   "primeiro_dia": max(primeiro_mes, inicio), "ultimo_dia": fim, "disponivel": True,
                   "observacao": f"até {dfim}, a última data dos dados"})
    return pd.DataFrame(linhas).set_index("id")


class Dados:
    """O .csv e os textos de indicadores.yaml, lidos uma vez, quando o painel abre."""

    def __init__(self, config, valores):
        self.valores = com_os_meses(valores)
        self.marcos = pd.DataFrame(config.get("marcos") or [], columns=["id", "nome", "data", "principal"]).set_index("id")
        self.marcos["data"] = pd.to_datetime(self.marcos["data"])
        principais = [i for i, m in self.marcos.iterrows() if m["principal"]]
        self.marco_principal = principais[0] if principais else next(iter(self.marcos.index), None)
        self.linhas_config = config.get("linhas") or {}

        # Os pedaços de mês da série (as linhas sem marco; a permanência tem os mesmos pedaços,
        # a partir de cada marco), os mesmos em todos os indicadores.
        self.pedacos = (self.valores.loc[self.valores["marco"].isna(), ["mes", "primeiro_dia", "ultimo_dia", "parte",
                                                                        "mes_completo_nos_dados"]]
                        .drop_duplicates().sort_values("primeiro_dia").reset_index(drop=True))
        if (self.pedacos["primeiro_dia"].iloc[1:].to_numpy() <= self.pedacos["ultimo_dia"].iloc[:-1].to_numpy()).any():
            AVISOS.append("os indicadores do .csv têm pedaços de mês diferentes (uns cobrem dias de outros): "
                          "os totais de um período podem não bater")
        for id_marco, m in self.marcos.iterrows():
            if self.pedacos["primeiro_dia"].iloc[0] < m["data"] <= self.pedacos["ultimo_dia"].iloc[-1] \
                    and m["data"] not in set(self.pedacos["primeiro_dia"]):
                AVISOS.append(f"o marco {id_marco} ({data_br(m['data'])}) não parte os pedaços do .csv: o .csv é de"
                              f" antes do marco entrar no .yaml")
        self.meses = sorted(self.pedacos["mes"].unique())
        self.fim = self.pedacos["ultimo_dia"].iloc[-1]
        self.periodos = atalhos(self.pedacos, self.marcos, PAINEL["meses_ultimos"])

        # Os indicadores: os do .yaml que têm linhas no .csv, com as áreas e as linhas que os dois têm.
        self.indicadores = {}
        notas_comuns = config.get("notas_comuns") or []
        for id_ind, ind in config["indicadores"].items():
            do_ind = self.valores.loc[self.valores["indicador"] == id_ind]
            if do_ind.empty:
                AVISOS.append(f"{id_ind}: sem linhas no .csv; não aparece no painel")
                continue
            if ind["tipo"] not in TIPOS_CONHECIDOS:
                AVISOS.append(f"{id_ind}: o painel não conhece o tipo {ind['tipo']!r}; não aparece no painel")
                continue
            areas = self.em_comum(id_ind, "área", ind["areas"], do_ind["area"])
            linhas = self.em_comum(id_ind, "linha", ind["linhas"], do_ind["linha"])
            self.indicadores[id_ind] = {
                "nome": ind["nome"], "formula": ind.get("formula"), "tipo": ind["tipo"], "areas": areas,
                "linhas": [(l, self.linhas_config.get(l, {}).get("nome", l)) for l in linhas],
                "notas": list(ind.get("notas") or []) + notas_comuns}
        for id_ind in sorted(set(self.valores["indicador"]) - set(config["indicadores"])):
            AVISOS.append(f"{id_ind}: está no .csv, mas não em indicadores.yaml; não aparece no painel")
        for area in sorted({a for i in self.indicadores.values() for a in i["areas"]} - set(PAINEL["cores_das_areas"])):
            AVISOS.append(f"a área {area!r} não tem cor em painel.yaml (cores_das_areas); fica cinza")
        self.cores = {**PAINEL["cores_das_areas"]}

    @staticmethod
    def em_comum(id_ind, o_que, no_yaml, no_csv):
        """Os nomes que o .yaml e o .csv têm, na ordem do .yaml; avisa os que só um dos dois tem."""
        no_csv = set(no_csv)
        for nome in [n for n in no_yaml if n not in no_csv]:
            AVISOS.append(f"{id_ind}: a {o_que} {nome!r} está no .yaml, mas não no .csv")
        for nome in sorted(no_csv - set(no_yaml)):
            AVISOS.append(f"{id_ind}: a {o_que} {nome!r} está no .csv, mas não no .yaml")
        return [n for n in no_yaml if n in no_csv]

    def tipo(self, indicador):
        return self.indicadores[indicador]["tipo"]

    def areas(self, indicador):
        return self.indicadores[indicador]["areas"]

    def linhas(self, indicador):
        """As linhas do indicador como [(id, nome), ...]."""
        return self.indicadores[indicador]["linhas"]

    def razao(self, indicador):
        """True quando o valor é uma porcentagem da soma dos pedaços (razão e sobrevivência)."""
        return self.tipo(indicador) in TIPOS_PORCENTAGEM

    def cor(self, area):
        return self.cores.get(area, COR["texto_mudo"])

    def anos_da_linha(self, linha):
        """Sobrevivência: os anos da linha (indicadores.yaml, 'anos')."""
        return self.linhas_config[linha]["anos"]

    def periodo_dos_meses(self, mes_de, mes_ate):
        """Do primeiro dia do mês inicial ao último dia (com dados) do mês final."""
        p = self.pedacos
        return p.loc[p["mes"] == mes_de, "primeiro_dia"].min(), p.loc[p["mes"] == mes_ate, "ultimo_dia"].max()

    def no_periodo(self, indicador, linha, periodo):
        """As linhas do .csv do indicador e da linha cujos pedaços ficam inteiros dentro do período."""
        v, p0, p1 = self.valores, pd.Timestamp(periodo["p0"]), pd.Timestamp(periodo["p1"])
        return v.loc[(v["indicador"] == indicador) & (v["linha"] == linha)
                     & (v["primeiro_dia"] >= p0) & (v["ultimo_dia"] <= p1)]

    def somar(self, indicador, linha, periodo):
        """A soma do numerador, do denominador e dos deixados de fora no período, por área."""
        return self.no_periodo(indicador, linha, periodo).groupby("area")[
            ["numerador", "denominador", "deixados_de_fora"]].sum(min_count=1)


dados = Dados(CONFIG, ler_valores(CONFIG["geral"]))
INDICADORES = list(dados.indicadores)


def valor_texto(razao, numerador, denominador):
    """O valor de um cartão ou de uma célula: o número numa contagem, a porcentagem nos outros tipos."""
    if pd.isna(numerador):
        return "—"
    if not razao:
        return numero(numerador)
    return porcentagem(100 * numerador / denominador) if denominador else "—"


# =============================================================================
# 3. A ESCOLHA DO PERÍODO (funções comuns, que podem ser testadas fora do painel)
# =============================================================================
def periodo_escolhido(gatilho, marco, mes_de, mes_ate, ano, anterior):
    """
    O que a pessoa escolheu, depois de um clique ou de uma escolha: um dicionário com
        atalho           o id do atalho (ver atalhos()), ou None (meses à mão)
        mes_de, mes_ate  os meses à mão (ou os de antes, com um atalho)
    `gatilho` é o id do componente que mudou (None quando o painel abre). Devolve None quando
    nada muda.
    """
    anterior = anterior or {}
    if gatilho in (None, "btn-todo"):
        atalho = "todo_periodo"
    elif gatilho == "btn-antes":
        atalho = f"antes_{marco}"
    elif gatilho == "btn-depois":
        atalho = f"depois_{marco}"
    elif gatilho == "btn-ultimos":
        atalho = "ultimos_meses"
    elif gatilho == "ano":
        if ano is None:
            return None
        atalho = f"ano_{ano}"
    elif gatilho == "marco":
        # Trocar o marco só muda o período se o atalho em uso é "antes" ou "depois".
        anterior_atalho = anterior.get("atalho") or ""
        if not anterior_atalho.startswith(("antes_", "depois_")):
            return None
        atalho = f"{anterior_atalho.split('_', 1)[0]}_{marco}"
    elif gatilho == "indicador":
        # Trocar o indicador mantém o período escolhido.
        return dict(anterior) if anterior else {"atalho": "todo_periodo", "mes_de": mes_de, "mes_ate": mes_ate}
    else:   # "de" ou "ate": os meses escolhidos à mão
        if mes_de is None or mes_ate is None:
            # Uma das caixas está vazia (depois de um atalho ainda sem dados): resolver() a
            # preenche com o primeiro ou o último mês da série.
            return {"atalho": None, "mes_de": mes_de, "mes_ate": mes_ate}
        # Quando um mês fica do lado errado do outro, o mês que a pessoa acabou de escolher fica,
        # e só a outra caixa anda até ele: assim a ordem em que as caixas são preenchidas não
        # importa. Com De = 01/2022, escolher Até = 03/2018 dá 03/2018 a 03/2018, e depois
        # De = 01/2016 dá 01/2016 a 03/2018. Os meses são textos "AAAA-MM": comparar os textos
        # compara os meses.
        if mes_de > mes_ate:
            if gatilho == "de":
                mes_ate = mes_de
            else:
                mes_de = mes_ate
        return {"atalho": None, "mes_de": mes_de, "mes_ate": mes_ate}
    return {"atalho": atalho, "mes_de": mes_de, "mes_ate": mes_ate}


def resolver(escolha):
    """
    As datas da escolha. Devolve um dicionário com:
        atalho           o id do atalho, ou None (meses à mão)
        nome             o nome do período
        p0, p1           o primeiro e o último dia (p1 vazio se não há dados)
        disponivel       False quando o atalho ainda não tem dados
        observacao       o aviso do atalho
        mes_de, mes_ate  os meses que as caixas De / Até passam a mostrar (None, a caixa vazia,
                         num atalho ainda sem dados)
    Um atalho que não existe (ex.: o de um marco que saiu do .yaml) vira "Todo o período"; meses
    à mão fora da série são trazidos para dentro dela.
    """
    atalho = escolha.get("atalho")
    if atalho and atalho not in dados.periodos.index:
        atalho = "todo_periodo"
    if atalho:
        p = dados.periodos.loc[atalho]
        tem = bool(p["disponivel"])
        return {"atalho": atalho, "nome": p["nome"], "p0": p["primeiro_dia"],
                "p1": p["ultimo_dia"] if tem else None, "disponivel": tem,
                "observacao": None if pd.isna(p["observacao"]) else p["observacao"],   # a tabela guarda o vazio como NaN
                "mes_de": f"{p['primeiro_dia']:%Y-%m}" if tem else None,
                "mes_ate": f"{p['ultimo_dia']:%Y-%m}" if tem else None}
    meses = dados.meses
    # Uma caixa vazia (None) vale o primeiro (De) ou o último (Até) mês da série.
    mes_de = max(escolha.get("mes_de") or meses[0], meses[0])
    mes_ate = min(escolha.get("mes_ate") or meses[-1], meses[-1])
    if mes_de > mes_ate:   # os meses escolhidos não existem na série
        return resolver({"atalho": "todo_periodo"})
    p0, p1 = dados.periodo_dos_meses(mes_de, mes_ate)
    return {"atalho": None, "nome": f"{mes_br(mes_de)} a {mes_br(mes_ate)}", "p0": p0, "p1": p1,
            "disponivel": True, "observacao": None, "mes_de": mes_de, "mes_ate": mes_ate}


# =============================================================================
# 4. OS NÚMEROS DE CADA TIPO DE INDICADOR NO PERÍODO
# =============================================================================
def curva_no_periodo(indicador, linha, marco, periodo):
    """
    Permanência: as linhas da curva do marco cujo último dia está no período, e um aviso quando
    o período não tem valor (sem dados, o marco sem dados depois dele, ou o período terminando
    antes do marco). Devolve (linhas ou None, aviso ou None).
    """
    nome, data_marco = dados.marcos.loc[marco, "nome"], dados.marcos.loc[marco, "data"]
    v = dados.valores
    curva = v.loc[(v["indicador"] == indicador) & (v["linha"] == linha) & (v["marco"] == marco)]
    if not periodo["disponivel"]:
        return None, "Ainda sem dados para este período."
    if curva.empty:
        return None, f"Ainda sem dados depois do marco {nome} ({data_br(data_marco)})."
    if pd.Timestamp(periodo["p1"]) < data_marco:
        return None, (f"A permanência é medida a partir do marco {nome} ({data_br(data_marco)}), e este período "
                      f"termina antes dele. Escolha um período que termine depois do marco.")
    p0, p1 = pd.Timestamp(periodo["p0"]), pd.Timestamp(periodo["p1"])
    return curva.loc[(curva["ultimo_dia"] >= p0) & (curva["ultimo_dia"] <= p1)], None


def resumo_por_area(indicador, linha, periodo, marco):
    """O valor de cada área no período e o texto embaixo dele: {área: (valor, texto)}."""
    tipo = dados.tipo(indicador)
    areas = dados.areas(indicador)
    if tipo == "permanencia":
        linhas, aviso = curva_no_periodo(indicador, linha, marco, periodo)
        if linhas is None:
            return {a: ("—", aviso) for a in areas}
        data_marco = dados.marcos.loc[marco, "data"]
        resumo = {}
        for a in areas:
            ponto = linhas.loc[(linhas["area"] == a) & (linhas["ultimo_dia"] == pd.Timestamp(periodo["p1"]))].iloc[0]
            num, den = ponto["numerador"], ponto["denominador"]
            resumo[a] = (valor_texto(True, num, den), f"{numero(num)} dos {numero(den)} abertos em "
                         f"{data_br(data_marco)} continuavam abertos em {data_br(ponto['ultimo_dia'])}")
        return resumo
    # contagem, razão e sobrevivência: a soma dos pedaços do período
    razao = dados.razao(indicador)
    nome_linha = dict(dados.linhas(indicador))[linha]
    somas = dados.somar(indicador, linha, periodo) if periodo["disponivel"] else pd.DataFrame()
    resumo = {}
    for a in areas:
        if a not in somas.index:
            resumo[a] = ("—", "ainda sem dados")
            continue
        num, den = somas.loc[a, "numerador"], somas.loc[a, "denominador"]
        if tipo == "sobrevivencia":
            quanto = f"{numero(num)} dos {numero(den)} que completaram {dados.anos_da_linha(linha)} anos"
        else:
            quanto = f"{numero(num)} de {numero(den)}" if razao else nome_linha.lower()
        resumo[a] = (valor_texto(razao, num, den), f"{quanto}, de {data_br(periodo['p0'])} a {data_br(periodo['p1'])}")
    return resumo


# =============================================================================
# 5. AS PARTES DA PÁGINA
# =============================================================================
def amostra(area):
    """O quadradinho da cor da área: a legenda dos gráficos."""
    return html.Span(className="amostra", style={"background": dados.cor(area)})


def cartoes(indicador, linha, periodo, marco):
    """Um cartão por área do indicador: o valor no período."""
    return [html.Div(className="cartao", children=[
                html.Div(className="cartao-rotulo", children=[amostra(area), area]),
                html.Div(valor, className="cartao-valor"),
                html.Div(sub, className="cartao-sub")])
            for area, (valor, sub) in resumo_por_area(indicador, linha, periodo, marco).items()]


def pontos_agrupados(r, razao):
    """
    Os pontos de uma área no gráfico: um por mês, com a soma dos pedaços daquele mês que estão no
    período (r já vem só com eles). Cada ponto fica no primeiro dia que ele cobre: assim o pedaço
    de 18 a 31/12/2025 ("Depois do marco" com a LC 150) fica em 18/12/2025, depois da linha do
    marco. Numa razão, o valor é 100 x numerador / denominador (vazio se o denominador é 0).
    "aviso" diz quais dias o ponto cobre quando ele não é o mês inteiro; "completo" diz se o
    ponto é um mês inteiro, com todos os dias nos dados (só esses entram nas observações).
    """
    grupos = r.groupby("mes", sort=True).agg(
        numerador=("numerador", "sum"), denominador=("denominador", "sum"),
        primeiro=("primeiro_dia", "min"), ultimo=("ultimo_dia", "max"),
        nos_dados=("mes_completo_nos_dados", "all"))
    if razao:
        den = grupos["denominador"].astype("Float64")
        grupos["valor"] = (100 * grupos["numerador"].astype("Float64") / den).where(den > 0)
    else:
        grupos["valor"] = grupos["numerador"]
    inicio = pd.to_datetime(grupos.index + "-01")
    fim = inicio + pd.offsets.MonthEnd(0)
    grupos["rotulo"] = [mes_br(m) for m in grupos.index]
    inteiro = (grupos["primeiro"].to_numpy() == inicio.to_numpy()) & (grupos["ultimo"].to_numpy() == fim.to_numpy())
    grupos["aviso"] = ["" if i else (f" (só {data_br(p)})" if p == u else f" (de {data_br(p)} a {data_br(u)})")
                       for i, p, u in zip(inteiro, grupos["primeiro"], grupos["ultimo"])]
    grupos["completo"] = inteiro & grupos["nos_dados"].to_numpy(dtype=bool)
    grupos["x"] = grupos["primeiro"]
    return grupos


def pontos_permanencia(r):
    """
    Permanência: os pontos de uma área, o valor no fim de cada mês do período (num mês partido
    por outro marco, o último pedaço do mês que está no período), no último dia que ele mede.
    Cada ponto é o valor num dia, e não uma soma de dias: todos entram nas observações.
    """
    ultimo = r.sort_values("ultimo_dia").groupby("mes", sort=True).tail(1).set_index("mes")
    pontos = ultimo[["numerador", "denominador"]].copy()
    den = pontos["denominador"].astype("Float64")
    pontos["valor"] = (100 * pontos["numerador"].astype("Float64") / den).where(den > 0)
    pontos["x"] = ultimo["ultimo_dia"]
    pontos["aviso"] = [f" (em {data_br(d)})" for d in ultimo["ultimo_dia"]]
    pontos["rotulo"] = [mes_br(m) for m in pontos.index]
    pontos["completo"] = True
    return pontos


def grafico_vazio(texto):
    """Um gráfico sem pontos, só com um texto no meio (um período ainda sem dados)."""
    fig = go.Figure()
    fig.add_annotation(text=texto, x=0.5, y=0.5, xref="paper", yref="paper", showarrow=False,
                       font=dict(color=COR["texto"], size=14))
    fig.update_layout(margin=dict(l=24, r=24, t=24, b=24), paper_bgcolor=COR["fundo"], plot_bgcolor=COR["fundo"],
                      font=dict(family=GRAFICO["fonte"]), xaxis=dict(visible=False), yaxis=dict(visible=False))
    return fig


def figura(areas, pontos, razao, marco=None, formato_x="%m/%Y", desde_zero=True, titulo=None):
    """
    Um gráfico com uma linha por área de `areas`, numa escala só. A legenda são os cartões: cada
    um tem um quadradinho da cor da linha da área. `pontos` = {área: tabela com x, valor,
    numerador, denominador, aviso, rotulo}. A linha vertical é o marco, só quando ele cai entre o
    primeiro e o último ponto. `titulo`: um texto no alto, à esquerda, acima da área do gráfico
    (quando há dois gráficos, para dizer qual é qual e que as escalas são diferentes).
    """
    fig = go.Figure()
    for area in areas:
        p = pontos[area]
        curto = len(p) <= GRAFICO["meses_com_pontos"]
        if razao:
            extra = list(zip(p["aviso"], p["numerador"].astype(int), p["denominador"].astype(int)))
            modelo = f"{area}: %{{y:,.1f}}% (%{{customdata[1]:,.0f}} de %{{customdata[2]:,.0f}})%{{customdata[0]}}"
        else:
            extra = [[a] for a in p["aviso"]]
            modelo = f"{area}: %{{y:,.0f}}%{{customdata[0]}}"
        # to_numpy com na_value: um valor vazio (denominador 0) vira NaN, que o Plotly deixa como um buraco.
        y = p["valor"].astype("Float64").to_numpy(dtype="float64", na_value=float("nan"))
        fig.add_trace(go.Scatter(
            x=p["x"], y=y, mode="lines+markers" if curto else "lines", name=area,
            line=dict(color=dados.cor(area), width=2, shape="linear"),
            marker=dict(size=8, color=dados.cor(area), line=dict(color=COR["fundo"], width=1.5)),
            customdata=extra, hovertemplate=modelo + "<extra></extra>"))
    # Os pontos são os mesmos em todas as áreas (os mesmos pedaços); usa os da última.
    x, rotulos = pontos[areas[-1]]["x"], pontos[areas[-1]]["rotulo"]
    if marco is not None:
        data_marco = dados.marcos.loc[marco, "data"]
        if x.min() < data_marco <= x.max():
            fig.add_shape(type="line", x0=data_marco, x1=data_marco, y0=0, y1=1, xref="x",
                          yref="y domain", line=dict(color=COR["texto_mudo"], width=1))
            # O nome do marco, à esquerda da linha, no alto do gráfico.
            fig.add_annotation(x=data_marco, y=1, xref="x", yref="y domain", text=dados.marcos.loc[marco, "nome"],
                               showarrow=False, xanchor="right", xshift=-4, yanchor="top", yshift=-2,
                               bgcolor=COR["fundo_do_titulo"], font=dict(color=COR["texto"], size=12))
    if titulo:
        # Acima da área do gráfico (yanchor="bottom" em y=1), na margem de cima, que cresce para
        # caber o texto: assim ele não cobre nenhum ponto nem o nome do marco.
        fig.add_annotation(text=titulo, x=0, y=1, xref="paper", yref="paper", xanchor="left", yanchor="bottom",
                           yshift=6, showarrow=False, font=dict(color=COR["texto"], size=13))
    # Sem height: a altura vem da caixa do gráfico na página (dcc.Graph com responsive=True).
    fig.update_layout(margin=dict(l=56, r=16, t=30 if titulo else 8, b=28),
                      showlegend=False, paper_bgcolor=COR["fundo"], plot_bgcolor=COR["fundo"], hovermode="x unified",
                      separators=",.", font=dict(family=GRAFICO["fonte"], color=COR["texto"], size=13))
    fig.update_xaxes(showgrid=False, linecolor=COR["eixo"], ticks="outside", tickcolor=COR["eixo"],
                     hoverformat=formato_x)
    meses = (x.max().year - x.min().year) * 12 + (x.max().month - x.min().month)
    if len(x) <= GRAFICO["meses_com_pontos"]:
        # Um rótulo embaixo de cada ponto, e um pouco de espaço dos lados, para que um período de
        # um ponto só também apareça direito.
        folga = pd.Timedelta(days=15)
        fig.update_xaxes(tickvals=x, ticktext=list(rotulos), range=[x.min() - folga, x.max() + folga])
    elif meses > GRAFICO["meses_rotulo_por_ano"]:
        # Todos os anos: um rótulo a cada 12 meses (dtick="M12"), a partir de 1º de janeiro do
        # primeiro ano (tick0). Sem isso, num período longo o Plotly mostra um ano sim, outro não.
        fig.update_xaxes(dtick="M12", tick0=f"{x.min().year}-01-01", tickformat="%Y")
    else:
        # O Plotly escolhe onde pôr os rótulos; o formato depende da distância entre eles.
        fig.update_xaxes(tickformatstops=[dict(dtickrange=[None, "M12"], value="%m/%Y"),
                                          dict(dtickrange=["M12", None], value="%Y")])
    if razao:
        fig.update_yaxes(ticksuffix="%", tickformat=",.1f")
    else:
        fig.update_yaxes(tickformat=",d")
    fig.update_yaxes(gridcolor=COR["grade"], gridwidth=1, zeroline=False, linecolor=COR["eixo"],
                     rangemode="tozero" if desde_zero else "normal")
    return fig


def pontos_do_grafico(indicador, linha, periodo, marco):
    """
    Os pontos do período escolhido, por área: {área: tabela de pontos_agrupados() ou de
    pontos_permanencia()}. O gráfico e as observações usam esta mesma função, para que as
    observações descrevam sempre os pontos que o gráfico mostra. Devolve (pontos, aviso):
    pontos é None quando o período não tem pontos, e o aviso diz por quê.
    """
    if not periodo["disponivel"]:
        return None, "Ainda sem dados para este período."
    areas = dados.areas(indicador)
    if dados.tipo(indicador) == "permanencia":
        linhas, aviso = curva_no_periodo(indicador, linha, marco, periodo)
        if linhas is None:
            return None, aviso
        return {a: pontos_permanencia(linhas.loc[linhas["area"] == a]) for a in areas}, None
    r = dados.no_periodo(indicador, linha, periodo)
    return {a: pontos_agrupados(r.loc[r["area"] == a], dados.razao(indicador)) for a in areas}, None


def graficos(indicador, linha, periodo, marco):
    """
    Os gráficos do período escolhido, só com os pontos do período:
        contagem, razão e sobrevivência: um ponto por mês;
        permanência: a curva do marco escolhido, um ponto no fim de cada mês (o eixo não começa
                no zero: os valores ficam perto de 100%).
    Devolve (o gráfico das áreas, o gráfico só da área_com_grafico_proprio, a classe da página).
    Quando o indicador tem mais de uma área e o período tem pontos, o segundo gráfico mostra só
    essa área, na escala dela, e a classe "dois-graficos" o mostra na página (assets/estilo.css).
    Senão, ele fica escondido (classe "pagina").
    """
    pontos, aviso = pontos_do_grafico(indicador, linha, periodo, marco)
    if pontos is None:
        return grafico_vazio(aviso), grafico_vazio(""), "pagina"
    if dados.tipo(indicador) == "permanencia":
        jeito = dict(razao=True, formato_x="%d/%m/%Y", desde_zero=False)
    else:
        jeito = dict(razao=dados.razao(indicador), marco=marco)
    areas = list(pontos)
    if len(areas) == 1 or AREA_SEPARADA not in pontos:
        return figura(areas, pontos, **jeito), grafico_vazio(""), "pagina"
    return (figura(areas, pontos, titulo=GRAFICO["titulos"]["todas_as_areas"], **jeito),
            figura([AREA_SEPARADA], {AREA_SEPARADA: pontos[AREA_SEPARADA]},
                   titulo=GRAFICO["titulos"]["area_com_grafico_proprio"].format(area=AREA_SEPARADA), **jeito),
            "pagina dois-graficos")


# As observações: a "mudança de patamar" no período escolhido. Um exemplo, ECO-01, "Alvarás
# emitidos", todo o período, Curitiba:
#     10/2017: subiu 56% (de 1.836 para 2.861 por mês)
# quer dizer: a média por mês de 10/2017 a 03/2018 (os 6 meses a partir de 10/2017) é 56% maior
# que a média de 04/2017 a 09/2017 (os 6 meses antes).
def media_da_janela(p, inicio, fim, tipo):
    """
    O valor de uma janela de meses de uma área (as linhas inicio..fim-1 de p):
        contagem: a média por mês;
        razão e sobrevivência: a porcentagem da janela, 100 x soma dos numeradores / soma dos
            denominadores (como num período; nunca a média das porcentagens). None se a soma
            dos denominadores é 0;
        permanência: a média dos valores (cada um é a permanência num dia).
    """
    janela = p.iloc[inicio:fim]
    if tipo == "permanencia":
        return float(janela["valor"].astype("float64").mean())
    if tipo in TIPOS_PORCENTAGEM:
        den = float(janela["denominador"].sum())
        return 100 * float(janela["numerador"].sum()) / den if den > 0 else None
    return float(janela["numerador"].astype("float64").mean())


def tamanho(antes, depois, tipo):
    """
    O tamanho de uma mudança, para escolher as maiores:
        contagem: |log((depois + 1) / (antes + 1))|. Com o log, uma queda pela metade pesa o
            mesmo que uma alta para o dobro (em %, -50% e +100%); o +1 evita dividir por zero
            nas contagens pequenas (como as UIPs do ECO-03);
        porcentagens: a diferença em pontos percentuais (p.p.), sem o sinal.
    """
    if tipo in TIPOS_PORCENTAGEM or tipo == "permanencia":
        return abs(depois - antes)
    return abs(math.log((depois + 1) / (antes + 1)))


def texto_da_mudanca(mes, antes, depois, tipo, por_mes):
    """'10/2017: subiu 56% (de 1.836 para 2.861 por mês)', ou, numa porcentagem,
    '10/2017: subiu 2,3 p.p. (de 12,1% para 14,4%)'."""
    sentido = "subiu" if depois > antes else "caiu"
    if tipo in TIPOS_PORCENTAGEM or tipo == "permanencia":
        diferenca = f"{abs(depois - antes):.1f}".replace(".", ",")
        return f"{mes_br(mes)}: {sentido} {diferenca} p.p. (de {porcentagem(antes)} para {porcentagem(depois)})"
    quanto = f" {abs(depois / antes - 1) * 100:.0f}%" if antes > 0 else ""
    return f"{mes_br(mes)}: {sentido}{quanto} (de {numero(round(antes))} para {numero(round(depois))}{por_mes})"


def mudancas(p, tipo):
    """
    As mudanças mais notáveis da linha de uma área, como textos (as observações). p = os pontos
    da área no período (pontos_do_grafico()); entram só os de mês inteiro ("completo"), que são
    meses seguidos.
      * Com pelo menos 2 x JANELA_OBSERVACOES pontos: para cada mês, a janela dos
        JANELA_OBSERVACOES meses que começam nele contra a dos JANELA_OBSERVACOES meses antes
        (media_da_janela()). As QUANTAS_OBSERVACOES maiores (tamanho()), a pelo menos
        JANELA_OBSERVACOES meses uma da outra, em ordem de data.
      * Com 2 a 2 x JANELA_OBSERVACOES - 1 pontos: a maior mudança de um mês para o seguinte.
      * Com menos de 2 pontos: nenhuma.
    """
    p = p.loc[p["completo"]]
    n, j = len(p), JANELA_OBSERVACOES
    candidatas = []   # (tamanho, posição do mês, antes, depois)
    if n >= 2 * j:
        for i in range(j, n - j + 1):
            antes, depois = media_da_janela(p, i - j, i, tipo), media_da_janela(p, i, i + j, tipo)
            if antes is not None and depois is not None and depois != antes:
                candidatas.append((tamanho(antes, depois, tipo), i, antes, depois))
        escolhidas = []
        for c in sorted(candidatas, key=lambda c: c[0], reverse=True):
            if all(abs(c[1] - e[1]) >= j for e in escolhidas):
                escolhidas.append(c)
            if len(escolhidas) == QUANTAS_OBSERVACOES:
                break
        por_mes = " por mês"
    elif n >= 2:
        for i in range(1, n):
            antes, depois = media_da_janela(p, i - 1, i, tipo), media_da_janela(p, i, i + 1, tipo)
            if antes is not None and depois is not None and depois != antes:
                candidatas.append((tamanho(antes, depois, tipo), i, antes, depois))
        escolhidas = sorted(candidatas, key=lambda c: c[0], reverse=True)[:1]
        por_mes = ""
    else:
        return []
    meses = list(p.index)
    return [texto_da_mudanca(meses[i], antes, depois, tipo, por_mes)
            for _, i, antes, depois in sorted(escolhidas, key=lambda c: c[1])]


def observacoes(indicador, linha, periodo, marco):
    """O cartão de observações, à direita: as mudanças mais notáveis de cada área (mudancas())."""
    titulo = html.H2("Observações")
    pontos, aviso = pontos_do_grafico(indicador, linha, periodo, marco)
    if pontos is None:
        return [titulo, html.P(aviso, className="obs-como")]
    tipo = dados.tipo(indicador)
    inteiros = int(next(iter(pontos.values()))["completo"].sum())   # o mesmo número em todas as áreas
    j = JANELA_OBSERVACOES
    if inteiros >= 2 * j:
        valor = {"contagem": "a média por mês", "permanencia": "a média"}.get(tipo, "a porcentagem")
        como = (f"As maiores mudanças de patamar: {valor} dos {j} meses a partir do mês indicado, "
                f"comparada com a dos {j} meses antes.")
    elif inteiros >= 2:
        como = f"Com menos de {2 * j} meses inteiros no período: a maior mudança de um mês para o seguinte."
    else:
        return [titulo, html.P("Poucos meses inteiros no período para apontar mudanças.", className="obs-como")]
    if tipo != "permanencia":
        como += " Os meses incompletos ficam de fora."
    blocos = [titulo, html.P(como, className="obs-como")]
    for area, p in pontos.items():
        itens = mudancas(p, tipo) or ["Sem mudanças no período."]
        blocos.append(html.Div(className="obs-area", children=[
            html.Div(className="cartao-rotulo", children=[amostra(area), area]),
            html.Ul([html.Li(t) for t in itens])]))
    return blocos


def formula(indicador):
    """A fórmula de cálculo, como a planilha do IPPUC a escreve (indicadores.yaml, 'formula')."""
    texto = dados.indicadores[indicador]["formula"]
    if not texto or not str(texto).strip():
        return html.P("A planilha do IPPUC não traz a fórmula deste indicador.")
    return html.P(str(texto))


def texto_por_area(areas, valores):
    """'Curitiba 12.345; SERC 1.234; ...' a partir de {área: número}."""
    return "; ".join(f"{a} {numero(valores.get(a, 0))}" for a in areas)


def notas(indicador, linha, periodo, marco):
    """As notas do indicador e as comuns (indicadores.yaml), o aviso do período e os deixados de fora."""
    tipo, areas = dados.tipo(indicador), dados.areas(indicador)
    itens = [html.Li(t) for t in dados.indicadores[indicador]["notas"]]
    if periodo["observacao"]:
        itens.insert(0, html.Li(f"Período: {periodo['observacao']}.", className="aviso"))
    if tipo == "permanencia":
        linhas, _ = curva_no_periodo(indicador, linha, marco, periodo)
        if linhas is not None and len(linhas):
            fora = linhas.groupby("area")["deixados_de_fora"].first()
            m = dados.marcos.loc[marco]
            itens.insert(0, html.Li(f"Dos alvarás emitidos antes do marco {m['nome']} ({data_br(m['data'])}), deixados"
                                    f" de fora por um valor anormal numa coluna que o indicador usa:"
                                    f" {texto_por_area(areas, fora)}."))
    elif periodo["disponivel"]:   # contagem, razão e sobrevivência: a soma dos pedaços do período
        fora = dados.somar(indicador, linha, periodo)["deixados_de_fora"]
        itens.insert(0, html.Li(f"Neste período, alvarás deixados de fora por um valor anormal numa coluna que o"
                                f" indicador usa: {texto_por_area(areas, fora)}."))
    if periodo["disponivel"] and pd.Timestamp(periodo["p1"]) == dados.fim:
        ultimo = dados.pedacos.iloc[-1]
        if not ultimo["mes_completo_nos_dados"]:
            itens.append(html.Li(f"O último mês ({mes_br(ultimo['mes'])}) vai só até {data_br(dados.fim)}, "
                                 f"a última data dos dados."))
    return html.Ul(itens)


def tabela_html(titulos_fixos, titulos, linhas):
    """Uma tabela: as colunas fixas (texto) e as de números (alinhadas à direita)."""
    cabeca = html.Thead(html.Tr([html.Th(t) for t in titulos_fixos] + [html.Th(t, className="num") for t in titulos]))
    corpo = [html.Tr([html.Td(c) for c in fixas] + [html.Td(c, className="num") for c in numeros])
             for fixas, numeros in linhas]
    return html.Table([cabeca, html.Tbody(corpo)], className="tabela")


def tabela(indicador, linha, periodo, marco):
    """A tabela com os mesmos números do gráfico, no período escolhido."""
    if not periodo["disponivel"]:
        return html.P("Ainda sem dados para este período.")
    tipo, areas = dados.tipo(indicador), dados.areas(indicador)
    if tipo == "permanencia":
        r, aviso = curva_no_periodo(indicador, linha, marco, periodo)
        if r is None:
            return html.P(aviso)
        titulos = [t for a in areas for t in (f"{a}: abertos no marco", f"{a}: ainda abertos", f"{a}: %")]
        largo = r.pivot_table(index="ultimo_dia", columns="area", values=["numerador", "denominador"], aggfunc="sum")
        linhas = [([data_br(d)], [c for a in areas for c in (numero(l[("denominador", a)]), numero(l[("numerador", a)]),
                                                             valor_texto(True, l[("numerador", a)], l[("denominador", a)]))])
                  for d, l in largo.iterrows()]
        return tabela_html(["Dia"], titulos, linhas)
    # contagem, razão e sobrevivência
    razao = dados.razao(indicador)
    dentro = dados.no_periodo(indicador, linha, periodo)
    largo = dentro.pivot_table(index=["mes", "parte", "primeiro_dia"], columns="area",
                               values=["numerador", "denominador"] if razao else ["numerador"],
                               aggfunc="sum").reset_index().sort_values(("primeiro_dia", ""))
    if tipo == "sobrevivencia":
        anos = dados.anos_da_linha(linha)
        titulos = [t for a in areas for t in (f"{a}: ainda abertos", f"{a}: completaram {anos} anos", f"{a}: %")]
    elif razao:
        titulos = [t for a in areas for t in (f"{a}: numerador", f"{a}: denominador", f"{a}: %")]
    else:
        titulos = areas
    linhas = []
    for _, l in largo.iterrows():
        numeros = []
        for a in areas:
            num = l[("numerador", a)]
            numeros.append(numero(num))
            if razao:
                den = l[("denominador", a)]
                numeros += [numero(den), valor_texto(True, num, den)]
        linhas.append(([mes_br(l[("mes", "")]), l[("parte", "")]], numeros))
    return tabela_html(["Mês", "Dias"], titulos, linhas)


# =============================================================================
# 6. O LAYOUT
# =============================================================================
def campo(rotulo, componente):
    return html.Label(className="campo", children=[html.Span(rotulo, className="campo-rotulo"), componente])


def opcoes_das_linhas(indicador):
    return [{"label": nome, "value": linha} for linha, nome in dados.linhas(indicador)]


def layout():
    primeiro = INDICADORES[0]
    meses = [{"label": mes_br(m), "value": m} for m in dados.meses]
    anos = [{"label": i[4:], "value": int(i[4:])} for i in dados.periodos.index if i.startswith("ano_")]
    marcos = [{"label": f"{m['nome']} ({data_br(m['data'])})", "value": i} for i, m in dados.marcos.iterrows()]
    # id="pagina": a classe dela muda com o indicador e o período (graficos(): "dois-graficos").
    return html.Div(id="pagina", className="pagina", children=[
        html.Header([
            html.H1(PAINEL["titulo"]),
            html.P(PAINEL["subtitulo"].format(fim=data_br(dados.fim)), className="sub"),
        ]),
        html.Div(className="filtros", children=[
            # A lista mostra só o nome do indicador; o código (ECO-0X) é o valor escolhido (value),
            # que é como o resto do painel acha o indicador.
            campo("Indicador", dcc.Dropdown(id="indicador", clearable=False, value=primeiro,
                                            options=[{"label": i["nome"], "value": c}
                                                     for c, i in dados.indicadores.items()])),
            campo("Linha", dcc.RadioItems(id="linha", value=dados.linhas(primeiro)[0][0], inline=True,
                                          className="radio", options=opcoes_das_linhas(primeiro))),
            campo("Marco", dcc.Dropdown(id="marco", clearable=False, value=dados.marco_principal, options=marcos)),
            campo("De", dcc.Dropdown(id="de", clearable=False, value=dados.meses[0], options=meses)),
            campo("Até", dcc.Dropdown(id="ate", clearable=False, value=dados.meses[-1], options=meses)),
        ]),
        html.Div(className="atalhos", children=[
            html.Span("Atalhos", className="campo-rotulo"),
            html.Button("Todo o período", id="btn-todo", n_clicks=0),
            html.Button("Antes do marco", id="btn-antes", n_clicks=0),
            html.Button("Depois do marco", id="btn-depois", n_clicks=0),
            # clearable=False: sem o X que esvaziaria a caixa (o período continuaria sendo o ano,
            # mas nem a caixa nem um botão mostrariam qual).
            dcc.Dropdown(id="ano", placeholder="Um ano", options=anos, className="ano", clearable=False),
            html.Button(dados.periodos.loc["ultimos_meses", "nome"], id="btn-ultimos", n_clicks=0),
            # O período escolhido, na mesma linha dos atalhos (à direita), para economizar altura.
            html.Span(id="periodo-texto", className="periodo"),
        ]),
        # O "corpo": à esquerda (.principal), os cartões e os gráficos; à direita, o cartão de
        # observações, da altura dos cartões mais os gráficos.
        html.Div(className="corpo", children=[
            html.Div(className="principal", children=[
                html.Div(id="cartoes", className="cartoes"),
                # O gráfico fica com a altura que sobra na tela (assets/estilo.css, .grafico-caixa).
                # responsive=True: o Plotly redesenha o gráfico quando a caixa muda de tamanho.
                html.Div(className="grafico-caixa", children=[
                    dcc.Graph(id="grafico", className="grafico", responsive=True, config={"displaylogo": False})]),
                # O gráfico só da area_com_grafico_proprio, na escala dela. Escondido pelo
                # estilo.css quando a página não tem a classe "dois-graficos" (graficos()).
                html.Div(id="grafico-serc-caixa", className="grafico-caixa", children=[
                    dcc.Graph(id="grafico-serc", className="grafico", responsive=True, config={"displaylogo": False})]),
            ]),
            html.Div(id="observacoes", className="observacoes"),
        ]),
        # A fórmula, as notas e a tabela ficam em seções que abrem e fecham com um clique
        # (html.Details: o html.Summary é a linha com a seta, sempre visível). Fechadas no começo.
        html.Details(className="detalhes formula", children=[html.Summary("Fórmula de cálculo"),
                                                             html.Div(id="formula")]),
        html.Details(className="detalhes notas", children=[html.Summary("Notas"), html.Div(id="notas")]),
        html.Details(className="detalhes", children=[html.Summary("Ver os números em tabela"), html.Div(id="tabela")]),
        dcc.Store(id="periodo"),
    ])


app = Dash(__name__, title=PAINEL["titulo"], assets_folder=str(Path(__file__).resolve().parent / "assets"))
app.layout = layout


# =============================================================================
# 7. AS REAÇÕES AOS CLIQUES (callbacks)
#    Um "callback" é uma função que o Dash roda quando um componente muda (um clique, uma
#    escolha). Os Input dizem quais mudanças a disparam; os Output, o que ela atualiza.
# =============================================================================
@app.callback(Output("linha", "options"), Output("linha", "value"),
              Input("indicador", "value"), State("linha", "value"))
def ao_escolher_indicador(indicador, linha_atual):
    """As linhas do indicador escolhido; a escolhida continua, se ele também a tem."""
    linhas = [linha for linha, _ in dados.linhas(indicador)]
    return opcoes_das_linhas(indicador), (linha_atual if linha_atual in linhas else linhas[0])


@app.callback(
    Output("periodo", "data"), Output("de", "value"), Output("ate", "value"), Output("ano", "value"),
    Input("btn-todo", "n_clicks"), Input("btn-antes", "n_clicks"), Input("btn-depois", "n_clicks"),
    Input("btn-ultimos", "n_clicks"), Input("ano", "value"), Input("marco", "value"),
    Input("de", "value"), Input("ate", "value"), Input("indicador", "value"), State("periodo", "data"))
def ao_escolher_periodo(_todo, _antes, _depois, _ultimos, ano, marco, mes_de, mes_ate, indicador, anterior):
    escolha = periodo_escolhido(ctx.triggered_id, marco, mes_de, mes_ate, ano, anterior)
    if escolha is None:
        return no_update, no_update, no_update, no_update
    p = resolver(escolha)
    guardado = {"atalho": p["atalho"], "mes_de": p["mes_de"], "mes_ate": p["mes_ate"]}
    atalho = p["atalho"] or ""
    ano_mostrado = int(atalho[4:]) if atalho.startswith("ano_") else None
    return guardado, p["mes_de"], p["mes_ate"], ano_mostrado


@app.callback(
    Output("periodo-texto", "children"), Output("cartoes", "children"), Output("grafico", "figure"),
    Output("notas", "children"), Output("tabela", "children"),
    Output("observacoes", "children"), Output("formula", "children"),
    Output("btn-todo", "className"), Output("btn-antes", "className"), Output("btn-depois", "className"),
    Output("btn-ultimos", "className"), Output("grafico-serc", "figure"), Output("pagina", "className"),
    Input("periodo", "data"), Input("linha", "value"), Input("indicador", "value"), Input("marco", "value"))
def ao_mudar(escolha, linha, indicador, marco):
    # Logo depois de trocar o indicador, a linha ainda pode ser uma que ele não tem: espera a
    # reação acima (ao_escolher_indicador) trocar a linha.
    if escolha is None or linha not in dict(dados.linhas(indicador)):
        return (no_update,) * 13
    periodo = resolver(escolha)
    if periodo["disponivel"]:
        texto = f"{periodo['nome']}: de {data_br(periodo['p0'])} a {data_br(periodo['p1'])}"
    else:
        texto = f"{periodo['nome']}: ainda sem dados"
    atalho = periodo["atalho"] or ""
    ativo = lambda prefixo: "ativo" if atalho.startswith(prefixo) else ""
    fig_areas, fig_separada, classe_pagina = graficos(indicador, linha, periodo, marco)
    return (texto, cartoes(indicador, linha, periodo, marco), fig_areas,
            notas(indicador, linha, periodo, marco), tabela(indicador, linha, periodo, marco),
            observacoes(indicador, linha, periodo, marco), formula(indicador),
            ativo("todo_"), ativo("antes_"), ativo("depois_"), ativo("ultimos_"), fig_separada, classe_pagina)


def porta_em_uso(porta):
    """
    True se algum programa já atende nesta porta (por exemplo, um painel aberto antes e não
    fechado). No Windows, um segundo painel na mesma porta abre sem erro, mas quem responde ao
    navegador pode ser o antigo, com os números antigos. connect_ex tenta se conectar: devolve 0
    quando alguém atende.
    """
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(1)
        return s.connect_ex(("127.0.0.1", porta)) == 0


if __name__ == "__main__":
    for aviso in AVISOS:
        print(f"AVISO: {aviso}")
    if AVISOS:
        print(f"(Quase sempre o .csv é de antes de uma mudança no .yaml: rode {COMANDO_RODAR_TUDO}.)")
    porta = PAINEL["porta"]
    if porta_em_uso(porta):
        raise SystemExit(f"PAROU: a porta {porta} já está em uso: provavelmente um painel aberto antes ainda está "
                         f"rodando, e o navegador continuaria vendo esse painel antigo. Feche-o (Ctrl+C no terminal em "
                         f"que ele roda, ou feche esse terminal) e rode de novo: py -B 3_Scripts/3_3_dashboard/app.py")
    print(f"Painel em http://127.0.0.1:{porta} (Ctrl+C para fechar). Dados até {data_br(dados.fim)}.")
    app.run(host="127.0.0.1", port=porta, debug=False)
