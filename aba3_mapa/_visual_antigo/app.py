"""
Painel Curitiba de Volta ao Centro — Aba 3: Mapa interativo (protótipo em Dash).

Rodar (na pasta do projeto, depois de preparar_dados.py):
    python aba3_mapa/app.py
e abrir http://127.0.0.1:8050
"""

import json
import urllib.request
from pathlib import Path

import numpy as np
import pandas as pd
import plotly.graph_objects as go
import plotly.io as pio
import shapely
from dash import Dash, Input, Output, State, dcc, html, no_update
from shapely.geometry import shape

from documentacao import SECOES

DADOS = Path(__file__).resolve().parent / "dados"
ANO_INI, ANO_FIM = 2015, 2025

# identidade visual: azul UFPR, verde IPPUC
COR_MARINHO = "#0d3558"
COR_SERC = "#1b5e9e"      # azul UFPR
COR_CIDADE = "#459e5f"    # verde IPPUC
COR_UIP = "#d35400"
COR_TEXTO = "#1d2b3a"
COR_SUAVE = "#66768a"
COR_FORA = "#d9dee5"
FONTE = "Roboto, 'Segoe UI', system-ui, sans-serif"

pio.templates["painel"] = go.layout.Template(layout=dict(
    font=dict(family=FONTE, color=COR_TEXTO, size=12),
    title=dict(font=dict(family=FONTE, color=COR_MARINHO, size=13)),
    plot_bgcolor="white", paper_bgcolor="white",
    hoverlabel=dict(font=dict(family=FONTE), bgcolor="white", bordercolor=COR_SERC),
))
pio.templates.default = "plotly_white+painel"

INDICADORES = {
    "aberturas": "Aberturas",
    "fechamentos": "Fechamentos",
    "estoque": "Estoque ativo",
}

FOCOS = {
    # centro, zoom, passo da grade do calor (graus), passo da grade das bolhas (graus)
    "serc": ({"lat": -25.4290, "lon": -49.2700}, 14.2, 0.0002, 0.0008),
    "cidade": ({"lat": -25.4950, "lon": -49.2900}, 10.6, 0.001, 0.005),
}

# mapa base vetorial gratuito do OpenFreeMap (sem chave de API).
# Estilos disponíveis: "liberty" (parecido com o Google Maps), "positron" (cinza claro), "bright".
ESTILO_OPENFREEMAP = "liberty"


# camadas do estilo que só poluem o mapa de calor (ícones de POI, setas de mão única, prédios 3D)
CAMADAS_OCULTAS = ("poi_", "road_one_way_arrow", "building-3d", "highway-shield", "road_shield", "road_area_pattern")


def limpar_estilo(estilo):
    estilo["layers"] = [c for c in estilo["layers"] if not c["id"].startswith(CAMADAS_OCULTAS)]
    return estilo


def carregar_estilo(nome):
    """Baixa o estilo do OpenFreeMap (com cópia local para uso sem internet).

    O estilo vai para o Plotly já como dicionário: passando só a URL, o Plotly às vezes
    tenta ler as camadas antes do download terminar e o mapa fica em branco.
    """
    cache = DADOS / f"estilo_mapa_{nome}.json"
    try:
        pedido = urllib.request.Request(
            f"https://tiles.openfreemap.org/styles/{nome}",
            headers={"User-Agent": "Mozilla/5.0 (painel-curitiba-volta-ao-centro)"},  # sem isso: 403
        )
        with urllib.request.urlopen(pedido, timeout=10) as r:
            estilo = json.load(r)
        cache.write_text(json.dumps(estilo), encoding="utf-8")
        return limpar_estilo(estilo)
    except OSError:
        if cache.exists():
            return limpar_estilo(json.loads(cache.read_text(encoding="utf-8")))
        # último recurso: mapa cinza raster da Esri
        return {
            "version": 8,
            "sources": {"esri": {
                "type": "raster", "tileSize": 256,
                "attribution": "Esri, HERE, Garmin, © OpenStreetMap contributors",
                "tiles": ["https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/"
                          "World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}"],
            }},
            "layers": [{"id": "esri", "type": "raster", "source": "esri"}],
        }


# ---------------------------------------------------------------- dados
def carregar():
    df = pd.read_parquet(DADOS / "alvaras_mapa.parquet")
    for c in ["tipo_negocio", "tipo_local", "secao", "atividade", "setor", "decreto_420", "subsetor", "bairro"]:
        df[c] = df[c].astype("category")
    df["ano_emissao"] = df["ano_emissao"].astype("float32")
    df["ano_fechamento"] = df["ano_fechamento"].astype("float32")
    serc = json.loads((DADOS / "serc_perimetro.geojson").read_text(encoding="utf-8"))
    arq_bairros = DADOS / "bairros.geojson"
    bairros = json.loads(arq_bairros.read_text(encoding="utf-8")) if arq_bairros.exists() else None
    uips = pd.read_parquet(DADOS / "uips.parquet")
    return df, serc, bairros, uips


DF, SERC_GEO, BAIRROS_GEO, UIPS = carregar()
ESTILO_MAPA = carregar_estilo(ESTILO_OPENFREEMAP)
SERC_POLIGONO = shape(SERC_GEO["features"][0]["geometry"])
BAIRROS_POLIGONOS = (
    {f["properties"]["nome"]: shape(f["geometry"]) for f in BAIRROS_GEO["features"]} if BAIRROS_GEO else {}
)

REGIOES = ["SERC", "Curitiba (cidade toda)", "Restante da cidade"]
REGIOES += [f"SERC · {s}" for s in DF["subsetor"].cat.categories]
REGIOES += [f"Bairro · {b}" for b in BAIRROS_POLIGONOS]


def mascara_indicador(d, indicador, a, b):
    if indicador == "aberturas":
        return d["ano_emissao"].between(a, b)
    if indicador == "fechamentos":
        return d["ano_fechamento"].between(a, b)
    # estoque no fim do ano b: emitido até b e ainda aberto em b.
    # Sem data de fechamento, conta só se a situação atual é ativa.
    aberto = (d["ano_fechamento"] > b) | (d["ano_fechamento"].isna() & d["ativo"])
    return (d["ano_emissao"] <= b) & aberto


def mascara_regiao(d, regiao):
    if regiao == "Curitiba (cidade toda)":
        return pd.Series(True, index=d.index)
    if regiao == "SERC":
        return d["serc"]
    if regiao == "Restante da cidade":
        return ~d["serc"]
    if regiao.startswith("SERC · "):
        return d["subsetor"] == regiao.removeprefix("SERC · ")
    return d["bairro"] == regiao.removeprefix("Bairro · ")


def filtrar(secoes, estrategicas, atividades, tipos_local, tipos_negocio, so_uip):
    filtro = pd.Series(True, index=DF.index)
    if secoes:
        filtro &= DF["secao"].isin(secoes)
    if estrategicas:
        filtro &= DF["decreto_420"].isin(estrategicas)
    if atividades:
        filtro &= DF["atividade"].isin(atividades)
    if tipos_local:
        filtro &= DF["tipo_local"].isin(tipos_local)
    if tipos_negocio:
        filtro &= DF["tipo_negocio"].isin(tipos_negocio)
    if so_uip:
        filtro &= DF["uip"]
    return DF[filtro]


def agregar_grade(d, passo):
    g = pd.DataFrame({
        "lat": (d["lat"] / passo).round() * passo,
        "lon": (d["lon"] / passo).round() * passo,
        "serc": d["serc"],
    })
    return g.groupby(["lat", "lon"], as_index=False).agg(n=("serc", "size"), serc=("serc", "mean"))


def fmt(n):
    return f"{n:,.0f}".replace(",", ".")


def pct(x):
    return "–" if x is None or pd.isna(x) else f"{x:.1%}".replace(".", ",")


def figura_vazia(msg="Sem dados para os filtros escolhidos"):
    fig = go.Figure()
    fig.add_annotation(text=msg, showarrow=False, font=dict(color=COR_SUAVE))
    fig.update_layout(xaxis_visible=False, yaxis_visible=False, margin=dict(l=0, r=0, t=0, b=0))
    return fig


# ---------------------------------------------------------------- layout
# filtros mantêm o valor ao ir para a documentação e voltar
PERSISTIR = dict(persistence=True, persistence_type="session")


def bloco(titulo, *filhos):
    return html.Div([html.Div(titulo, className="rotulo"), *filhos], className="bloco")


filtros = html.Aside(className="filtros", children=[
    bloco("Período", dcc.RangeSlider(
        id="periodo", **PERSISTIR, min=ANO_INI, max=ANO_FIM, step=1, value=[ANO_INI, ANO_FIM],
        marks={a: {"label": f"{a % 100:02d}"} for a in range(ANO_INI, ANO_FIM + 1)},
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
    bloco("Atividade detalhada (CNAE)", dcc.Dropdown(id="atividades", multi=True, placeholder="Todas", **PERSISTIR)),
    bloco("Funcionamento", dcc.Checklist(
        id="tipos_local", **PERSISTIR, value=["local", "apoio"], inline=True, className="opcoes",
        options=[{"label": t, "value": t} for t in ["local", "apoio", "remoto"]],
    )),
    bloco("Tipo de negócio", dcc.Checklist(
        id="tipos_negocio", **PERSISTIR, value=list(DF["tipo_negocio"].cat.categories), inline=True, className="opcoes",
        options=[{"label": t.capitalize(), "value": t} for t in DF["tipo_negocio"].cat.categories],
    )),
    bloco("Patrimônio (UIP)",
          dcc.Checklist(id="so_uip", **PERSISTIR, value=[], className="opcoes",
                        options=[{"label": "Somente alvarás em UIP", "value": "uip"}]),
          dcc.Checklist(id="camadas", **PERSISTIR, value=[], className="opcoes",
                        options=[{"label": "Mostrar lotes UIP no mapa", "value": "uips"}])),
    html.Div(className="duas-colunas", children=[
        bloco("Mapa", dcc.RadioItems(
            id="foco", **PERSISTIR, value="serc", className="opcoes",
            options=[{"label": "SERC", "value": "serc"}, {"label": "Curitiba", "value": "cidade"}],
        )),
        bloco("Visualização", dcc.RadioItems(
            id="visual", **PERSISTIR, value="calor", className="opcoes",
            options=[{"label": "Calor", "value": "calor"}, {"label": "Bolhas", "value": "bolhas"}],
        )),
    ]),
    bloco("Região para comparar", dcc.Dropdown(
        id="regiao", **PERSISTIR, value="SERC", clearable=False, options=REGIOES,
    )),
    html.Div("Dica: clique no mapa para selecionar a região.", className="dica"),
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
            dcc.Graph(id="mapa", config={"displaylogo": False, "scrollZoom": True},
                      style={"height": "100%"}, responsive=True),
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
    __name__, title="Curitiba de Volta ao Centro · Mapa",
    suppress_callback_exceptions=True,  # as duas páginas não ficam no layout ao mesmo tempo
    external_stylesheets=["https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&display=swap"],
)


def logo(arquivo, alt, classe=""):
    return html.Img(src=app.get_asset_url(f"logos/{arquivo}"), alt=alt, title=alt, className=f"logo {classe}")


def cabecalho(subtitulo, botao):
    return html.Header(className="cabecalho", children=[
        html.Div("Curitiba de Volta ao Centro", className="titulo"),
        html.Div(subtitulo, className="subtitulo"),
        html.Div(className="acoes", children=[botao]),
        html.Div(className="logos", children=[
            logo("ippuc.svg", "IPPUC – Instituto de Pesquisa e Planejamento Urbano de Curitiba", "logo-ippuc"),
            logo("ufpr.png", "Universidade Federal do Paraná", "logo-ufpr"),
            logo("cecd.png", "Coordenadoria de Estatística e Ciência de Dados – UFPR", "logo-cecd"),
        ]),
    ])


pagina_mapa = [
    cabecalho("Mapa interativo dos alvarás comerciais",
              dcc.Link("Documentação", href="/documentacao", className="botao")),
    html.Div(className="corpo", children=[filtros, conteudo]),
]

pagina_documentacao = [
    cabecalho("Documentação dos dados e dos gráficos",
              dcc.Link("← Voltar ao mapa", href="/", className="botao")),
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
    return pagina_documentacao if caminho == "/documentacao" else pagina_mapa


@app.callback(Output("atividades", "options"), Input("secoes", "value"))
def opcoes_atividade(secoes):
    base = DF[DF["secao"].isin(secoes)] if secoes else DF
    return sorted(base["atividade"].dropna().unique())


FILTROS = [
    Input("periodo", "value"), Input("indicador", "value"),
    Input("secoes", "value"), Input("estrategicas", "value"), Input("atividades", "value"),
    Input("tipos_local", "value"), Input("tipos_negocio", "value"), Input("so_uip", "value"),
]


@app.callback(
    Output("mapa", "figure"),
    *FILTROS, Input("foco", "value"), Input("visual", "value"), Input("camadas", "value"),
)
def atualizar_mapa(periodo, indicador, secoes, estrategicas, atividades, tipos_local, tipos_negocio, so_uip,
                   foco, visual, camadas):
    a, b = periodo
    base = filtrar(secoes, estrategicas, atividades, tipos_local, tipos_negocio, so_uip)
    sel = base[mascara_indicador(base, indicador, a, b)]
    centro, zoom, passo_calor, passo_bolha = FOCOS[foco]
    if foco == "serc":
        # no enquadramento do centro só desenha o entorno, com grade mais fina
        sel = sel[sel["lat"].between(-25.46, -25.40) & sel["lon"].between(-49.31, -49.23)]

    fig = go.Figure()

    if BAIRROS_GEO:
        nomes = list(BAIRROS_POLIGONOS)
        fig.add_trace(go.Choroplethmap(
            geojson=BAIRROS_GEO, featureidkey="properties.nome", locations=nomes, z=[0] * len(nomes),
            colorscale=[[0, "rgba(0,0,0,0.01)"], [1, "rgba(0,0,0,0.01)"]], showscale=False,
            marker_line_color="#7f8c8d", marker_line_width=0.6,
            hovertemplate="%{location}<extra>Bairro</extra>", name="Bairros",
        ))

    # polígono clicável do SERC + contorno forte
    fig.add_trace(go.Choroplethmap(
        geojson=SERC_GEO, featureidkey="properties.nome", locations=["SERC"], z=[1],
        colorscale=[[0, "rgba(27,94,158,0.07)"], [1, "rgba(27,94,158,0.07)"]], showscale=False,
        marker_line_width=0, hovertemplate="SERC<br>perímetro aproximado<extra></extra>", name="SERC",
    ))
    x, y = SERC_POLIGONO.exterior.xy
    fig.add_trace(go.Scattermap(
        lon=list(x), lat=list(y), mode="lines", line=dict(color=COR_SERC, width=3),
        hoverinfo="skip", name="Perímetro SERC",
    ))

    if len(sel) and visual == "calor":
        g = agregar_grade(sel, passo_calor)
        # normaliza pelo percentil 98 para poucos pontos extremos não apagarem o resto
        peso = np.clip(g["n"] / max(g["n"].quantile(0.98), 1), 0, 1)
        fig.add_trace(go.Densitymap(
            lat=g["lat"], lon=g["lon"], z=peso, radius=14 if foco == "serc" else 7,
            colorscale=[[0, "rgba(254,224,139,0)"], [0.3, "rgba(254,224,139,0.35)"],
                        [0.55, "rgba(253,174,97,0.8)"], [0.8, "#f46d43"], [1, "#b2182b"]],
            zmin=0, zmax=1, showscale=False, hoverinfo="skip", name="Concentração",
        ))
    elif len(sel):
        g = agregar_grade(sel, passo_bolha)
        fig.add_trace(go.Scattermap(
            lat=g["lat"], lon=g["lon"], mode="markers",
            marker=dict(
                size=4 + 26 * np.sqrt(g["n"] / g["n"].max()),
                color=np.where(g["serc"] >= 0.5, COR_SERC, COR_CIDADE), opacity=0.55,
            ),
            customdata=g["n"], hovertemplate="%{customdata:,} alvarás<extra></extra>", name="Alvarás",
        ))

    if "uips" in camadas:
        fig.add_trace(go.Scattermap(
            lat=UIPS["lat"], lon=UIPS["lon"], mode="markers",
            marker=dict(size=7, color=COR_UIP, opacity=0.9),
            text=UIPS["logradouro"] + ", " + UIPS["numero"].fillna(0).astype(int).astype(str),
            hovertemplate="UIP · %{text}<extra></extra>", name="UIPs",
        ))

    fig.update_layout(
        map=dict(style=ESTILO_MAPA, center=centro, zoom=zoom),
        margin=dict(l=0, r=0, t=0, b=0), showlegend=False,
        uirevision=foco,  # mantém zoom/posição ao trocar filtros
        separators=",.",
    )
    return fig


@app.callback(Output("regiao", "value"), Input("mapa", "clickData"), prevent_initial_call=True)
def clique_no_mapa(click):
    if not click:
        return no_update
    p = click["points"][0]
    if p.get("location") == "SERC":
        return "SERC"
    if p.get("location") in BAIRROS_POLIGONOS:
        return f"Bairro · {p['location']}"
    if "lat" in p and "lon" in p:
        if shapely.contains_xy(SERC_POLIGONO, p["lon"], p["lat"]):
            return "SERC"
        for nome, poli in BAIRROS_POLIGONOS.items():
            if shapely.contains_xy(poli, p["lon"], p["lat"]):
                return f"Bairro · {nome}"
        return "Restante da cidade"
    return no_update


@app.callback(
    Output("k_cidade", "children"), Output("k_serc", "children"), Output("k_resto", "children"),
    Output("k_part", "children"), Output("k_legenda", "children"),
    Output("regiao_card", "children"), Output("g_atividades", "figure"), Output("g_evolucao", "figure"),
    *FILTROS, Input("regiao", "value"),
)
def atualizar_paineis(periodo, indicador, secoes, estrategicas, atividades, tipos_local, tipos_negocio, so_uip,
                      regiao):
    a, b = periodo
    base = filtrar(secoes, estrategicas, atividades, tipos_local, tipos_negocio, so_uip)
    mi = mascara_indicador(base, indicador, a, b)
    sel = base[mi]
    n_cidade, n_serc = len(sel), int(sel["serc"].sum())
    periodo_txt = f"fim de {b}" if indicador == "estoque" else (f"{a}" if a == b else f"{a}–{b}")
    legenda = [html.Span(INDICADORES[indicador]), html.Span(periodo_txt, className="kpi-periodo")]

    # ---- cartão da região
    mr = mascara_regiao(base, regiao)
    br = base[mr]

    def contar(d):
        ab = int(d["ano_emissao"].between(a, b).sum())
        fe = int(d["ano_fechamento"].between(a, b).sum())
        es = int(mascara_indicador(d, "estoque", a, b).sum())
        return [ab, fe, ab - fe, es]

    linhas = ["Aberturas", "Fechamentos", "Saldo líquido", f"Estoque ativo ({b})"]
    reg, cid = contar(br), contar(base)
    n_reg = int((mi & mr).sum())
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

    cor = COR_SERC if regiao.startswith("SERC") else COR_CIDADE

    # ---- principais atividades
    sel_reg = sel[mascara_regiao(sel, regiao)]
    top = sel_reg["atividade"].value_counts().head(7)
    if len(top) and top.iloc[0] > 0:
        part = (top / sel["atividade"].value_counts().reindex(top.index)).fillna(0)
        rotulos = [t if len(t) <= 42 else t[:41] + "…" for t in top.index]
        fig_at = go.Figure(go.Bar(
            x=top.values[::-1], y=rotulos[::-1], orientation="h", marker_color=cor,
            customdata=np.column_stack([part.values[::-1], top.index[::-1]]),
            hovertemplate="%{customdata[1]}<br>%{x:,} alvarás · %{customdata[0]:.1%} da cidade<extra></extra>",
            text=[pct(p) for p in part.values[::-1]], textposition="outside", cliponaxis=False,
            textfont=dict(size=10, color=COR_SUAVE),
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
    n_r, n_c = [], []
    for ano in anos:
        m_ano = mascara_indicador(base, indicador, ano, ano)
        n_r.append(int((m_ano & mr).sum()))
        n_c.append(int(m_ano.sum()))
    part_ano = [r / c * 100 if c else None for r, c in zip(n_r, n_c)]
    fig_ev = go.Figure()
    fig_ev.add_bar(
        x=anos, y=n_r, name=INDICADORES[indicador],
        marker_color=[cor if a <= ano <= b else COR_FORA for ano in anos],
        hovertemplate="%{x}: %{y:,}<extra></extra>",
    )
    fig_ev.add_scatter(
        x=anos, y=part_ano, name="% da cidade", yaxis="y2", mode="lines+markers",
        line=dict(color=COR_MARINHO, width=2), marker=dict(size=5),
        hovertemplate="%{x}: %{y:.1f}% da cidade<extra></extra>",
    )
    fig_ev.add_vline(x=2024.5, line_dash="dot", line_color="#95a5a6")
    fig_ev.add_annotation(x=2024.5, y=0.98, yref="paper", text="programa ", showarrow=False,
                          xanchor="right", yanchor="top", font=dict(size=10, color=COR_SUAVE))
    fig_ev.update_layout(
        title=dict(text=f"Evolução anual na região · {INDICADORES[indicador].lower()}",
                   x=0, y=0.98, yref="container", yanchor="top"),
        margin=dict(l=0, r=0, t=52, b=0), plot_bgcolor="white", paper_bgcolor="white",
        legend=dict(orientation="h", y=1.01, x=0, xanchor="left", yanchor="bottom", font=dict(size=10)),
        xaxis=dict(dtick=1, tickfont=dict(size=10)),
        yaxis=dict(gridcolor="#edf1f5", tickfont=dict(size=10)),
        yaxis2=dict(overlaying="y", side="right", rangemode="tozero", showgrid=False,
                    ticksuffix="%", tickfont=dict(size=10)),
        separators=",.", bargap=0.25,
    )

    return (fmt(n_cidade), fmt(n_serc), fmt(n_cidade - n_serc),
            pct(n_serc / n_cidade) if n_cidade else "–", legenda, card, fig_at, fig_ev)


if __name__ == "__main__":
    app.run(debug=False, port=8050)
