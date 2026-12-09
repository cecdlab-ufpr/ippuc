"""Painel "Curitiba de Volta ao Centro" - Aba 1: estatística descritiva.

O QUE ESTE ARQUIVO FAZ
    Monta, com Streamlit, uma página de painel que compara o SERC (Setor Especial
    da Região Central) com o restante de Curitiba e com a cidade inteira, usando
    alvarás de construção, CVCOs (certificados de conclusão de obra), alvarás
    comerciais e lotes do SERC.

COMO RODAR
    pip install -r requirements.txt
    streamlit run app.py
    O navegador abre em http://localhost:8501.

DE ONDE VÊM OS DADOS
    Da pasta ./dados (arquivos .parquet), gerada pelo script preparar_dados.py a
    partir das bases originais do IPPUC. Este arquivo só lê os dados já agregados;
    ele não toca nas bases originais.

COMO O ARQUIVO ESTÁ ORGANIZADO (de cima para baixo)
    1. Configurações gerais: cores, ano do marco do programa, estilo visual (CSS).
    2. Ajuste automático da altura dos gráficos, para a aba caber em uma tela.
    3. Funções auxiliares: ler dados, formatar números, montar gráficos e títulos.
    4. Barra lateral com os filtros (período, funcionamento, tipo de negócio).
    5. Barra de título fixa no topo.
    6. Aplicação dos filtros às bases.
    7. Linha de cartões com os totais.
    8. Primeira linha de quadros: residencial x comercial, participação do SERC,
       distribuições.
    9. Segunda linha de quadros: atividades, crescimento por atividade, lotes.

Observação: o Streamlit roda este arquivo inteiro de cima para baixo toda vez que
alguém mexe em um filtro ou botão. Por isso o código é uma sequência direta de
passos, e não um programa com laço principal.
"""

# ---- Bibliotecas ----------------------------------------------------------------
# pathlib: monta caminhos de arquivos que funcionam em Windows, Linux e Mac.
# pandas: lê e manipula as tabelas de dados.
# plotly: desenha os gráficos interativos (express = atalhos; graph_objects = controle fino).
# streamlit: transforma este script em uma página web com filtros e botões.
from pathlib import Path

import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st

# ---- 1. Configurações gerais ---------------------------------------------------
# DADOS: pasta "dados" que fica ao lado deste arquivo, com os .parquet já agregados.
# ANO_MARCO: ano do marco do programa; aparece como linha pontilhada nos gráficos de série.
# CORES: cor fixa de cada recorte, para o SERC ser sempre azul e o restante sempre laranja.
# ORDEM_RECORTE: ordem em que os recortes aparecem nas legendas e tabelas.
# SERIES: cores usadas quando um gráfico tem várias linhas (ex.: participação do SERC).
DADOS = Path(__file__).resolve().parent / "dados"
ANO_MARCO = 2025  # LC 150/2025 e Decretos 418 a 422/2025
CORES = {"SERC": "#2a78d6", "Restante da cidade": "#eb6834"}
ORDEM_RECORTE = ["SERC", "Restante da cidade"]
SERIES = ["#2a78d6", "#eb6834", "#1baf7a", "#6250d6"]

# Configura a aba do navegador: título, página larga (usa a tela toda) e barra lateral aberta.
st.set_page_config(page_title="Curitiba de Volta ao Centro", layout="wide", initial_sidebar_state="expanded")

# Estilo visual (CSS). O Streamlit tem um visual padrão; este bloco ajusta tamanhos de fonte,
# espaçamentos, o visual dos cartões, o ícone ⓘ de ajuda, a barra de título e a barra lateral.
# Tudo aqui é só aparência: não altera nenhum número do painel.
st.markdown("""
<style>
  header[data-testid="stHeader"] {display: none;}
  .block-container {padding: calc(52px + 0.8rem) 1.5rem 0.2rem 1.5rem; max-width: 100%;}
  [data-testid="stVerticalBlock"] {gap: 0.45rem;}
  [data-testid="stHorizontalBlock"] {gap: 0.7rem;}
  /* Barra de título fixa no topo, no padrão das outras abas. */
  .topo {position: fixed; top: 0; left: 0; right: 0; height: 52px; z-index: 999990; background: #ffffff;
         border-bottom: 1px solid #e3e3e0; display: flex; align-items: center; justify-content: space-between;
         padding: 0 1.6rem;}
  .topo .marca {display: flex; align-items: baseline; gap: 0.75rem;}
  .topo .titulo {font-size: 1.2rem; font-weight: 700; color: #1f1f1d;}
  .topo .subtitulo {font-size: 0.85rem; color: #6b6a66;}
  .topo .ippuc {display: flex; align-items: center; gap: 0.4rem; font-size: 1rem; color: #3a3a38; font-weight: 500;}
  section[data-testid="stSidebar"] {top: 52px !important; height: calc(100vh - 52px) !important;}
  .painel {font-size: 0.92rem; font-weight: 600; margin: 0 0 0.1rem 0;}
  .nota {font-size: 0.72rem; color: #6b6a66; margin: 0;}
  .info {color: #2a78d6; cursor: help; font-weight: 400; position: relative; display: inline-block;}
  .info .dica {visibility: hidden; opacity: 0; transition: opacity 0.15s; position: absolute; z-index: 1000;
               top: 1.5rem; left: -0.6rem; width: 340px; padding: 0.75rem 0.9rem; border-radius: 10px;
               background: #ffffff; color: #2b2a28; border: 1px solid rgba(42,120,214,0.25);
               box-shadow: 0 8px 24px rgba(0,0,0,0.16); font-size: 0.78rem; font-weight: 400; line-height: 1.45;
               white-space: normal; text-align: left; cursor: default;}
  .info .dica.esq {left: auto; right: -0.6rem;}
  .info:hover .dica {visibility: visible; opacity: 1;}
  .info .dica b.t {display: block; font-size: 0.86rem; color: #2a78d6; margin-bottom: 0.3rem;}
  .info .dica .pp {display: block; margin: 0 0 0.4rem 0; font-size: 0.78rem;}
  .info .dica .pp:last-child {margin-bottom: 0;}
  .info .dica .obs {color: #6b6a66; font-size: 0.72rem;}
  /* Os seis quadros de cada linha ficam com a mesma altura. */
  [data-testid="stColumn"] > [data-testid="stVerticalBlock"] > [data-testid="stLayoutWrapper"]:only-child {flex: 1 1 auto; display: flex; flex-direction: column;}
  [data-testid="stColumn"] > [data-testid="stVerticalBlock"] > [data-testid="stLayoutWrapper"]:only-child > [data-testid="stVerticalBlock"] {flex: 1 1 auto;}
  [data-testid="stElementContainer"], [data-testid="stMarkdownContainer"], [data-testid="stMarkdown"] {overflow: visible !important;}
  .cartao {border: 1px solid rgba(128,128,128,0.25); border-radius: 8px; padding: 0.3rem 0.7rem; margin-bottom: 1rem;}
  .cartao .rot {font-size: 0.74rem; color: #6b6a66;}
  .cartao .val {font-size: 1.45rem; font-weight: 600; line-height: 1.15;}
  .cartao .pct {font-size: 0.74rem; color: #2a78d6; font-weight: 600;}
  .cartao .par {display: flex; gap: 0.8rem; align-items: baseline;}
  .cartao .par div {line-height: 1.1;}
  .cartao .num {font-size: 1.12rem; font-weight: 600;}
  .cartao .num.cwb {color: #52514e; font-weight: 500;}
  .cartao .sub {font-size: 0.66rem; color: #6b6a66; display: block;}
  .cartao .barra {height: 4px; background: rgba(128,128,128,0.2); border-radius: 2px; margin: 0.25rem 0 0.1rem 0;}
  .cartao .barra span {display: block; height: 4px; background: #2a78d6; border-radius: 2px;}
  div[data-testid="stPopover"] button {padding: 0.1rem 0.5rem; min-height: 0;}
  label[data-testid="stWidgetLabel"] p {font-size: 0.78rem;}
  /* Barra lateral no padrão das outras abas: fundo branco, rótulos pequenos, caixas de seleção verdes. */
  section[data-testid="stSidebar"] {width: 290px !important; min-width: 290px !important; border-right: 1px solid #e3e3e0;}
  [data-testid="stSidebarHeader"] {display: none;}
  [data-testid="stSidebarContent"] {padding: 0 !important;}
  [data-testid="stSidebarUserContent"] {padding: 1rem 1rem 1rem 1rem !important;}
  section[data-testid="stSidebar"] [data-testid="stVerticalBlock"][class*="st-emotion"]:has(> [data-testid="stElementContainer"] p.lat-secao) {padding: 0.6rem 0.75rem 0.8rem 0.75rem;}
  section[data-testid="stSidebar"] [data-testid="stVerticalBlock"] {gap: 0.5rem;}
  [data-testid="stButtonGroup"] button {padding-left: 0.6rem; padding-right: 0.6rem;}
  @media (max-width: 1700px) {[data-testid="stButtonGroup"] button {padding-left: 0.4rem; padding-right: 0.4rem;}
    [data-testid="stButtonGroup"] button p {font-size: 0.8rem;}}
  section[data-testid="stSidebar"] [data-testid="stHorizontalBlock"] {gap: 0.2rem 0.9rem; flex-wrap: wrap;}
  section[data-testid="stSidebar"] label[data-testid="stWidgetLabel"] p {font-size: 0.78rem; color: #4a4a47; font-weight: 500;}
  section[data-testid="stSidebar"] [data-testid="stCheckbox"] label p {font-size: 0.85rem !important; color: #2b2a28; white-space: nowrap;}
  section[data-testid="stSidebar"] p.lat-titulo {font-size: 1rem !important; font-weight: 700; margin: 0 0 0.2rem 0;}
  section[data-testid="stSidebar"] p.lat-secao {font-size: 0.85rem !important; font-weight: 600; color: #1a8a4f; margin: 0;}
  section[data-testid="stSidebar"] p.lat-grupo {font-size: 0.78rem !important; font-weight: 500; color: #4a4a47; margin: 0.5rem 0 0.35rem 0;}
  section[data-testid="stSidebar"] p.lat-nota {font-size: 0.72rem !important; color: #6b6a66; line-height: 1.35; margin: 0.2rem 0 0.5rem 0;}
</style>
""", unsafe_allow_html=True)

# A altura dos gráficos acompanha a janela, para a aba caber sem rolagem. Depois de desenhar,
# o navegador mede quanto sobra (ou falta) e devolve a altura ideal pela URL (?g=...).

# ---- 2. Altura automática dos gráficos ------------------------------------------
# A aba precisa caber inteira na tela, sem rolagem, em monitores de tamanhos diferentes.
# Este pequeno código em JavaScript roda no navegador depois que a página é desenhada:
#   - mede onde termina o último quadro;
#   - calcula quanto espaço sobrou (ou faltou) até o fim da janela;
#   - recarrega a página passando a altura ideal dos gráficos no endereço (?g=...).
# Ele tenta no máximo 3 vezes por abertura, para não ficar recarregando sem parar, e
# volta a ajustar quando a janela muda de tamanho.
st.html("""
<script>
(function () {
  let pendente = null;
  function ajustar(porResize) {
    if (porResize) sessionStorage.setItem('ajustes', '0');
    const tentativas = Number(sessionStorage.getItem('ajustes') || '0');
    const main = document.querySelector('[data-testid="stMain"]');
    const graf = document.querySelectorAll('.stPlotlyChart')[2];  // quadro de distribuições, que tem a altura padrão
    if (!main || !graf || tentativas >= 3) return;
    const atual = graf.offsetHeight;
    // Onde termina o conteúdo de fato (o fim do último quadro); a sobra ou falta é dividida entre as duas linhas.
    const fim = Math.max(...Array.from(main.querySelectorAll('[data-testid="stColumn"]'),
                                       e => e.getBoundingClientRect().bottom + window.scrollY));
    const ideal = Math.floor(atual + (window.innerHeight - fim - 16) / 2);
    const alvo = Math.max(130, Math.min(420, ideal));
    if (alvo < atual || alvo - atual > 6) {
      sessionStorage.setItem('ajustes', String(tentativas + 1));
      const url = new URL(window.location.href);
      url.searchParams.set('g', String(alvo));
      window.location.replace(url);
    }
  }
  window.addEventListener('resize', function () { clearTimeout(pendente); pendente = setTimeout(function () { ajustar(true); }, 600); });
  new MutationObserver(function () { clearTimeout(pendente); pendente = setTimeout(function () { ajustar(false); }, 1500); })
    .observe(document.body, {childList: true, subtree: true});
})();
</script>
""", unsafe_allow_javascript=True)

# Lê a altura sugerida pelo navegador (?g=...) e limita entre 130 e 420 pixels.
# Se não houver sugestão (primeira abertura) ou o valor for inválido, usa 250.
try:
    ALTURA = int(min(420, max(130, int(st.query_params.get("g", 250)))))
except ValueError:
    ALTURA = 250


# ---- 3. Funções auxiliares ------------------------------------------------------
# carregar(): lê os cinco arquivos .parquet e devolve um dicionário {nome: tabela}.
# O @st.cache_data guarda o resultado na memória: os arquivos são lidos uma vez só,
# e não a cada clique em um filtro, o que deixa o painel rápido.
@st.cache_data
def carregar():
    return {nome: pd.read_parquet(DADOS / f"{nome}.parquet") for nome in
            ["construcao", "comerciais_emissoes", "comerciais_fechamentos", "comerciais_situacao", "lotes"]}


# fmt(): escreve números no padrão brasileiro (ponto no milhar, vírgula no decimal).
# Ex.: fmt(12345.6, 1) -> "12.345,6". O truque com "X" troca os separadores sem conflito.
def fmt(valor, casas=0):
    return f"{valor:,.{casas}f}".replace(",", "X").replace(".", ",").replace("X", ".")


# pct(): porcentagem de "parte" em "todo"; devolve 0 quando o todo é zero (evita divisão por zero).
def pct(parte, todo):
    return 100 * parte / todo if todo else 0.0


# por_recorte(): monta uma tabela com uma coluna para o SERC, uma para o restante da cidade,
# uma para Curitiba (a soma das duas) e uma com a % do SERC no total de Curitiba.
# "extra" diz como agrupar as linhas (ex.: por ano, por atividade).
def por_recorte(df, valor, extra):
    """Soma `valor` por recorte e pelas colunas extras e acrescenta Curitiba e % SERC."""
    t = df.pivot_table(index=extra, columns="recorte", values=valor, aggfunc="sum", fill_value=0)
    t = t.reindex(columns=ORDEM_RECORTE, fill_value=0)
    t["Curitiba"] = t.sum(axis=1)
    t["% SERC"] = 100 * t["SERC"] / t["Curitiba"].where(t["Curitiba"] > 0)
    return t


# estilo(): aplica o mesmo acabamento a todos os gráficos (altura, margens, fonte, legenda
# na horizontal acima do gráfico, separadores brasileiros e tipo de dica ao passar o mouse).
def estilo(fig, legenda=True, hover="x unified"):
    fig.update_layout(height=ALTURA, margin=dict(l=4, r=8, t=24 if legenda else 6, b=4), hovermode=hover,
                      font_size=11, separators=",.", showlegend=legenda,
                      legend=dict(orientation="h", yanchor="bottom", y=1.0, x=0, title=None, font_size=10))
    fig.update_xaxes(title=None)
    fig.update_yaxes(title=None)
    return fig


# marcar_programa(): desenha a linha pontilhada cinza no ano do marco do programa (2025).
def marcar_programa(fig):
    fig.add_vline(x=ANO_MARCO, line_dash="dot", line_color="gray")
    return fig


# mostrar(): coloca o gráfico na página, sem a barra de ferramentas do Plotly.
def mostrar(fig, extra=0):
    """Desenha o gráfico. `extra` compensa quadros com menos botões, para os seis quadros terem a mesma altura."""
    if extra:
        fig.update_layout(height=ALTURA + extra)
    st.plotly_chart(fig, width="stretch", config={"displayModeBar": False})


# info(): cria o ícone ⓘ ao lado do título de cada quadro. Ao passar o mouse, abre um cartão
# com a explicação em linguagem simples do que o gráfico mostra e como ler.
def info(titulo, paragrafos, esquerda=False, obs=None):
    """Ícone ⓘ que, ao passar o mouse, abre um cartão explicando o que o quadro representa."""
    corpo = "".join(f'<span class="pp">{p}</span>' for p in paragrafos)
    if obs:
        corpo += f'<span class="pp obs">{obs}</span>'
    return (f' <span class="info">ⓘ<span class="dica{" esq" if esquerda else ""}">'
            f'<b class="t">{titulo}</b>{corpo}</span></span>')


# cabecalho(): título do quadro à esquerda e, à direita, o botão "Dados", que abre a tabela
# usada no gráfico e permite baixá-la em CSV (separador ";" e vírgula decimal, para o Excel).
def cabecalho(titulo, tabela_dados, nome, casas=1, nota=""):
    """Título do painel (com a explicação do ícone ⓘ) e um botão que abre a tabela e o download em CSV."""
    c1, c2 = st.columns([4, 1], vertical_alignment="center")
    c1.markdown(f'<p class="painel">{titulo}{nota}</p>', unsafe_allow_html=True)
    with c2.popover("Dados", width="stretch"):
        st.dataframe(tabela_dados.round(casas), width="stretch", height=300)
        st.download_button("Baixar CSV", tabela_dados.to_csv(sep=";", decimal=",").encode("utf-8-sig"),
                           file_name=f"{nome}.csv", mime="text/csv", key=f"dl_{nome}")


# alternar(): botões lado a lado para trocar a visão de um quadro (ex.: "Centro / Sem centro / Total").
# Se a pessoa desmarcar todos, volta para a primeira opção, para o quadro nunca ficar vazio.
def alternar(rotulo, opcoes, chave):
    escolha = st.segmented_control(rotulo, opcoes, default=opcoes[0], key=chave, label_visibility="collapsed")
    return escolha or opcoes[0]


# Lê todos os dados uma única vez (graças ao cache) e guarda em "d".
d = carregar()


# ANOS: anos disponíveis no seletor de período.
# TIPOS e NEGOCIOS: o texto que aparece na tela (à esquerda) e o valor gravado na base (à direita).
ANOS = list(range(2015, 2026))
TIPOS = {"local": "local", "apoio": "apoio", "remoto": "remoto"}  # rótulo -> valor na base
NEGOCIOS = {"Autonomo": "AUTONOMO", "Empresa": "EMPRESA", "Mei": "MEI"}


# marcados(): desenha um grupo de caixas de marcar lado a lado e devolve a lista do que
# está marcado, já com os valores como aparecem na base (ex.: "Mei" -> "MEI").
def marcados(opcoes, chave):
    """Caixas de seleção lado a lado, que quebram de linha quando não cabem (todas marcadas no início)."""
    escolhidos = []
    with st.container(horizontal=True, gap="small"):
        for rotulo, valor in opcoes.items():
            if st.checkbox(rotulo, value=True, key=f"{chave}_{rotulo}", width="content"):
                escolhidos.append(valor)
    return escolhidos


# ---- 4. Barra lateral (filtros) -------------------------------------------------
# De cima para baixo, no mesmo padrão das outras abas:
#   - Período: barra deslizante de duas bolinhas (ano inicial e ano final);
#   - quadro "Alvarás comerciais" com Funcionamento (local, apoio, remoto)
#     e Tipo de negócio (Autonomo, Empresa, Mei);
#   - legenda dos tipos de funcionamento e uma nota sobre o alcance dos filtros.
with st.sidebar:
    st.markdown('<p class="lat-titulo">Filtros</p>', unsafe_allow_html=True)
    ano_ini, ano_fim = st.slider("Período", ANOS[0], ANOS[-1], (2016, ANOS[-1]), key="periodo")
    with st.container(border=True):
        st.markdown('<p class="lat-secao">Alvarás comerciais</p>', unsafe_allow_html=True)
        st.markdown('<p class="lat-grupo">Funcionamento</p>', unsafe_allow_html=True)
        tipos = marcados(TIPOS, "tipo")
        st.markdown('<p class="lat-grupo">Tipo de negócio</p>', unsafe_allow_html=True)
        negocios = marcados(NEGOCIOS, "neg")
    # Se a pessoa desmarcar todas as caixas de um grupo, o painel avisa e usa todas as opções,
    # em vez de mostrar gráficos vazios.
    if not tipos or not negocios:
        st.warning("Marque ao menos uma opção em cada grupo. Sem nenhuma marcada, o painel considera todas.")
    tipos = tipos or list(TIPOS.values())
    negocios = negocios or list(NEGOCIOS.values())
    st.markdown('<p class="lat-nota"><b>local</b> = atividade exercida no endereço<br><b>apoio</b> = endereço de '
                'apoio à atividade<br><b>remoto</b> = endereço só de cadastro</p>', unsafe_allow_html=True)
    st.markdown('<p class="lat-nota">Funcionamento e tipo de negócio filtram só os alvarás comerciais. '
                'Alvarás de construção, CVCOs e lotes seguem apenas o período (essas bases começam em 2016).</p>',
                unsafe_allow_html=True)

# ---- 5. Barra de título ---------------------------------------------------------
# O desenho em SVG abaixo é o losango verde mostrado ao lado de "IPPUC".
LOSANGO = ('<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">'
           '<g fill="#1a8a4f"><path d="M11 1 L15 6 L11 11 L7 6 Z"/><path d="M21 11 L16 15 L11 11 L16 7 Z"/>'
           '<path d="M11 21 L7 16 L11 11 L15 16 Z" opacity="0.8"/><path d="M1 11 L6 7 L11 11 L6 15 Z" opacity="0.8"/></g></svg>')
# Barra branca fixa no topo da página, com o título, a descrição e a marca do IPPUC.
st.markdown('<div class="topo"><div class="marca"><span class="titulo">Curitiba de Volta ao Centro</span>'
            '<span class="subtitulo">Estatística descritiva</span></div>'
            f'<div class="ippuc">{LOSANGO}IPPUC</div></div>', unsafe_allow_html=True)

# ---- 6. Aplicação dos filtros ------------------------------------------------------
# periodo(): mantém só as linhas dentro dos anos escolhidos na barra lateral.
# filtro_com(): mantém só os alvarás comerciais com o funcionamento e o tipo de negócio marcados.
periodo = lambda df: df[df["ano"].between(ano_ini, ano_fim)]
filtro_com = lambda df: df[df["tipo"].isin(tipos) & df["tipo_negocio"].isin(negocios)]

# Bases já filtradas, usadas pelos quadros abaixo:
#   con   = alvarás de construção + CVCO no período;  alv = só alvarás;  cvco = só CVCOs.
#   emi   = alvarás comerciais emitidos (período + filtros comerciais).
#   fec   = alvarás comerciais encerrados (período + filtros comerciais).
#   sit   = situação atual dos comerciais (sem filtro de período, pois é uma foto de hoje).
#   lotes = lotes do SERC (não dependem de ano nem dos filtros comerciais).
con = periodo(d["construcao"])
alv = con[con["base"] == "Alvarás de construção"]
cvco = con[con["base"] == "CVCO"]
emi = filtro_com(periodo(d["comerciais_emissoes"]))
fec = filtro_com(periodo(d["comerciais_fechamentos"]))
sit = filtro_com(d["comerciais_situacao"])
lotes = d["lotes"]

# ---- 7. Cartões com os totais ------------------------------------------------------
# Cada cartão mostra o valor no SERC, o valor em Curitiba e quanto o SERC representa da cidade.
# Cada item da lista é: (título do cartão, tabela de origem, coluna a ser somada).
cartoes = [
    ("Alvarás de construção", alv, "documentos"),
    ("Área liberada (m²)", alv, "area_m2"),
    ("Unidades residenciais licenciadas", alv, "unidades_residenciais"),
    ("CVCOs (sem regularizações)", cvco, "documentos"),
    ("Unidades residenciais com CVCO", cvco, "unidades_residenciais"),
    ("Alvarás comerciais emitidos", emi, "alvaras"),
]
# Uma coluna por cartão, mais uma para o cartão de lotes (que tem outra lógica).
# A barrinha azul de cada cartão tem o comprimento da % do SERC em Curitiba.
colunas = st.columns(len(cartoes) + 1)
for col, (rotulo, df, valor) in zip(colunas, cartoes):
    serc, total = df.loc[df["recorte"] == "SERC", valor].sum(), df[valor].sum()
    parte = pct(serc, total)
    col.markdown(f'<div class="cartao"><div class="rot">{rotulo}</div>'
                 f'<div class="par"><div><span class="sub">SERC</span><span class="num">{fmt(serc)}</span></div>'
                 f'<div><span class="sub">Curitiba</span><span class="num cwb">{fmt(total)}</span></div></div>'
                 f'<div class="barra"><span style="width: {max(parte, 1):.1f}%"></span></div>'
                 f'<div class="pct">SERC = {fmt(parte, 1)}% de Curitiba</div></div>',
                 unsafe_allow_html=True)
# Cartão de lotes: total de lotes do SERC e quantos têm UIP (Unidade de Interesse de Preservação).
n_lotes, n_uip = lotes["lotes"].sum(), lotes.loc[lotes["uip"], "lotes"].sum()
colunas[-1].markdown(f'<div class="cartao"><div class="rot">Lotes no SERC</div>'
                     f'<div class="par"><div><span class="sub">Lotes</span><span class="num">{fmt(n_lotes)}</span></div>'
                     f'<div><span class="sub">Com UIP</span><span class="num cwb">{fmt(n_uip)}</span></div></div>'
                     f'<div class="barra"><span style="width: {pct(n_uip, n_lotes):.1f}%"></span></div>'
                     f'<div class="pct">{fmt(pct(n_uip, n_lotes), 1)}% dos lotes têm UIP</div></div>', unsafe_allow_html=True)

# Dicionário com todas as medidas do painel: nome -> (tabela, coluna a somar).
# Serve para reaproveitar as mesmas contas em mais de um quadro.
MEDIDAS = {
    "Alvarás de construção": (alv, "documentos"),
    "Área liberada (m²)": (alv, "area_m2"),
    "Unidades residenciais licenciadas": (alv, "unidades_residenciais"),
    "CVCOs": (cvco, "documentos"),
    "Unidades residenciais com CVCO": (cvco, "unidades_residenciais"),
    "Alvarás comerciais emitidos": (emi, "alvaras"),
    "Alvarás comerciais encerrados": (fec, "alvaras"),
}

# ---- 8. Primeira linha de quadros: evolução, participação, distribuições -----------
# Três colunas lado a lado; cada uma recebe um quadro com borda.
p1, p2, p3 = st.columns(3)

with p1.container(border=True):  # 2. Evolução anual: residencial x comercial
    # Quadro 2: quantas construções foram aprovadas por ano, separando uso residencial e comercial.
    # RESIDENCIAL lista os usos considerados moradia; "Comércio e serviço" é o comercial.
    RESIDENCIAL = ["Habitação unifamiliar", "Habitação em série", "Habitação coletiva", "Habitação transitória",
                   "Habitação institucional", "Residencial institucional"]
    USOS = {"Residencial": "#2a78d6", "Comercial": "#1baf7a"}
    RECORTES = {"Centro": ["SERC"], "Sem centro": ["Restante da cidade"], "Total": ORDEM_RECORTE}
    anos = (max(ano_ini, min(2016, ano_fim)), ano_fim)  # mesmo período da barra lateral; a base de construção começa em 2016
    st.markdown('<p class="painel">Residencial x comercial' + info(
        "Quanto se constrói para morar e para trabalhar",
        ["Número de construções aprovadas a cada ano, separadas pelo uso: <b>residencial</b> (habitação unifamiliar, "
         "em série, coletiva, transitória e institucional) em azul e <b>comercial</b> (comércio e serviço) em verde.",
         "Use os botões de baixo para escolher a área (<b>Centro</b> = SERC, <b>Sem centro</b> = restante "
         "da cidade, <b>Total</b> = a cidade inteira) e a base: <b>Alvarás</b> são as licenças para construir; "
         "<b>CVCOs</b> são as obras concluídas.",
         "Ajuda a ver se o centro está atraindo mais moradia ou mais comércio ao longo do tempo."],
        obs="Uso misto e outros usos ficam de fora. Os anos seguem o período escolhido na barra lateral.") + '</p>',
        unsafe_allow_html=True)
    # Reserva o espaço do gráfico agora, para ele ficar entre o título e os botões de baixo.
    area_grafico = st.container()  # o gráfico fica entre o título (em cima) e os recortes (embaixo)
    b1, b2, b3 = st.columns([2.4, 1.7, 0.9], vertical_alignment="center")
    with b1:
        recorte = alternar("Recorte", list(RECORTES), "recorte_barras")
    with b2:
        base = alternar("Base", ["Alvarás", "CVCOs"], "base_barras")
    base_nome = "Alvarás de construção" if base == "Alvarás" else "CVCO"
    # Filtra a base pela escolha dos botões (Alvarás ou CVCOs; Centro, Sem centro ou Total),
    # classifica cada uso como Residencial ou Comercial e conta os documentos por ano.
    dados_uso = d["construcao"]
    dados_uso = dados_uso[(dados_uso["base"] == base_nome) & dados_uso["ano"].between(*anos)
                          & dados_uso["recorte"].isin(RECORTES[recorte])]
    dados_uso = dados_uso.assign(grupo=dados_uso["uso"].map(
        lambda u: "Residencial" if u in RESIDENCIAL else ("Comercial" if u == "Comércio e serviço" else None)))
    barras = (dados_uso.dropna(subset=["grupo"]).groupby(["ano", "grupo"])["documentos"].sum()
              .unstack("grupo").reindex(index=range(anos[0], anos[1] + 1), columns=list(USOS)).fillna(0))
    with b3.popover("Dados", width="stretch"):
        st.dataframe(barras.astype(int), width="stretch", height=300)
        st.download_button("Baixar CSV", barras.to_csv(sep=";").encode("utf-8-sig"),
                           file_name=f"residencial_comercial_{recorte}.csv", mime="text/csv", key="dl_barras")
    plot = barras.reset_index().melt("ano", var_name="uso", value_name=base)
    fig = px.bar(plot, x="ano", y=base, color="uso", barmode="group", color_discrete_map=USOS,
                 category_orders={"uso": list(USOS)}, hover_data={base: ":,.0f", "ano": False})
    fig.update_traces(marker_line_width=0, marker_cornerradius=4)
    fig.update_xaxes(dtick=1, tickformat="d")
    fig = estilo(fig)
    fig.update_layout(bargap=0.25, bargroupgap=0.06)
    with area_grafico:
        mostrar(fig, extra=16)

with p2.container(border=True):  # 3. Participação do SERC
    # Quadro 3: para cada ano, que % do total de Curitiba aconteceu no SERC, em quatro medidas.
    escolhidas = ["Unidades residenciais licenciadas", "Área liberada (m²)",
                  "Unidades residenciais com CVCO", "Alvarás comerciais emitidos"]
    curtos = ["Unid. licenciadas", "Área liberada", "Unid. com CVCO", "Comerciais"]
    part = pd.concat([por_recorte(MEDIDAS[m][0], MEDIDAS[m][1], ["ano"])["% SERC"].rename(c) for m, c in zip(escolhidas, curtos)], axis=1)
    part = part.sort_index()  # as medidas começam em anos diferentes; sem ordenar, 2015 iria para o fim e a linha voltaria
    cabecalho("Participação do SERC em Curitiba (%)", part, "participacao_serc",
              nota=info("Que fatia de Curitiba está no centro", [
                  "Para cada ano, a porcentagem do total da cidade que aconteceu dentro do SERC, em quatro medidas: "
                  "<b>unidades residenciais licenciadas</b>, <b>área liberada</b> em alvarás de construção, "
                  "<b>unidades com CVCO</b> (obras concluídas) e <b>alvarás comerciais</b> emitidos.",
                  "Linha subindo quer dizer que o centro está ganhando peso na cidade. A linha pontilhada marca "
                  "2025, ano da LC 150/2025, marco do programa."],
                  obs="No SERC há poucos casos por ano, então a porcentagem pode oscilar bastante de um ano para outro."))
    plot = part.reset_index().melt("ano", var_name="medida", value_name="% SERC")
    fig = px.line(plot, x="ano", y="% SERC", color="medida", markers=True, color_discrete_sequence=SERIES,
                  hover_data={"% SERC": ":.1f", "ano": False})
    fig.update_traces(line_width=2, marker_size=6)
    fig.update_yaxes(ticksuffix="%", rangemode="tozero")
    fig.update_xaxes(dtick=1, tickformat="d")
    fig = estilo(fig)
    mostrar(marcar_programa(fig), extra=39)

with p3.container(border=True):  # 4. Distribuições
    # Quadro 4: como cada área se divide por categoria (uso do imóvel, tipo de negócio ou situação).
    # Cada área soma 100%, para comparar o perfil do SERC com o do restante mesmo com tamanhos diferentes.
    vista = alternar("Distribuição", ["Uso: alvarás", "Uso: CVCO", "Negócio", "Situação"], "dist")
    if vista.startswith("Uso"):
        base = con[con["base"] == ("CVCO" if "CVCO" in vista else "Alvarás de construção")]
        dim, valor, titulo = "uso", "documentos", f"{'CVCOs' if 'CVCO' in vista else 'Alvarás de construção'} por uso (%)"
    elif vista == "Negócio":
        base, dim, valor, titulo = emi, "tipo_negocio", "alvaras", "Comerciais emitidos por tipo de negócio (%)"
    else:
        base, dim, valor, titulo = sit, "situacao", "alvaras", "Situação atual dos comerciais (%)"
    # t = contagem por categoria e recorte; share = a mesma tabela em % de cada recorte.
    t = base.groupby([dim, "recorte"])[valor].sum().unstack("recorte").reindex(columns=ORDEM_RECORTE).fillna(0)
    share = (100 * t / t.sum()).sort_values("SERC")
    share = share[(share > 0.5).any(axis=1)]  # categorias residuais ficam só na tabela
    comparar = "Cada área soma 100%, então dá para comparar o perfil do SERC com o do restante da cidade mesmo com tamanhos diferentes."
    if vista.startswith("Uso"):
        doc = ("CVCOs (obras concluídas, sem regularizações)" if "CVCO" in vista
               else "alvarás de construção (licenças para construir)")
        nota = info("Para que se constrói em cada área", [
            f"Como os {doc} do período se dividem pelo uso do imóvel: habitação, comércio e serviço, uso misto e outros.",
            comparar], esquerda=True, obs="Usos com menos de 0,5% aparecem só na tabela (botão Dados).")
    elif vista == "Negócio":
        nota = info("Quem abre negócio em cada área", [
            "Os alvarás comerciais emitidos no período, separados por quem abriu o negócio: <b>empresa</b>, "
            "<b>MEI</b> (microempreendedor individual) ou <b>autônomo</b>.", comparar,
            "Mostra se o centro atrai mais empresas ou mais pequenos negócios."], esquerda=True)
    else:
        nota = info("Quantos negócios continuam abertos", [
            "A situação atual dos alvarás comerciais: <b>ATIVO+</b> reúne os ativos, os em regularização e os "
            "pendentes de renovação; <b>NÃO ATIVO</b> são os demais.", comparar,
            "Uma fatia ativa maior indica negócios que se mantêm abertos."], esquerda=True,
            obs="Este gráfico considera todos os alvarás da base, sem o filtro de período.")
    cabecalho(titulo, pd.concat([t, (100 * t / t.sum()).add_suffix(" (%)")], axis=1), f"dist_{dim}", nota=nota)
    plot = share.reset_index().melt(dim, var_name="recorte", value_name="%")
    teto = plot["%"].max() * 1.18
    if vista.startswith("Uso"):  # barras verticais, da categoria com maior % no SERC para a menor
        plot[dim] = plot[dim].str.replace(r"^(\S+) (.+)$", r"\1<br>\2", regex=True)
        ordem = plot[plot["recorte"] == "SERC"].sort_values("%", ascending=False)[dim].tolist()
        fig = px.bar(plot, x=dim, y="%", color="recorte", barmode="group", color_discrete_map=CORES,
                     category_orders={"recorte": ORDEM_RECORTE, dim: ordem}, hover_data={"%": ":.1f"})
        fig.update_traces(texttemplate="%{y:.1f}%", textposition="outside", cliponaxis=False, textfont_size=9,
                          textangle=0)
        fig.update_yaxes(visible=False, range=[0, teto])
        fig.update_xaxes(tickfont_size=9, tickangle=0)
        fig = estilo(fig, hover="x unified")
    else:
        fig = px.bar(plot, y=dim, x="%", color="recorte", barmode="group", orientation="h",
                     color_discrete_map=CORES, category_orders={"recorte": ORDEM_RECORTE}, hover_data={"%": ":.1f"})
        # Percentual logo depois de cada barra; o eixo X fica oculto porque os rótulos o substituem.
        fig.update_traces(texttemplate="%{x:.1f}%", textposition="outside", cliponaxis=False, textfont_size=10)
        fig.update_xaxes(visible=False, range=[0, teto])
        fig = estilo(fig, hover="y unified")
    fig.update_layout(bargap=0.2, bargroupgap=0.05)
    mostrar(fig)

# ---- 9. Segunda linha de quadros: atividades, crescimento, território --------------
# Mais três colunas lado a lado, para a segunda linha de quadros.
p4, p5, p6 = st.columns(3)

with p4.container(border=True):  # 5a. Atividades no SERC
    # Quadro 5a: ou as 8 atividades com mais alvarás comerciais no SERC, ou a % do SERC
    # em cada grupo de atividades estratégicas do Decreto 420/2025.
    vista = alternar("Atividades", ["Mais alvarás no SERC", "Estratégicas (Decreto 420)"], "ativ")
    if vista.startswith("Mais"):
        com_cnae = emi[(emi["atividade"] != "Sem CNAE (autônomo)") & (emi["recorte"] == "SERC")]
        top = com_cnae.groupby("atividade")["alvaras"].sum().nlargest(8).sort_values()
        cabecalho(f"Mais alvarás emitidos no SERC, {ano_ini}–{ano_fim}",
                  top.sort_values(ascending=False).to_frame("alvarás"), "top_atividades", 0,
                  nota=info("O que mais se abre no centro", [
                      "As 8 atividades econômicas (pelo CNAE principal) com mais alvarás comerciais emitidos no "
                      "SERC no período escolhido.",
                      "É o retrato do tipo de negócio que mais procura o centro. Os números exatos estão no botão Dados."],
                      obs="Autônomos não têm CNAE e ficam de fora deste ranking."))
        top.index = [a if len(a) <= 42 else a[:40] + "…" for a in top.index]
        fig = px.bar(top, orientation="h", color_discrete_sequence=[CORES["SERC"]], text_auto=",.0f")
        fig.update_traces(textposition="outside", cliponaxis=False, hovertemplate="%{y}: %{x:,.0f}<extra></extra>")
        fig = estilo(fig, legenda=False, hover="closest")
        fig.update_layout(margin=dict(r=40))
        mostrar(fig)
    else:
        d420 = por_recorte(emi[emi["decreto_420"] != "Não estratégica"], "alvaras", ["decreto_420"]).sort_values("% SERC")
        cabecalho("Estratégicas: % da cidade no SERC", d420, "decreto_420",
                  nota=info("As atividades estratégicas estão vindo para o centro?", [
                      "Para cada grupo de atividades que o Decreto 420/2025 considera estratégico, a porcentagem dos "
                      "alvarás comerciais da cidade que foi emitida no SERC.",
                      "A linha pontilhada é a média de todos os alvarás. Barras que passam dela mostram atividades "
                      "que se concentram mais no centro do que o comércio em geral."]))
        d420.index = [i.replace("Atividades de ", "").replace("Atividades relativas a ", "").replace("Atividades ", "") for i in d420.index]
        fig = px.bar(d420.reset_index(), y="index", x="% SERC", orientation="h", color_discrete_sequence=[CORES["SERC"]],
                     text_auto=".1f", hover_data={"SERC": ":,.0f", "Curitiba": ":,.0f", "index": False})
        total_serc = pct(emi.loc[emi["recorte"] == "SERC", "alvaras"].sum(), emi["alvaras"].sum())
        fig.add_vline(x=total_serc, line_dash="dot", line_color="gray",
                      annotation_text=f"média: {fmt(total_serc, 1)}%", annotation_font_size=10)
        fig.update_traces(textposition="outside", cliponaxis=False)
        fig.update_xaxes(ticksuffix="%")
        mostrar(estilo(fig, legenda=False, hover="closest"))

with p5.container(border=True):  # 5b. Crescimento por atividade
    # Quadro 5b: compara o crescimento dos alvarás por atividade entre 2015–2019 e 2021–2025,
    # no SERC e no restante da cidade. Os dois períodos são fixos (não seguem o filtro de anos).
    todos = filtro_com(d["comerciais_emissoes"])
    todos = todos[todos["atividade"] != "Sem CNAE (autônomo)"]
    soma = lambda a, b: (todos[todos["ano"].between(a, b)].groupby(["atividade", "recorte"])["alvaras"].sum()
                         .unstack().reindex(columns=ORDEM_RECORTE).fillna(0))
    ini, fim = soma(2015, 2019), soma(2021, 2025)
    cres = pd.DataFrame({
        "SERC 2015–19": ini["SERC"], "SERC 2021–25": fim["SERC"],
        "Crescimento SERC (%)": 100 * (fim["SERC"] / ini["SERC"] - 1),
        "Crescimento restante (%)": 100 * (fim["Restante da cidade"] / ini["Restante da cidade"] - 1),
    }).dropna()
    cres = cres[cres["SERC 2015–19"] >= 30]  # evita crescimentos sobre bases muito pequenas
    cres["Diferença (p.p.)"] = cres["Crescimento SERC (%)"] - cres["Crescimento restante (%)"]
    cres = cres.sort_values("Diferença (p.p.)", ascending=False)
    cabecalho("Crescimento: SERC frente à cidade", cres, "crescimento_atividades",
              nota=info("Quais atividades crescem mais no centro", [
                  "Compara os alvarás comerciais emitidos em <b>2015–2019</b> com os de <b>2021–2025</b>, por atividade. "
                  "O ponto azul é o crescimento no SERC, o laranja é o crescimento no restante da cidade, e a linha "
                  "cinza mostra a distância entre os dois.",
                  "No alto ficam as 5 atividades que mais cresceram no SERC em comparação com a cidade; embaixo, as 5 "
                  "que menos cresceram."],
                  obs="Só entram atividades com 30 ou mais alvarás no SERC em 2015–2019. Os períodos são fixos e não "
                      "seguem o período da barra lateral. A base comercial da cidade quase dobra de 2020 para 2021, "
                      "possivelmente por mudança de cadastro."))
    # Mostra as 5 atividades que mais cresceram no SERC em relação à cidade e as 5 que menos cresceram.
    # Cada atividade vira uma linha cinza ligando o ponto do SERC (azul) ao do restante (laranja).
    destaque = pd.concat([cres.head(5), cres.tail(5)])
    rotulos = [a if len(a) <= 34 else a[:32] + "…" for a in destaque.index]
    fig = go.Figure()
    for y, (_, linha) in zip(rotulos, destaque.iterrows()):
        fig.add_shape(type="line", x0=linha["Crescimento SERC (%)"], x1=linha["Crescimento restante (%)"],
                      y0=y, y1=y, line=dict(color="lightgray", width=2), layer="below")
    for r, coluna in [("SERC", "Crescimento SERC (%)"), ("Restante da cidade", "Crescimento restante (%)")]:
        fig.add_scatter(x=destaque[coluna], y=rotulos, mode="markers", name=r, marker=dict(color=CORES[r], size=9),
                        customdata=destaque.index, hovertemplate="%{customdata}<br>%{x:.0f}%<extra>" + r + "</extra>")
    fig.update_yaxes(categoryorder="array", categoryarray=rotulos[::-1])
    fig.update_xaxes(ticksuffix="%")
    mostrar(estilo(fig, hover="closest"), extra=39)

with p6.container(border=True):  # 6. Perfil territorial
    # Quadro 6: quantos lotes o SERC tem por subsetor, bairro ou zoneamento, e quantos têm UIP.
    # A barra clara é o total de lotes; a verde, os lotes com UIP, desenhada por cima.
    nomes = {"Subsetor": "subsetor", "Bairro": "bairro", "Zoneamento": "zoneamento"}
    dim = nomes[alternar("Território", list(nomes), "terr")]
    marcar = lambda col: lotes["lotes"].where(lotes[col], 0)
    resumo = (lotes.assign(UIPs=marcar("uip"), com_alvara=marcar("com_alvara"), com_CVCO=marcar("com_cvco"))
              .groupby(dim)[["lotes", "UIPs", "com_alvara", "com_CVCO"]].sum().sort_values("lotes"))
    resumo = resumo[resumo["lotes"] >= 10] if dim != "subsetor" else resumo  # bairros e zonas com poucos lotes vão para a tabela
    nome_dim = "zona" if dim == "zoneamento" else dim
    cabecalho(f"Lotes do SERC por {dim}", resumo.sort_values("lotes", ascending=False), f"lotes_{dim}", 0,
              nota=info("Onde estão os lotes do centro", [
                  f"Quantos lotes existem no SERC em cada {nome_dim}, e quantos deles têm <b>UIP</b> (Unidade de Interesse "
                  "de Preservação). A barra clara é o total de lotes; a verde, os lotes com UIP.",
                  "Ajuda a ver onde há mais espaço para novos projetos e onde a preservação pesa mais."],
                  esquerda=True,
                  obs="Bairros e zonas contam só a parte dentro do SERC; os com menos de 10 lotes aparecem só na "
                      "tabela, que também traz os lotes com alvará e com CVCO."))
    plot = resumo[["lotes", "UIPs"]].rename(columns={"lotes": "Lotes", "UIPs": "Lotes com UIP"})
    plot = plot.reset_index().melt(dim, var_name="medida", value_name="n")
    fig = px.bar(plot, y=dim, x="n", color="medida", orientation="h", barmode="overlay",
                 color_discrete_sequence=[CORES["SERC"], "#1baf7a"], hover_data={"n": ":,.0f", dim: False})
    fig.update_traces(selector=dict(name="Lotes"), opacity=0.45)
    mostrar(estilo(fig, hover="y unified"))
