"""
tratar_bases.py: transforma as bases originais nas bases tratadas.

Aplica o que diz 2_Metadados/2_1_configuracoes/tratamento_das_bases.yaml. Para cada base:
  1. lê o arquivo original: o único .csv ou .xlsx da pasta da base, 1_Dados/1_1_bases_originais/<Base>
     (a pasta é criada, se falta);
  2. confere os nomes das colunas e troca pelos nomes novos;
  3. tira os espaços das pontas dos textos, faz as mudanças nos valores e converte os dtypes;
  4. confere cada variável com o que o .yaml espera (vazio permitido, valores, formato...);
  5. grava a base tratada e a tabela de problemas em 1_Dados/1_2_bases_tratadas.
No fim, grava o resumo da execução (resumo_do_tratamento.json).

Nenhuma base, coluna ou valor está escrito aqui: tudo vem do .yaml. Nada para a execução: uma
base que não pode ser tratada fica de fora, e o que deu errado aparece no fim do relatório e no
resumo. A única exceção é o próprio .yaml não poder ser lido.

Para acrescentar um tipo novo de leitura, de mudança, de dtype ou de conferência: escreva a
função e ponha uma linha no dicionário da sua parte (LEITORES, MUDANCAS, CONVERSOES, CONFERENCIAS).

Como rodar, da pasta do projeto:
    py -B 3_Scripts/3_1_tratamento_dos_dados/tratar_bases.py
"""

import datetime as dt
import difflib
import json
import sys
from importlib import metadata
from pathlib import Path

import numpy as np
import pandas as pd
import yaml

PASTA_PROJETO = Path(__file__).resolve().parents[2]
ARQUIVO_CONFIGURACAO = PASTA_PROJETO / "2_Metadados" / "2_1_configuracoes" / "tratamento_das_bases.yaml"
TEXTO = pd.StringDtype("pyarrow")   # o dtype "string" das bases tratadas
MAX_EXEMPLOS = 10                    # exemplos impressos para cada coluna e motivo
PRIMEIRA_LINHA_DE_DADOS = 2          # a linha 1 do arquivo original é o cabeçalho


def mostrar(caminho):
    """O caminho a partir da pasta do projeto, com "/" em qualquer sistema, para imprimir e gravar
    no resumo (um caminho de fora dela fica inteiro)."""
    return (caminho.relative_to(PASTA_PROJETO) if caminho.is_relative_to(PASTA_PROJETO) else caminho).as_posix()


# =============================================================================
# 1. LEITURA: um leitor por tipo de arquivo (pela extensão).
#    Um leitor de banco de dados, no futuro, seria mais uma função aqui.
# =============================================================================
def ler_csv(caminho, config):
    """Lê um .csv com todas as colunas como texto; só um campo vazio vira vazio."""
    return pd.read_csv(caminho, sep=config.get("separador", ","), dtype=str,
                       keep_default_na=False, na_values=[""], encoding="utf-8")


def ler_excel(caminho, config):
    """Lê um .xlsx: a aba 'planilha', se o .yaml a dá; senão, a única aba do arquivo. O pandas dá
    os tipos (número, data, texto)."""
    with pd.ExcelFile(caminho) as arquivo:
        abas = arquivo.sheet_names
        if "planilha" not in config and len(abas) > 1:
            raise ValueError(f"o arquivo tem {len(abas)} abas ({', '.join(abas)}): ponha a certa em"
                             f" 'planilha', na seção da base")
        return arquivo.parse(config.get("planilha", abas[0]))


LEITORES = {".csv": ler_csv, ".xlsx": ler_excel}


def achar_arquivo(pasta):
    """O arquivo da base: o único da sua pasta que um leitor lê. Cria a pasta, se ela não existe
    (depois de um clone do repositório, ela não existe). Devolve (caminho, None) ou (None, motivo).
    Os arquivos temporários que o Excel cria ao abrir uma planilha (~$...) não contam."""
    pasta.mkdir(parents=True, exist_ok=True)
    arquivos = sorted(a for a in pasta.iterdir() if a.is_file() and a.suffix.lower() in LEITORES
                      and not a.name.startswith(("~$", ".")))
    if not arquivos:
        return None, f"a pasta {mostrar(pasta)} não tem nenhum arquivo {' ou '.join(LEITORES)}: ponha nela o arquivo da base"
    if len(arquivos) > 1:
        return None, (f"há {len(arquivos)} arquivos na pasta {mostrar(pasta)}"
                      f" ({', '.join(a.name for a in arquivos)}): deixe só o da base")
    return arquivos[0], None


# =============================================================================
# 2. MUDANÇAS NOS VALORES (feitas no texto, antes do dtype).
#    Cada função muda df[nome] e devolve as linhas em que não deu certo (ou None).
# =============================================================================
def completar_zeros(df, nome, n):
    """Zeros à esquerda até n dígitos: com 8, "1234567" vira "01234567"."""
    df[nome] = df[nome].str.zfill(int(n))


def completar_zeros_conforme(df, nome, p):
    """Zeros à esquerda até o tamanho que p["tamanhos"] dá ao valor da coluna p["coluna"]."""
    tamanho = df[p["coluna"]].map(p["tamanhos"])
    for n in set(p["tamanhos"].values()):
        linhas = (tamanho == n) & df[nome].notna()
        df.loc[linhas, nome] = df.loc[linhas, nome].str.zfill(n)


def remover_texto(df, nome, texto):
    """Apaga um texto de todo valor: com "-", "ST-01" vira "ST01"."""
    df[nome] = df[nome].str.replace(texto, "", regex=False)


def separar_tipo_logradouro(df, nome, p):
    """
    "RUA XV DE NOVEMBRO" vira tipo "RUA" (na coluna p["coluna_nova"]) + nome "XV DE NOVEMBRO".
    Os tipos mais longos são tentados primeiro. Uma rua sem tipo conhecido fica inteira.
    """
    completo = df[nome]
    tipo = pd.Series(pd.NA, index=df.index, dtype=TEXTO)
    resto = completo.copy()
    for t in sorted(p["tipos"], key=len, reverse=True):
        comeca = completo.str.startswith(t + " ").fillna(False).astype(bool) & tipo.isna()
        tipo.loc[comeca] = t
        resto.loc[comeca] = completo[comeca].str.slice(len(t) + 1)
    df[nome] = resto
    df[p["coluna_nova"]] = tipo
    return completo.notna() & tipo.isna()


MUDANCAS = {
    "completar_zeros": completar_zeros,
    "completar_zeros_conforme": completar_zeros_conforme,
    "remover_texto": remover_texto,
    "separar_tipo_logradouro": separar_tipo_logradouro,
}


# =============================================================================
# 3. CONVERSÃO PARA O DTYPE.
#    Cada função devolve (coluna convertida, linhas que não converteram).
#    Um valor que não converte fica vazio, e o valor de antes vai para os problemas.
# =============================================================================
def para_texto(serie, var=None):
    """Qualquer coluna vira texto. Um número inteiro perde o ".0": 415233.0 vira "415233"."""
    falhou = pd.Series(False, index=serie.index)
    if pd.api.types.is_float_dtype(serie):
        falhou = serie.notna() & (serie != np.floor(serie))     # 12.5 não é um código
        serie = serie.where(~falhou).astype("Int64")             # Int64 tira o ".0" e aceita vazio
    elif serie.dtype == object:                                  # coluna mista do Excel
        serie = serie.map(lambda v: str(int(v)) if isinstance(v, float) and v.is_integer() else v)
    return serie.astype(TEXTO), falhou


def para_categoria(serie, var):
    """Texto com poucos valores que se repetem. Feita a partir do dtype "str", para a base
    relida do .parquet ficar igual à gravada."""
    texto, falhou = para_texto(serie)
    return texto.astype("str").astype("category"), falhou


def para_inteiro(serie, var):
    """Número inteiro que aceita vazio (Int64). Texto que não é número inteiro não converte."""
    numero = pd.to_numeric(serie, errors="coerce")
    falhou = serie.notna() & (numero.isna() | (numero != np.floor(numero)))
    return numero.where(~falhou).astype("Int64"), falhou


def para_decimal(serie, var):
    """Número com casas decimais (float64)."""
    numero = pd.to_numeric(serie, errors="coerce").astype("float64")
    return numero, serie.notna() & numero.isna()


def para_booleano(serie, var):
    """True/False pelos textos de 'verdadeiro' e 'falso'; com vazio_e_falso, vazio vira False."""
    if pd.api.types.is_bool_dtype(serie):
        return serie.astype("boolean"), pd.Series(False, index=serie.index)
    verdadeiro = serie.isin(var.get("verdadeiro", []))
    falso = serie.isin(var.get("falso", []))
    if var.get("vazio_e_falso"):
        falso = falso | serie.isna()
    resultado = pd.Series(pd.NA, index=serie.index, dtype="boolean")
    resultado.loc[verdadeiro] = True
    resultado.loc[falso] = False
    return resultado, serie.notna() & ~verdadeiro & ~falso


def para_data(serie, var):
    """
    As datas reais do Excel ficam como estão. Cada texto é lido com o primeiro formato de
    'formatos_de_data' que servir. O formato nunca é adivinhado: adivinhar pode trocar dia e mês.
    """
    if pd.api.types.is_datetime64_any_dtype(serie):
        return serie.astype("datetime64[us]"), pd.Series(False, index=serie.index)
    resultado = pd.Series(pd.NaT, index=serie.index, dtype="datetime64[us]")
    e_data = pd.Series(False, index=serie.index)
    if serie.dtype == object:
        e_data = serie.map(lambda v: isinstance(v, dt.datetime)).astype(bool)
        resultado.loc[e_data] = pd.to_datetime(serie[e_data]).astype("datetime64[us]")
    falta = serie.notna() & ~e_data
    for formato in var.get("formatos_de_data", []):
        lido = pd.to_datetime(serie[falta].astype(str), format=formato, errors="coerce")
        lidas = lido.index[lido.notna()]
        resultado.loc[lidas] = lido[lidas].astype("datetime64[us]")
        falta.loc[lidas] = False
    return resultado, falta


CONVERSOES = {
    "string": para_texto,
    "category": para_categoria,
    "Int64": para_inteiro,
    "float64": para_decimal,
    "boolean": para_booleano,
    "datetime64[us]": para_data,
}


# =============================================================================
# 4. CONFERÊNCIAS (o "esperado" de cada variável). Nunca mudam um valor.
#    Cada função devolve as linhas fora do esperado; só as preenchidas contam.
#    df é a base inteira, para as conferências que olham outra coluna.
# =============================================================================
def limite(valor, serie):
    """Um valor do .yaml: "hoje" e "ano_atual" valem o dia da execução; numa data, vira data."""
    if valor == "hoje":
        return pd.Timestamp.today().normalize()
    if valor == "ano_atual":
        return dt.date.today().year
    return pd.Timestamp(valor) if pd.api.types.is_datetime64_any_dtype(serie) else valor


def fora_da_lista(serie, valores, referencias, df):
    return ~serie.isin(valores)


def fora_do_formato(serie, formato, referencias, df):
    return ~serie.astype(TEXTO).str.fullmatch(formato).fillna(False).astype(bool)


def fora_do_intervalo(serie, p, referencias, df):
    fora = pd.Series(False, index=serie.index)
    if "minimo" in p:
        fora |= (serie < limite(p["minimo"], serie)).fillna(False).astype(bool)
    if "maximo" in p:
        fora |= (serie > limite(p["maximo"], serie)).fillna(False).astype(bool)
    return fora


def fora_da_tabela(serie, p, referencias, df):
    return ~serie.isin(referencias[p["tabela"]][p["coluna"]].dropna())


def repetido(serie, unico, referencias, df):
    return serie.duplicated(keep=False) if unico else pd.Series(False, index=serie.index)


def de_preenchimento(serie, valores, referencias, df):
    """Um valor que quer dizer "desconhecido" (ex.: a data 1900-01-01 posta no lugar da data real)."""
    return serie.isin([limite(v, serie) for v in valores])


def antes_da_outra_data(serie, coluna, referencias, df):
    """Uma data antes da data de outra coluna (ex.: o cancelamento antes da emissão).
    Se a outra coluna faltar, a conferência não é feita (o aviso da coluna que falta já aparece)."""
    if coluna not in df.columns:
        return pd.Series(False, index=serie.index)
    return (serie < df[coluna]).fillna(False).astype(bool)


CONFERENCIAS = {   # regra do .yaml: (função, motivo na tabela de problemas)
    "valores": (fora_da_lista, "fora_da_lista"),
    "formato": (fora_do_formato, "fora_do_formato"),
    "intervalo": (fora_do_intervalo, "fora_do_intervalo"),
    "na_tabela": (fora_da_tabela, "fora_da_tabela"),
    "unico": (repetido, "repetido"),
    "preenchimento": (de_preenchimento, "preenchimento"),
    "nao_antes_de": (antes_da_outra_data, "antes_da_outra_data"),
}

CHAVES_DA_VARIAVEL = {"nome_bruto", "dtype_bruto", "nome", "dtype", "formatos_de_data", "verdadeiro",
                      "falso", "vazio_e_falso", "mudancas", "sensivel", "vazio_permitido",
                      "vazio_permitido_se", "esperado"}


# =============================================================================
# 5. UMA BASE
# =============================================================================
def erros_de_configuracao(variaveis, referencias):
    """Os erros da configuração das variáveis: chave, dtype, mudança ou regra que não existe."""
    erros = []
    for var in variaveis:
        rotulo = var.get("nome") or var.get("nome_bruto") or "?"
        erros += [f"{rotulo}: chave desconhecida {c!r}" for c in var if c not in CHAVES_DA_VARIAVEL]
        if "nome" not in var or var.get("dtype") not in CONVERSOES:
            erros.append(f"{rotulo}: falta 'nome', ou o dtype {var.get('dtype')!r} não existe")
        for item in var.get("mudancas") or []:
            erros += [f"{rotulo}: mudança desconhecida {m!r}" for m in item if m not in MUDANCAS]
        for regra, p in (var.get("esperado") or {}).items():
            if regra not in CONFERENCIAS:
                erros.append(f"{rotulo}: conferência desconhecida {regra!r}")
            elif regra == "na_tabela" and p.get("tabela") not in referencias:
                erros.append(f"{rotulo}: a tabela de referência {p.get('tabela')!r} não foi lida")
            elif regra == "nao_antes_de" and p not in {v.get("nome") for v in variaveis}:
                erros.append(f"{rotulo}: nao_antes_de {p!r} não é o nome de uma variável desta base")
    return erros


def tirar_espacos(df):
    """Tira os espaços do começo e do fim de todo texto; um texto só de espaços vira vazio."""
    for coluna in df.columns:
        serie = df[coluna]
        if isinstance(serie.dtype, pd.StringDtype):
            limpa = serie.str.strip()
        elif serie.dtype == object:                        # só as células de texto
            limpa = serie.map(lambda v: v.strip() if isinstance(v, str) else v)
        else:
            continue
        so_espacos = (limpa == "").fillna(False).astype(bool)
        limpa = limpa.mask(so_espacos)
        mudou = serie.notna() & ~(serie == limpa).fillna(False).astype(bool)
        if mudou.any():
            print(f"  espaços tirados em {coluna}: {int(mudou.sum()):,} células"
                  f" (destas, {int(so_espacos.sum()):,} só tinham espaços e ficaram vazias)")
            df[coluna] = limpa


def gravar(tabela, caminho):
    """Grava em .parquet, relê e compara. Devolve um aviso se a releitura não for igual."""
    caminho.parent.mkdir(parents=True, exist_ok=True)
    tabela.to_parquet(caminho, index=False)
    try:
        pd.testing.assert_frame_equal(tabela.reset_index(drop=True), pd.read_parquet(caminho))
    except AssertionError as erro:
        return f"{caminho.name}: o arquivo relido não é igual ao gravado ({erro})"
    print(f"  gravado {mostrar(caminho)} ({caminho.stat().st_size / 1e6:,.1f} MB);"
          f" relido: igual")


def tratar_base(nome_base, config_base, variaveis, geral, referencias):
    """Trata uma base e devolve o seu resumo."""
    pasta_tratadas = PASTA_PROJETO / geral["pasta_bases_tratadas"]
    nome_saida = nome_base + geral["sufixo_base_tratada"]
    saidas = [pasta_tratadas / f"{nome_saida}.parquet",
              pasta_tratadas / f"{nome_saida}{geral['sufixo_problemas']}.parquet"]
    resumo = {"arquivo": None, "avisos": []}

    def nao_tratada(motivo):
        for arquivo in saidas:              # nenhuma tabela velha fica para ser usada por engano
            arquivo.unlink(missing_ok=True)
        print(f"  BASE NÃO TRATADA: {motivo}")
        resumo["nao_tratada"] = motivo
        return resumo

    def avisar(texto):
        print(f"  AVISO: {texto}")
        resumo["avisos"].append(texto)

    # --- leitura -------------------------------------------------------------------------
    erros = erros_de_configuracao(variaveis, referencias)
    if erros:
        return nao_tratada("erro na configuração: " + "; ".join(erros))
    caminho, motivo = achar_arquivo(PASTA_PROJETO / geral["pasta_bases_originais"] / nome_base)
    if motivo:
        return nao_tratada(motivo)
    resumo["arquivo"] = caminho.name
    try:
        bruto = LEITORES[caminho.suffix.lower()](caminho, config_base)
    except (OSError, ValueError) as erro:    # ex.: uma aba que não existe, um arquivo estragado
        return nao_tratada(f"o arquivo {mostrar(caminho)} não pôde ser lido: {erro}")
    print(f"  lidas {len(bruto):,} linhas x {bruto.shape[1]} colunas de {mostrar(caminho)}")

    # --- nomes: uma coluna do .yaml que falta, ou uma coluna a mais, fica de fora -----------
    nomes_brutos = [v["nome_bruto"] for v in variaveis if v.get("nome_bruto") is not None]
    resumo["colunas_ausentes"] = {}
    for nome_bruto in nomes_brutos:
        if nome_bruto not in bruto.columns:
            parecido = difflib.get_close_matches(nome_bruto, [str(c) for c in bruto.columns], n=1, cutoff=0.6)
            resumo["colunas_ausentes"][nome_bruto] = parecido[0] if parecido else None
            avisar(f"a coluna {nome_bruto!r} não está no arquivo"
                   + (f" (a mais parecida é {parecido[0]!r})" if parecido else ""))
    resumo["colunas_a_mais"] = [str(c) for c in bruto.columns if c not in nomes_brutos]
    for coluna in resumo["colunas_a_mais"]:
        avisar(f"a coluna {coluna!r} do arquivo não está no .yaml e fica de fora")
    presentes = [v for v in variaveis if v.get("nome_bruto") in bruto.columns]
    for var in presentes:
        lido = str(bruto[var["nome_bruto"]].dtype)
        if "dtype_bruto" in var and lido != str(var["dtype_bruto"]):
            avisar(f"{var['nome_bruto']}: o dtype lido é {lido}, o .yaml diz {var['dtype_bruto']}")
    df = pd.DataFrame({v["nome"]: bruto[v["nome_bruto"]] for v in presentes})
    del bruto

    # --- problemas: uma linha por (linha do arquivo, coluna, motivo) ---------------------
    sensiveis = {v["nome"] for v in variaveis if v.get("sensivel")}
    problemas = []
    nao_convertidas = {}            # coluna -> linhas que não converteram (não contam de novo como vazio)

    def anotar(coluna, mascara, motivo, valores):
        mascara = mascara.fillna(False).astype(bool).to_numpy()
        if not mascara.any():
            return
        valor = (pd.Series(pd.NA, index=valores.index[mascara], dtype=TEXTO) if coluna in sensiveis
                 else valores[mascara].astype(TEXTO))
        problemas.append(pd.DataFrame({
            geral["coluna_linha"]: df.index[mascara] + PRIMEIRA_LINHA_DE_DADOS,
            "coluna": coluna, "motivo": motivo, "valor": valor.to_numpy()}))
        if motivo == "nao_convertido":
            nao_convertidas[coluna] = nao_convertidas.get(coluna, False) | pd.Series(mascara, index=df.index)

    # --- espaços, mudanças e dtypes --------------------------------------------------------
    if config_base.get("tirar_espacos_nas_pontas"):
        tirar_espacos(df)
    for var in presentes:
        if var.get("mudancas"):
            nome = var["nome"]
            antes = df[nome]
            df[nome], falhou = para_texto(antes)
            anotar(nome, falhou, "nao_convertido", antes)
            for item in var["mudancas"]:
                (mudanca, parametro), = item.items()
                antes = df[nome]
                falhou = MUDANCAS[mudanca](df, nome, parametro)
                if falhou is not None:
                    anotar(nome, falhou, "nao_convertido", antes)
    for var in variaveis:
        nome = var["nome"]
        if nome not in df.columns:
            if var.get("nome_bruto") is None:
                avisar(f"a coluna {nome!r} não foi criada (a coluna de onde ela vem falta)")
            continue
        antes = df[nome]
        df[nome], falhou = CONVERSOES[var["dtype"]](antes, var)
        anotar(nome, falhou, "nao_convertido", antes)

    # --- conferências ------------------------------------------------------------------------
    for var in variaveis:
        nome = var["nome"]
        if nome not in df.columns:
            continue
        serie = df[nome]
        vazio = serie.isna() & ~nao_convertidas.get(nome, pd.Series(False, index=df.index))
        if "vazio_permitido_se" in var:
            condicao = var["vazio_permitido_se"]
            aceito = (df[condicao["coluna"]].isin(condicao["valores"]) if condicao["coluna"] in df.columns
                      else pd.Series(False, index=df.index))
            anotar(nome, vazio & ~aceito, "vazio", serie)
        elif not var.get("vazio_permitido", False):
            anotar(nome, vazio, "vazio", serie)
        for regra, parametro in (var.get("esperado") or {}).items():
            funcao, motivo = CONFERENCIAS[regra]
            anotar(nome, serie.notna() & funcao(serie, parametro, referencias, df), motivo, serie)

    # --- gravação ----------------------------------------------------------------------------
    df = df[[v["nome"] for v in variaveis if v["nome"] in df.columns]]
    df.insert(0, geral["coluna_linha"], df.index + PRIMEIRA_LINHA_DE_DADOS)
    tabela = (pd.concat(problemas, ignore_index=True) if problemas else
              pd.DataFrame({geral["coluna_linha"]: pd.Series(dtype="int64"), "coluna": "", "motivo": "",
                            "valor": pd.Series(dtype=TEXTO)}))
    tabela = tabela.astype({"coluna": "str", "motivo": "str", "valor": TEXTO}).astype(
        {"coluna": "category", "motivo": "category"})
    for aviso in filter(None, [gravar(df, saidas[0]), gravar(tabela, saidas[1])]):
        avisar(aviso)

    # --- relatório e resumo --------------------------------------------------------------------
    print(f"  base tratada: {len(df):,} linhas x {df.shape[1]} colunas")
    print(pd.DataFrame({"dtype": df.dtypes.astype(str), "vazios": df.isna().sum()}).to_string())
    resumo["problemas"] = {}
    if tabela.empty:
        print("  problemas: nenhum")
    else:
        print("  problemas (coluna, motivo, linhas, exemplos: linha no arquivo e valor):")
        for (coluna, motivo), grupo in tabela.groupby(["coluna", "motivo"], observed=True, sort=False):
            exemplos = ", ".join(str(linha) + ("" if pd.isna(valor) else f" {str(valor)[:30]!r}")
                                 for linha, valor in grupo.iloc[:MAX_EXEMPLOS, [0, 3]].itertuples(index=False))
            print(f"    {coluna:<36} {motivo:<18} {len(grupo):>9,}   {exemplos}")
            resumo["problemas"].setdefault(coluna, {})[motivo] = len(grupo)
    resumo.update(linhas=len(df), colunas=df.shape[1],
                  linhas_com_algum_problema=int(tabela.iloc[:, 0].nunique()),
                  saidas=[mostrar(s) for s in saidas])
    return resumo


# =============================================================================
# 6. TODAS AS BASES
# =============================================================================
def main(arquivo_configuracao=ARQUIVO_CONFIGURACAO):
    """Trata todas as bases, grava o resumo e o devolve (rodar_tudo.py o usa)."""
    inicio = dt.datetime.now()
    print(f"tratar_bases.py | {inicio:%Y-%m-%d %H:%M}")
    try:
        config = yaml.safe_load(Path(arquivo_configuracao).read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as erro:
        raise SystemExit(f"PAROU: não foi possível ler {arquivo_configuracao}:\n{erro}")
    geral = config["geral"]

    resumo = {"o_que_deu_errado": [], "executado_em": f"{inicio:%Y-%m-%d %H:%M}",
              "versoes": {"python": sys.version.split()[0],
                          **{p: metadata.version(p) for p in ["pandas", "pyarrow", "openpyxl", "pyyaml"]}},
              "bases": {}}
    referencias = {}
    for nome, ref in (config.get("tabelas_de_referencia") or {}).items():
        caminho = PASTA_PROJETO / ref["arquivo"]
        if caminho.is_file():
            referencias[nome] = LEITORES[caminho.suffix.lower()](caminho, ref)
        else:
            resumo["o_que_deu_errado"].append(f"tabela de referência {nome}: {ref['arquivo']} não existe")

    for nome_base, config_base in config["bases"].items():
        print("\n" + "=" * 100 + f"\n{nome_base}\n" + "=" * 100)
        variaveis = (config_base.get("variaveis")
                     or (config["bases"].get(config_base.get("mesmas_variaveis_de")) or {}).get("variaveis")
                     or [])
        base = tratar_base(nome_base, config_base, variaveis, geral, referencias)
        resumo["bases"][nome_base] = base
        if "nao_tratada" in base:
            resumo["o_que_deu_errado"].append(f"{nome_base}: NÃO TRATADA: {base['nao_tratada']}")
        resumo["o_que_deu_errado"] += [f"{nome_base}: {aviso}" for aviso in base["avisos"]]

    arquivo_resumo = PASTA_PROJETO / geral["pasta_bases_tratadas"] / geral["arquivo_resumo"]
    arquivo_resumo.parent.mkdir(parents=True, exist_ok=True)
    arquivo_resumo.write_text(json.dumps(resumo, ensure_ascii=False, indent=2), encoding="utf-8")

    print("\n" + "=" * 100 + "\nRESUMO\n" + "=" * 100)
    for nome_base, base in resumo["bases"].items():
        if "nao_tratada" not in base:
            print(f"  {nome_base}: {base['linhas']:,} linhas; {base['linhas_com_algum_problema']:,}"
                  f" com algum problema")
    print("O que deu errado:" if resumo["o_que_deu_errado"] else "O que deu errado: nada.")
    for texto in resumo["o_que_deu_errado"]:
        print(f"  - {texto}")
    print(f"Resumo gravado em {mostrar(arquivo_resumo)}")
    return resumo


if __name__ == "__main__":
    main()
