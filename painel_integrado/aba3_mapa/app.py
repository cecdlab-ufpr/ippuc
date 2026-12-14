"""
Painel Curitiba de Volta ao Centro — Aba 3: Mapa interativo (protótipo em Dash).

Rodar (na pasta do projeto, depois de preparar_dados.py):
    python aba3_mapa/app.py
e abrir http://127.0.0.1:8050
"""

import gzip
import json
import math
import os
import time
from functools import lru_cache
from pathlib import Path

import flask
import numpy as np
import pandas as pd
import plotly.graph_objects as go
import plotly.io as pio
import shapely
from dash import ClientsideFunction, Dash, Input, Output, Patch, State, ctx, dcc, html, no_update
from shapely.geometry import mapping, shape

from documentacao import SECOES
from portal_shared import server, index_for

DADOS = Path(__file__).resolve().parent / "dados"
ANO_INI, ANO_FIM = 2015, 2025

# identidade visual: verde do IPPUC/Prefeitura. Os gráficos são todos em tons de verde.
COR_TITULO = "#1f2528"        # grafite do site do IPPUC (mesmo de --marinho no CSS)
COR_VERDE = "#008a4f"         # barras dos gráficos (mesmo de --destaque no CSS)
COR_VERDE_ESCURO = "#00593a"  # linha "% da cidade"
COR_VERDE_CLARO = "#c9e5d4"   # barras fora do período escolhido
COR_VERDE_TEXTO = "#3d7a5a"   # rótulos dos gráficos
COR_SERC = "#1b5e9e"          # perímetro do SERC no mapa
COR_UIP = "#d35400"
COR_TEXTO = "#1d2b3a"
COR_SUAVE = "#66768a"
FONTE = "Roboto, 'Segoe UI', system-ui, sans-serif"

# contorno de cada subsetor do SERC no mapa (cores fora da escala amarelo–vermelho do calor)
CORES_SUBSETOR = {
    "Setor Histórico de Baixa Emissão": "#6a1b9a",
    "Setor de Baixa Emissão": "#c2185b",
    "Setor de Transição 01": "#00838f",
    "Setor de Transição 02": "#3949ab",
    "Setor de Transição 03": "#6d4c41",
    "Setor de Transição 04": "#546e7a",
    "Setor Rodoferroviária": "#2e7d32",
}

pio.templates["painel"] = go.layout.Template(layout=dict(
    font=dict(family=FONTE, color=COR_TEXTO, size=12),
    title=dict(font=dict(family=FONTE, color=COR_TITULO, size=13)),
    plot_bgcolor="white", paper_bgcolor="white",
    hoverlabel=dict(font=dict(family=FONTE), bgcolor="white", bordercolor=COR_VERDE),
))
pio.templates.default = "plotly_white+painel"

INDICADORES = {
    "aberturas": "Aberturas",
    "fechamentos": "Fechamentos",
    "estoque": "Estoque ativo",
}

# O mapa não usa mapa base da internet: o fundo é a malha oficial de bairros e regionais do IPPUC
# (aba3_mapa/geo/baixar_malha_ippuc.py), desenhada como camadas do próprio gráfico. O usuário pode
# arrastar e dar zoom pela roda (dentro dos arredores de Curitiba), e o mapa também aproxima ao escolher
# uma região nos filtros. O mapa não tem cliques nem dicas ao passar o mouse: só calor, zoom e arraste.
# "white-bg" é o fundo branco liso embutido no Plotly. Um estilo próprio (dicionário) não serve aqui:
# o Plotly compara o estilo como texto e, depois de um Patch do Dash, as chaves chegam em outra ordem,
# o que o faz recriar o mapa a cada atualização (e perder as camadas de dados).
ESTILO_MAPA = "white-bg"

# Detalhe do mapa conforme o tamanho da área visível (maior lado do retângulo, em graus):
# (até, passo da grade do calor em graus, raio mínimo do calor em px).
# A grade do calor fica bem menor que o raio do calor: mais fina não muda o desenho, mas multiplica os
# pontos e deixa o navegador lento. O raio cresce com o zoom no navegador (assets/ajuste_mapa.js).
NIVEIS = [
    (0.06, 0.0004, 18),   # SERC, subsetores e bairros
    (0.15, 0.001, 11),    # regionais e bairros grandes
    (np.inf, 0.002, 7),   # cidade inteira
]


# ---------------------------------------------------------------- dados
def carregar():
    df = pd.read_parquet(DADOS / "alvaras_mapa.parquet")
    for c in ["tipo_negocio", "tipo_local", "secao", "atividade", "setor", "decreto_420", "subsetor", "bairro"]:
        df[c] = df[c].astype("category")
    df["ano_emissao"] = df["ano_emissao"].astype("float32")
    df["ano_fechamento"] = df["ano_fechamento"].astype("float32")
    df["regional"] = df["regional"].astype("category")
    geo = {nome: json.loads((DADOS / f"{nome}.geojson").read_text(encoding="utf-8"))
           for nome in ["serc_perimetro", "subsetores_serc", "bairros", "regionais"]}
    uips = pd.read_parquet(DADOS / "uips.parquet")
    return df, geo, uips


DF, GEO, UIPS = carregar()
SERC_GEO, SUBSETORES_GEO, BAIRROS_GEO, REGIONAIS_GEO = (
    GEO["serc_perimetro"], GEO["subsetores_serc"], GEO["bairros"], GEO["regionais"])


def poligonos(geo):
    return {f["properties"]["nome"]: shape(f["geometry"]) for f in geo["features"]}


SERC_POLIGONO = shape(SERC_GEO["features"][0]["geometry"])
SUBSETORES = poligonos(SUBSETORES_GEO)
SIGLAS = {f["properties"]["nome"]: f["properties"]["sigla"] for f in SUBSETORES_GEO["features"]}
BAIRROS = poligonos(BAIRROS_GEO)
REGIONAL_DO_BAIRRO = {f["properties"]["nome"]: f["properties"]["regional"] for f in BAIRROS_GEO["features"]}
REGIONAIS = poligonos(REGIONAIS_GEO)
CIDADE = shapely.union_all(list(REGIONAIS.values()))

CIDADE_TODA = "Curitiba (cidade toda)"
REGIOES = ["SERC", CIDADE_TODA, "Restante da cidade"]
REGIOES += [f"SERC · {s}" for s in SUBSETORES]
REGIOES += [f"Regional · {r}" for r in REGIONAIS]
REGIOES += [f"Bairro · {b}" for b in BAIRROS]


def geometria_regiao(regiao):
    if regiao == "SERC":
        return SERC_POLIGONO
    if regiao.startswith("SERC · "):
        return SUBSETORES.get(regiao.removeprefix("SERC · "))
    if regiao.startswith("Regional · "):
        return REGIONAIS.get(regiao.removeprefix("Regional · "))
    if regiao.startswith("Bairro · "):
        return BAIRROS.get(regiao.removeprefix("Bairro · "))
    return None  # cidade toda e restante da cidade: enquadra Curitiba inteira


def enquadramento(regiao):
    """Retângulo [oeste, sul, leste, norte] da região, usado para aproximar o mapa."""
    geom = geometria_regiao(regiao)
    return [round(v, 5) for v in (geom if geom is not None else CIDADE).bounds]


# ---- desempenho: tudo abaixo trabalha com vetores numpy e máscaras booleanas do tamanho da base,
# sem copiar o DataFrame a cada clique. As grades do mapa são indexadas uma vez só, na inicialização.
EMI = DF["ano_emissao"].to_numpy(np.float32)
FEC = DF["ano_fechamento"].to_numpy(np.float32)
SERC = DF["serc"].to_numpy(bool)
UIP = DF["uip"].to_numpy(bool)
# estoque: sem data de fechamento, conta só se a situação atual é ativa
ELEGIVEL = ~np.isnan(FEC) | DF["ativo"].to_numpy(bool)
FEC_ABERTO = np.where(np.isnan(FEC), np.inf, FEC)  # sem fechamento = segue aberto
LAT = DF["lat"].to_numpy()
LON = DF["lon"].to_numpy()

COLUNAS_CAT = ["secao", "decreto_420", "atividade", "tipo_local", "tipo_negocio", "subsetor", "bairro",
               "regional"]
CODIGOS = {c: DF[c].cat.codes.to_numpy() for c in COLUNAS_CAT}
CATEGORIAS = {c: DF[c].cat.categories for c in COLUNAS_CAT}
ATIVIDADES_POR_SECAO = {
    s: set(g.dropna()) for s, g in DF.groupby("secao", observed=True)["atividade"]
}


def mascara_categoria(coluna, valores):
    """Máscara de `coluna in valores` via tabela de consulta pelos códigos da categoria (O(n), sem strings)."""
    cats = CATEGORIAS[coluna]
    tabela = np.zeros(len(cats) + 1, bool)  # a última posição recebe o código -1 (vazio)
    tabela[np.flatnonzero(cats.isin(list(valores)))] = True
    return tabela[CODIGOS[coluna]]


def preparar_grade(passo):
    gi = np.round(DF["lat"].to_numpy() / passo).astype(np.int64)
    gj = np.round(DF["lon"].to_numpy() / passo).astype(np.int64)
    idx, _ = pd.factorize(gi * 10_000_000 + gj)
    _, primeiro = np.unique(idx, return_index=True)
    return idx, (gi[primeiro] * passo).astype(np.float32), (gj[primeiro] * passo).astype(np.float32)


def mascara_indicador(indicador, a, b, sub=slice(None)):
    """Máscara do indicador no período [a, b]; `sub` restringe a um subconjunto já selecionado."""
    if indicador == "aberturas":
        e = EMI[sub]
        return (e >= a) & (e <= b)
    if indicador == "fechamentos":
        f = FEC[sub]
        return (f >= a) & (f <= b)
    # estoque no fim do ano b: emitido até b e ainda aberto em b
    return (EMI[sub] <= b) & ELEGIVEL[sub] & (FEC_ABERTO[sub] > b)


@lru_cache(maxsize=128)
def mascara_regiao(regiao):
    if regiao == CIDADE_TODA:
        return np.ones(len(DF), bool)
    if regiao == "SERC":
        return SERC
    if regiao == "Restante da cidade":
        return ~SERC
    if regiao.startswith("SERC · "):
        return mascara_categoria("subsetor", [regiao.removeprefix("SERC · ")])
    if regiao.startswith("Regional · "):
        return mascara_categoria("regional", [regiao.removeprefix("Regional · ")])
    return mascara_categoria("bairro", [regiao.removeprefix("Bairro · ")])


def chave(valor):
    """Listas dos filtros viram tuplas para poderem ser usadas como chave de cache."""
    return tuple(valor) if valor else ()


@lru_cache(maxsize=64)
def _filtro(secoes, estrategicas, atividades, tipos_local, tipos_negocio, so_uip):
    filtro = np.ones(len(DF), bool)
    for coluna, valores in [("secao", secoes), ("decreto_420", estrategicas), ("atividade", atividades),
                            ("tipo_local", tipos_local), ("tipo_negocio", tipos_negocio)]:
        if valores:
            filtro &= mascara_categoria(coluna, valores)
    if so_uip:
        filtro &= UIP
    filtro.flags.writeable = False  # fica no cache: ninguém pode alterar
    return filtro


def agregar_grade(m, passo):
    idx, cel_lat, cel_lon = GRADES[passo]
    sel = idx[m]
    n = np.bincount(sel, minlength=len(cel_lat))
    n_serc = np.bincount(sel, weights=SERC[m], minlength=len(cel_lat))
    ok = np.flatnonzero(n)
    return cel_lat[ok], cel_lon[ok], n[ok], n_serc[ok] / n[ok]


GRADES = {passo: preparar_grade(passo) for _, passo, _ in NIVEIS}


def fmt(n):
    return f"{n:,.0f}".replace(",", ".")


def pct(x):
    return "–" if x is None or pd.isna(x) else f"{x:.1%}".replace(".", ",")


def figura_vazia(msg="Sem dados para os filtros escolhidos"):
    fig = go.Figure()
    fig.add_annotation(text=msg, showarrow=False, font=dict(color=COR_SUAVE))
    fig.update_layout(xaxis_visible=False, yaxis_visible=False, margin=dict(l=0, r=0, t=0, b=0))
    return fig


# ---------------------------------------------------------------- mapa: camadas fixas
# Desempenho: a figura do Plotly só tem dois traços, o calor e os lotes UIP. Malha da cidade, perímetros
# e contorno da região selecionada são desenhados direto no MapLibre pelo assets/ajuste_mapa.js
# (a partir de CONFIG_CAMADAS e das rotas /geo/... abaixo). Medido em nov/2026: no Plotly, qualquer
# mudança nas camadas do mapa (ligar um perímetro) custava 0,4–2,3 s de redesenho; trocar só os dados
# do calor custa ~10 ms. Polígonos como traços do Plotly também faziam ele testar o mouse contra ~90
# polígonos a cada movimento.
I_DADOS, I_UIPS = 0, 1

GEO_VAZIO = {"type": "FeatureCollection", "features": []}


def rgba(cor, alfa):
    r, g, b = (int(cor[i:i + 2], 16) for i in (1, 3, 5))
    return f"rgba({r},{g},{b},{alfa})"


def traco_vazio():
    return go.Scattermap(lat=[], lon=[], hoverinfo="skip").to_plotly_json()


def geo_de(geom):
    return {"type": "Feature", "properties": {}, "geometry": mapping(geom)} if geom is not None else GEO_VAZIO


# GeoJSON servido ao navegador (o MapLibre baixa uma vez e guarda). As ruas (eixo de ruas do IPPUC,
# geo/baixar_malha_ippuc.py) vão direto do arquivo, sem passar pelo json do Python.
GEOJSON = {
    "bairros": BAIRROS_GEO, "regionais": REGIONAIS_GEO, "serc": SERC_GEO,
    **{f"sub{i}": geo_de(SUBSETORES[nome]) for i, nome in enumerate(SUBSETORES)},
}
ARQUIVOS_GEOJSON = {nome: DADOS / f"{nome}.geojson" for nome in ["ruas_principais", "ruas_locais"]}


@lru_cache(maxsize=None)
def geojson_comprimido(nome):
    """GeoJSON de uma camada fixa, já em gzip (as ruas locais caem de 1,6 MB para ~270 KB)."""
    texto = ARQUIVOS_GEOJSON[nome].read_bytes() if nome in ARQUIVOS_GEOJSON else json.dumps(GEOJSON[nome]).encode()
    return gzip.compress(texto, 6)


# largura das ruas (px) conforme o zoom; nas principais, conforme a hierarquia viária "h"
# (1 estruturais e rodovias, 2 arteriais, 3 coletoras)
LARGURA_PRINCIPAIS = ["interpolate", ["exponential", 1.5], ["zoom"],
                      10, ["match", ["get", "h"], 1, 1.3, 2, 0.8, 0.45],
                      13, ["match", ["get", "h"], 1, 3.2, 2, 2.2, 1.4],
                      16, ["match", ["get", "h"], 1, 10, 2, 7.5, 5]]
LARGURA_LOCAIS = ["interpolate", ["exponential", 1.5], ["zoom"], 12.5, 0.5, 14, 1.2, 16, 3.5]

# camadas desenhadas no MapLibre, de baixo para cima. "sob_calor": fica embaixo do mapa de calor
# (as demais ficam por cima, para as linhas não sumirem no vermelho do centro). "chave": valor da caixa
# "Perímetros" que liga a camada (sem chave = sempre visível). A camada "destaque" é o contorno da região
# selecionada, trocado pelo navegador conforme a região.
CONFIG_CAMADAS = [
    dict(id="bairros-fundo", fonte="bairros", tipo="fill", cor="#eceeed", sob_calor=True),
    # ruas brancas sobre o cinza da cidade; as locais só aparecem a partir da escala de um bairro
    dict(id="ruas-locais", fonte="ruas_locais", tipo="line", cor="#ffffff", largura=LARGURA_LOCAIS,
         zoom_min=12.5, sob_calor=True),
    dict(id="ruas-principais", fonte="ruas_principais", tipo="line", cor="#ffffff", largura=LARGURA_PRINCIPAIS,
         sob_calor=True),
    dict(id="serc-fundo", fonte="serc", tipo="fill", cor=rgba(COR_SERC, 0.07), sob_calor=True, chave="serc"),
    dict(id="bairros-linha", fonte="bairros", tipo="line", cor="#a9b3ae", largura=0.7, sob_calor=True),
    dict(id="destaque", fonte="regiao", tipo="line", cor=rgba(COR_TITULO, 0.85), largura=4.5),
    dict(id="regionais", fonte="regionais", tipo="line", cor="#5f6d66", largura=2, chave="regionais"),
    dict(id="serc-linha", fonte="serc", tipo="line", cor=COR_SERC, largura=3, chave="serc"),
    *[dict(id=f"sub{i}", fonte=f"sub{i}", tipo="line", cor=CORES_SUBSETOR.get(nome, "#555555"), largura=2.5,
           chave=f"sub:{nome}") for i, nome in enumerate(SUBSETORES)],
]


def figura_base():
    fig = go.Figure([go.Scattermap(lat=[], lon=[], hoverinfo="skip") for _ in range(2)])
    centro = CIDADE.centroid
    oeste, sul, leste, norte = CIDADE.bounds
    fig.update_layout(
        map=dict(
            style=ESTILO_MAPA, center={"lat": centro.y, "lon": centro.x}, zoom=10.2,
            # arrastar e afastar ficam limitados aos arredores de Curitiba
            bounds=dict(west=oeste - 0.12, east=leste + 0.12, south=sul - 0.08, north=norte + 0.08),
        ),
        margin=dict(l=0, r=0, t=0, b=0), showlegend=False,
        # mantém zoom/posição do usuário ao trocar filtros; muda a cada região escolhida (ajuste_mapa.js)
        uirevision="curitiba",
        separators=",.",
    )
    return fig.to_dict()


FIGURA_BASE = figura_base()


def amostra(cor, texto, dica):
    return html.Span([html.Span(className="amostra", style={"borderColor": cor}), texto], title=dica)


OPCOES_PERIMETRO = [
    {"label": amostra(COR_SERC, "SERC", "Setor Especial da Região Central (perímetro oficial do IPPUC)"),
     "value": "serc"},
    *[{"label": amostra(CORES_SUBSETOR.get(nome, "#555555"), SIGLAS[nome], f"{nome} (perímetro oficial do IPPUC)"),
       "value": f"sub:{nome}"} for nome in SUBSETORES],
    {"label": amostra("#5f6d66", "Regionais", "Divisa das 10 administrações regionais (IPPUC)"),
     "value": "regionais"},
]


# ---------------------------------------------------------------- layout
# filtros mantêm o valor ao ir para a documentação e voltar
PERSISTIR = dict(persistence=True, persistence_type="session")


def bloco(titulo, *filhos):
    return html.Div([html.Div(titulo, className="rotulo"), *filhos], className="bloco")


PADRAO_TIPOS_LOCAL = ["local", "apoio"]  # "remoto" fica de fora: não representa atividade no endereço
PADRAO_TIPOS_NEGOCIO = list(DF["tipo_negocio"].cat.categories)


filtros = html.Aside(id="painel_filtros", className="filtros", children=[
    bloco("Período", dcc.RangeSlider(
        id="periodo", **PERSISTIR, min=ANO_INI, max=ANO_FIM, step=1, value=[ANO_INI, ANO_FIM],
        marks={ANO_INI: str(ANO_INI), ANO_FIM: str(ANO_FIM)},  # só as pontas
        allowCross=False,
    )),
    bloco("Indicador", dcc.RadioItems(
        id="indicador", **PERSISTIR, value="aberturas", className="opcoes",
        options=[
            {"label": "Aberturas (alvarás emitidos)", "value": "aberturas"},
            {"label": "Fechamentos (baixas)", "value": "fechamentos"},
            {"label": "Estoque ativo no fim do período", "value": "estoque"},
        ],
    )),
    bloco("Seção CNAE", dcc.Dropdown(
        id="secoes", **PERSISTIR, multi=True, placeholder="Todas",
        options=sorted(DF["secao"].cat.categories),
    )),
    bloco("Atividades estratégicas (Decreto 420)", dcc.Dropdown(
        id="estrategicas", **PERSISTIR, multi=True, placeholder="Todas (sem recorte)",
        options=[c for c in DF["decreto_420"].cat.categories if c != "Não estratégica"],
    )),
    # filtros de uso mais técnico ficam recolhidos; o contador no título avisa quando algum está alterado
    html.Details(className="mais-filtros", children=[
        html.Summary(["Mais filtros", html.Span(id="mais_filtros_ativos", className="contador")]),
        bloco("Atividade detalhada (CNAE)",
              dcc.Dropdown(id="atividades", multi=True, placeholder="Todas", **PERSISTIR)),
        bloco("Funcionamento", dcc.Checklist(
            id="tipos_local", **PERSISTIR, value=PADRAO_TIPOS_LOCAL, inline=True, className="opcoes",
            options=[{"label": t, "value": t} for t in ["local", "apoio", "remoto"]],
        )),
        bloco("Tipo de negócio", dcc.Checklist(
            id="tipos_negocio", **PERSISTIR, value=PADRAO_TIPOS_NEGOCIO, inline=True, className="opcoes",
            options=[{"label": t.capitalize(), "value": t} for t in DF["tipo_negocio"].cat.categories],
        )),
        bloco("Patrimônio (UIP)",
              dcc.Checklist(id="so_uip", **PERSISTIR, value=[], className="opcoes",
                            options=[{"label": "Somente alvarás em UIP", "value": "uip"}]),
              dcc.Checklist(id="camadas", **PERSISTIR, value=[], className="opcoes",
                            options=[{"label": "Mostrar lotes UIP no mapa", "value": "uips"}])),
    ]),
    # regional, bairro e região selecionada ficam sincronizados (ver sincronizar_regiao) e aproximam o mapa
    html.Div(className="duas-colunas", children=[
        bloco("Regional", dcc.Dropdown(id="regional", placeholder="Todas", options=list(REGIONAIS))),
        bloco("Bairro", dcc.Dropdown(
            id="bairro", placeholder="Todos",
            options=[{"label": b, "value": b, "search": f"{b} {REGIONAL_DO_BAIRRO[b]}",
                      "title": f"Regional {REGIONAL_DO_BAIRRO[b]}"} for b in BAIRROS],
        )),
    ]),
    bloco("Região selecionada", dcc.Dropdown(
        id="regiao", value=CIDADE_TODA, clearable=False, options=REGIOES,
    )),
    html.Div("Dica: use a roda do mouse para aproximar e arraste para mover o mapa.", className="dica"),
])


def kpi(id_, rotulo, classe=""):
    return html.Div([html.Div(rotulo, className="kpi-rotulo"), html.Div(id=id_, className="kpi-valor")],
                    className=f"kpi {classe}")


conteudo = html.Main(className="conteudo", children=[
    html.Div(className="kpis", children=[
        kpi("k_cidade", "Curitiba"),
        kpi("k_serc", "SERC", "kpi-serc"),
        kpi("k_resto", "Restante da cidade"),
        kpi("k_part", "Participação do SERC", "kpi-serc"),
        html.Div(id="k_legenda", className="kpi-legenda"),
    ]),
    html.Div(className="painel", children=[
        html.Div(className="cartao mapa", children=[
            # arrasta com o mouse e dá zoom pela roda; também aproxima ao escolher uma região nos filtros
            dcc.Graph(id="mapa", figure=FIGURA_BASE,
                      config={"displayModeBar": False, "scrollZoom": True, "doubleClick": False},
                      style={"height": "100%"}, responsive=True),
            # caixa flutuante sobre o mapa para mostrar/esconder o SERC, os subsetores e as regionais
            html.Div(className="perimetros", children=[
                html.Div("Perímetros", className="perimetros-titulo"),
                dcc.Checklist(id="perimetro", **PERSISTIR, value=["serc"], inline=True,
                              className="perimetros-opcoes", options=OPCOES_PERIMETRO),
            ]),
            html.Button("Ver Curitiba inteira", id="botao_cidade", className="botao-cidade", n_clicks=0),
            dcc.Store(id="enquadramento"),
            dcc.Store(id="vista"),       # retângulo visível no mapa (muda ao arrastar ou dar zoom)
            dcc.Store(id="mapa_chave"),  # o que os dados do mapa mostram agora (evita reenviar o mesmo)
            dcc.Store(id="config_camadas", data=CONFIG_CAMADAS),
            dcc.Store(id="camadas_aplicadas"),
        ]),
        html.Div(className="coluna-graficos", children=[
            html.Div(id="regiao_card", className="cartao regiao"),
            html.Div(className="cartao grafico", children=[
                dcc.Graph(id="g_atividades", config={"displayModeBar": False},
                          style={"height": "100%"}, responsive=True),
            ]),
            html.Div(className="cartao grafico", children=[
                dcc.Graph(id="g_evolucao", config={"displayModeBar": False},
                          style={"height": "100%"}, responsive=True),
            ]),
        ]),
    ]),
])

app = Dash(
    __name__, server=server, url_base_pathname="/mapa/", title="Mapa interativo | IPPUC",
    assets_folder=str(Path(__file__).resolve().parent / "assets"),
    suppress_callback_exceptions=True,  # as duas páginas não ficam no layout ao mesmo tempo
    external_stylesheets=["https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&display=swap"],
)

app.index_string = index_for("mapa")

def logo(arquivo, alt, classe=""):
    return html.Img(src=app.get_asset_url(f"logos/{arquivo}"), alt=alt, title=alt, className=f"logo {classe}")


def cabecalho(subtitulo, botao):
    return html.Header(className="cabecalho", children=[
        
        html.Div(subtitulo, className="subtitulo"),
        html.Div(className="acoes", children=[html.A("Mapa comparativo (até 6 mapas)", href="/comparativo/", className="botao", style={"marginRight":"8px"}), botao]),

    ])


pagina_mapa = [
    cabecalho("Mapa interativo dos alvarás comerciais",
              dcc.Link("Documentação", href="/mapa/documentacao", className="botao")),
    html.Div(className="corpo", children=[
        # só aparece no celular (ver estilo.css): abre e fecha o painel de filtros
        html.Button("Filtros", id="botao_filtros", className="botao-filtros", n_clicks=0),
        filtros, conteudo,
    ]),
]

pagina_documentacao = [
    cabecalho("Documentação dos dados e dos gráficos",
              dcc.Link("← Voltar ao mapa", href="/mapa/", className="botao")),
    html.Div(className="doc-corpo", children=[
        html.Nav(className="doc-indice", children=[
            html.Div("Nesta página", className="rotulo"),
            *[html.A(titulo, href=f"#{ancora}") for ancora, titulo, _ in SECOES],
        ]),
        html.Article(className="doc-texto", children=[
            html.Section(dcc.Markdown(texto, link_target="_blank"), id=ancora)
            for ancora, _, texto in SECOES
        ]),
    ]),
]

app.layout = html.Div(className="app", children=[
    dcc.Location(id="url"),
    html.Div(id="pagina", className="pagina", children=pagina_mapa),
])


# ---------------------------------------------------------------- callbacks
@app.callback(Output("pagina", "children"), Input("url", "pathname"))
def trocar_pagina(caminho):
    return pagina_documentacao if caminho.rstrip("/") == "/mapa/documentacao" else pagina_mapa


# celular: o botão "Filtros" abre/fecha o painel sem ir ao servidor
app.clientside_callback(
    """function (n) {
        const aberto = n % 2 === 1;
        return [aberto ? "filtros aberto" : "filtros",
                aberto ? "botao-filtros aberto" : "botao-filtros"];
    }""",
    Output("painel_filtros", "className"), Output("botao_filtros", "className"),
    Input("botao_filtros", "n_clicks"),
    prevent_initial_call=True,
)


@app.callback(
    Output("mais_filtros_ativos", "children"),
    Input("atividades", "value"), Input("tipos_local", "value"), Input("tipos_negocio", "value"),
    Input("so_uip", "value"), Input("camadas", "value"),
)
def contar_mais_filtros(atividades, tipos_local, tipos_negocio, so_uip, camadas):
    alterados = sum([
        bool(atividades),
        set(tipos_local or []) != set(PADRAO_TIPOS_LOCAL),
        set(tipos_negocio or []) != set(PADRAO_TIPOS_NEGOCIO),
        bool(so_uip),
        bool(camadas),
    ])
    return f"{alterados} {'ativo' if alterados == 1 else 'ativos'}" if alterados else ""


@app.callback(Output("atividades", "options"), Input("secoes", "value"))
def opcoes_atividade(secoes):
    if not secoes:
        return TODAS_ATIVIDADES
    return sorted(set().union(*(ATIVIDADES_POR_SECAO.get(s, set()) for s in secoes)))


TODAS_ATIVIDADES = sorted(DF["atividade"].dropna().unique())


FILTROS = [
    Input("periodo", "value"), Input("indicador", "value"),
    Input("secoes", "value"), Input("estrategicas", "value"), Input("atividades", "value"),
    Input("tipos_local", "value"), Input("tipos_negocio", "value"), Input("so_uip", "value"),
]


def recorte_da_vista(vista):
    """Nível de detalhe e recorte dos dados para o retângulo visível [oeste, sul, leste, norte].

    Na cidade inteira não há recorte. Mais perto, a grade fina vale só para a vista e uma folga do
    tamanho dela em volta; o recorte é arredondado para que arrastar um pouco não mude nada (e o mapa
    não seja redesenhado). Só quando a vista sai da folga ou muda de nível os dados são recalculados.
    """
    oeste, sul, leste, norte = vista
    lado = max(leste - oeste, norte - sul)
    nivel = next(i for i, nv in enumerate(NIVEIS) if lado <= nv[0])
    if nivel == len(NIVEIS) - 1:
        return nivel, None
    q = NIVEIS[nivel][0] / 2  # passo do arredondamento
    return nivel, (math.floor((oeste - lado) / q) * q, math.floor((sul - lado) / q) * q,
                   math.ceil((leste + lado) / q) * q, math.ceil((norte + lado) / q) * q)


# retângulo visível: o da região escolhida ou o que o usuário deixou ao arrastar/dar zoom. Calculado no
# navegador (assets/ajuste_mapa.js) para não fazer uma ida ao servidor a mais a cada arraste.
app.clientside_callback(
    ClientsideFunction(namespace="mapa", function_name="vista"),
    Output("vista", "data"), Input("mapa", "relayoutData"), Input("enquadramento", "data"),
)


@app.server.route(f"{app.config.routes_pathname_prefix}geo/<nome>.geojson")
def servir_geojson(nome):
    """Malha e perímetros para o MapLibre; /geo/regiao.geojson?nome=... é o contorno de uma região."""
    if nome == "regiao":
        regiao = flask.request.args.get("nome", "")
        dados = geo_de(geometria_regiao(regiao)) if regiao in REGIOES else GEO_VAZIO
        return app.server.response_class(json.dumps(dados), mimetype="application/geo+json")
    if nome not in GEOJSON and nome not in ARQUIVOS_GEOJSON:
        return "não encontrado", 404
    cabecalhos = {"Cache-Control": "max-age=3600", "Vary": "Accept-Encoding"}
    if "gzip" in flask.request.headers.get("Accept-Encoding", ""):
        return app.server.response_class(geojson_comprimido(nome), mimetype="application/geo+json",
                                         headers={**cabecalhos, "Content-Encoding": "gzip"})
    return app.server.response_class(gzip.decompress(geojson_comprimido(nome)), mimetype="application/geo+json",
                                     headers=cabecalhos)


# perímetros e contorno da região selecionada: aplicados direto no MapLibre (assets/ajuste_mapa.js),
# sem ida ao servidor e sem redesenhar a figura do Plotly
app.clientside_callback(
    ClientsideFunction(namespace="mapa", function_name="camadas"),
    Output("camadas_aplicadas", "data"),
    Input("config_camadas", "data"), Input("perimetro", "value"), Input("regiao", "value"),
)


@app.callback(
    Output("mapa", "figure"), Output("mapa_chave", "data"),
    *FILTROS, Input("camadas", "value"), Input("vista", "data"),
    State("regiao", "value"), State("mapa_chave", "data"),
)
def atualizar_mapa(periodo, indicador, secoes, estrategicas, atividades, tipos_local, tipos_negocio, so_uip,
                   camadas, vista, regiao, chave_atual):
    """Troca só os dados do mapa de calor (e dos lotes UIP), por Patch, quando eles mudam."""
    filtros = tuple(map(chave, [secoes, estrategicas, atividades, tipos_local, tipos_negocio, so_uip]))
    nivel, recorte = recorte_da_vista(vista or enquadramento(regiao or CIDADE_TODA))
    args = (tuple(periodo), indicador, filtros, "uips" in (camadas or []), nivel, recorte)
    nova_chave = repr(args)
    if nova_chave == chave_atual:
        return no_update, no_update  # arrastou/deu zoom sem sair da área já carregada

    dados, uips = camadas_dinamicas(*args)
    fig = Patch()
    fig["data"][I_DADOS] = dados
    fig["data"][I_UIPS] = uips
    return fig, nova_chave


@lru_cache(maxsize=32)
def camadas_dinamicas(periodo, indicador, filtros, com_uips, nivel, recorte):
    a, b = periodo
    sel = _filtro(*filtros) & mascara_indicador(indicador, a, b)
    _, passo_calor, raio = NIVEIS[nivel]
    if recorte:
        oeste, sul, leste, norte = recorte
        sel = sel & (LAT >= sul) & (LAT <= norte) & (LON >= oeste) & (LON <= leste)

    dados = traco_vazio()
    if sel.any():
        lat, lon, n, _ = agregar_grade(sel, passo_calor)
        # peso = contagem limitada ao percentil 98, para poucos pontos extremos não apagarem o resto.
        # A saturação e o raio acompanham o zoom no navegador: assets/ajuste_mapa.js
        dados = go.Densitymap(
            lat=lat, lon=lon, z=n.astype(np.uint16 if n.max() < 65535 else np.uint32),
            radius=raio, meta=[passo_calor],
            colorscale=[[0, "rgba(254,224,139,0)"], [0.3, "rgba(254,224,139,0.35)"],
                        [0.55, "rgba(253,174,97,0.8)"], [0.8, "#f46d43"], [1, "#b2182b"]],
            zmin=0, zmax=max(float(np.quantile(n, 0.98)), 1.0),
            showscale=False, hoverinfo="skip", name="Concentração",
        ).to_plotly_json()

    uips = traco_vazio()
    if com_uips:
        uips = go.Scattermap(
            lat=UIPS["lat"], lon=UIPS["lon"], mode="markers",
            marker=dict(size=7, color=COR_UIP, opacity=0.9),
            text=UIPS["logradouro"] + ", " + UIPS["numero"].fillna(0).astype(int).astype(str),
            hovertemplate="UIP · %{text}<extra></extra>", name="UIPs",
        ).to_plotly_json()

    return dados, uips


@app.callback(
    Output("regiao", "value"), Output("regional", "value"), Output("bairro", "value"),
    Output("enquadramento", "data"),
    Input("regiao", "value"), Input("regional", "value"), Input("bairro", "value"),
    Input("botao_cidade", "n_clicks"),
)
def sincronizar_regiao(regiao, regional, bairro, _cliques):
    """Mantém regional, bairro e região selecionada coerentes e diz ao mapa onde aproximar."""
    origem = ctx.triggered_id
    if origem == "botao_cidade":
        regiao = CIDADE_TODA
    elif origem == "regional":
        regiao = f"Regional · {regional}" if regional else CIDADE_TODA
    elif origem == "bairro":
        regiao = f"Bairro · {bairro}" if bairro else (f"Regional · {regional}" if regional else CIDADE_TODA)
    if regiao not in REGIOES:
        regiao = CIDADE_TODA

    if regiao.startswith("Bairro · "):
        bairro = regiao.removeprefix("Bairro · ")
        regional = REGIONAL_DO_BAIRRO[bairro]
    elif regiao.startswith("Regional · "):
        regional, bairro = regiao.removeprefix("Regional · "), None
    else:
        regional = bairro = None
    # o carimbo de tempo faz o mapa reenquadrar mesmo quando a região não mudou (ex.: "Ver Curitiba
    # inteira" depois de o usuário arrastar o mapa)
    return regiao, regional, bairro, {"bbox": enquadramento(regiao), "t": time.time()}


# o zoom é calculado no navegador, que conhece o tamanho real do mapa na tela (assets/ajuste_mapa.js)
app.clientside_callback(
    ClientsideFunction(namespace="mapa", function_name="enquadrar"),
    Output("mapa", "figure", allow_duplicate=True), Input("enquadramento", "data"),
    prevent_initial_call="initial_duplicate",
)


@app.callback(
    Output("k_cidade", "children"), Output("k_serc", "children"), Output("k_resto", "children"),
    Output("k_part", "children"), Output("k_legenda", "children"),
    Output("regiao_card", "children"), Output("g_atividades", "figure"), Output("g_evolucao", "figure"),
    *FILTROS, Input("regiao", "value"),
)
def atualizar_paineis(periodo, indicador, secoes, estrategicas, atividades, tipos_local, tipos_negocio, so_uip,
                      regiao):
    filtros = tuple(map(chave, [secoes, estrategicas, atividades, tipos_local, tipos_negocio, so_uip]))
    return calcular_paineis(tuple(periodo), indicador, filtros, regiao)


def contar(m):
    return int(np.count_nonzero(m))


@lru_cache(maxsize=64)
def calcular_paineis(periodo, indicador, filtros, regiao):
    a, b = periodo
    base = _filtro(*filtros)
    mi = base & mascara_indicador(indicador, a, b)
    n_cidade, n_serc = contar(mi), contar(mi & SERC)
    periodo_txt = f"fim de {b}" if indicador == "estoque" else (f"{a}" if a == b else f"{a}–{b}")
    legenda = [html.Span(INDICADORES[indicador]), html.Span(periodo_txt, className="kpi-periodo")]

    # ---- cartão da região
    mr = mascara_regiao(regiao)
    m_ab, m_fe, m_es = (mascara_indicador(i, a, b) for i in ("aberturas", "fechamentos", "estoque"))

    def resumo(m):
        ab, fe = contar(m & m_ab), contar(m & m_fe)
        return [ab, fe, ab - fe, contar(m & m_es)]

    linhas = ["Aberturas", "Fechamentos", "Saldo líquido", f"Estoque ativo ({b})"]
    reg, cid = resumo(base & mr), resumo(base)
    n_reg = contar(mi & mr)
    tabela = html.Table(className="tabela", children=[
        html.Thead(html.Tr([html.Th(""), html.Th("Região"), html.Th("Cidade"), html.Th("%")])),
        html.Tbody([
            html.Tr([html.Td(l), html.Td(fmt(r)), html.Td(fmt(c)), html.Td(pct(r / c) if c else "–")])
            for l, r, c in zip(linhas, reg, cid)
        ]),
    ])
    card = [
        html.Div(className="regiao-topo", children=[
            html.Div([html.Div("Região selecionada", className="kpi-rotulo"),
                      html.Div(regiao, className="regiao-nome")]),
            html.Div([html.Div(f"{INDICADORES[indicador]} · {periodo_txt}", className="kpi-rotulo"),
                      html.Div([html.Span(fmt(n_reg), className="regiao-num"),
                                html.Span(f"  {pct(n_reg / n_cidade) if n_cidade else '–'} da cidade",
                                          className="regiao-part")])],
                     className="regiao-dir"),
        ]),
        tabela,
    ]

    cor = COR_VERDE

    # ---- principais atividades
    cod = CODIGOS["atividade"]
    n_cat = len(CATEGORIAS["atividade"])

    def por_atividade(m):
        c = cod[m]
        return np.bincount(c[c >= 0], minlength=n_cat)

    cnt_reg = por_atividade(mi & mr)
    ordem = np.argsort(-cnt_reg, kind="stable")[:7]
    ordem = ordem[cnt_reg[ordem] > 0]
    if len(ordem):
        valores = cnt_reg[ordem]
        nomes = np.asarray(CATEGORIAS["atividade"][ordem], dtype=object)
        part = valores / por_atividade(mi)[ordem]
        rotulos = [t if len(t) <= 42 else t[:41] + "…" for t in nomes]
        fig_at = go.Figure(go.Bar(
            x=valores[::-1], y=rotulos[::-1], orientation="h", marker_color=cor,
            customdata=np.column_stack([part[::-1], nomes[::-1]]),
            hovertemplate="%{customdata[1]}<br>%{x:,} alvarás · %{customdata[0]:.1%} da cidade<extra></extra>",
            text=[pct(p) for p in part[::-1]], textposition="outside", cliponaxis=False,
            textfont=dict(size=10, color=COR_VERDE_TEXTO),
        ))
        fig_at.update_layout(
            title=dict(text="Principais atividades na região <span style='font-size:11px;color:#6b7785'>"
                            "(rótulo = % da cidade)</span>", x=0),
            margin=dict(l=0, r=40, t=30, b=0), plot_bgcolor="white", paper_bgcolor="white",
            xaxis=dict(showgrid=False, showticklabels=False), yaxis=dict(tickfont=dict(size=11)),
            separators=",.",
        )
    else:
        fig_at = figura_vazia()

    # ---- evolução anual
    anos = list(range(ANO_INI, ANO_FIM + 1))

    def serie_anual(m):
        if indicador in ("aberturas", "fechamentos"):
            v = (EMI if indicador == "aberturas" else FEC)[m]
            v = v[(v >= ANO_INI) & (v <= ANO_FIM)]
            return np.bincount((v - ANO_INI).astype(int), minlength=len(anos)).tolist()
        m = m & ELEGIVEL
        e, f = EMI[m], FEC_ABERTO[m]
        return [contar((e <= ano) & (f > ano)) for ano in anos]

    n_r, n_c = serie_anual(base & mr), serie_anual(base)
    part_ano = [r / c * 100 if c else None for r, c in zip(n_r, n_c)]
    fig_ev = go.Figure()
    fig_ev.add_bar(
        x=anos, y=n_r, name=INDICADORES[indicador],
        marker_color=[cor if a <= ano <= b else COR_VERDE_CLARO for ano in anos],
        hovertemplate="%{x}: %{y:,}<extra></extra>",
    )
    fig_ev.add_scatter(
        x=anos, y=part_ano, name="% da cidade", yaxis="y2", mode="lines+markers",
        line=dict(color=COR_VERDE_ESCURO, width=2), marker=dict(size=5),
        hovertemplate="%{x}: %{y:.1f}% da cidade<extra></extra>",
    )
    fig_ev.add_vline(x=2024.5, line_dash="dot", line_color=COR_VERDE_TEXTO)
    fig_ev.add_annotation(x=2024.5, y=0.98, yref="paper", text="programa ", showarrow=False,
                          xanchor="right", yanchor="top", font=dict(size=10, color=COR_VERDE_TEXTO))
    fig_ev.update_layout(
        title=dict(text=f"Evolução anual na região · {INDICADORES[indicador].lower()}",
                   x=0, y=0.98, yref="container", yanchor="top"),
        margin=dict(l=0, r=0, t=52, b=0), plot_bgcolor="white", paper_bgcolor="white",
        legend=dict(orientation="h", y=1.01, x=0, xanchor="left", yanchor="bottom", font=dict(size=10)),
        xaxis=dict(dtick=1, tickfont=dict(size=10)),
        yaxis=dict(gridcolor="#e8f2ec", tickfont=dict(size=10)),
        yaxis2=dict(overlaying="y", side="right", rangemode="tozero", showgrid=False,
                    ticksuffix="%", tickfont=dict(size=10)),
        separators=",.", bargap=0.25,
    )

    return (fmt(n_cidade), fmt(n_serc), fmt(n_cidade - n_serc),
            pct(n_serc / n_cidade) if n_cidade else "–", legenda, card, fig_at.to_dict(), fig_ev.to_dict())


if __name__ == "__main__":
    raise SystemExit("Inicie o painel pela raiz: python portal.py")
