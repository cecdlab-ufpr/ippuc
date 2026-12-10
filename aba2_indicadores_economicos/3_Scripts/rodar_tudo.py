"""
rodar_tudo.py: roda todas as etapas do projeto, em ordem, com um só comando, e grava o registro da
execução.

Aplica o que diz 2_Metadados/2_1_configuracoes/rodar_tudo.yaml:
  1. roda a função main() do script de cada etapa, na ordem de "etapas". O script é carregado
     pelo caminho, então roda exatamente como com "py -B <script>", e main() devolve o resumo da
     etapa (o mesmo que a etapa grava no seu .json);
  2. se uma etapa inteira parar com erro, as seguintes não rodam: as entradas delas não seriam
     confiáveis. Dentro de cada etapa, nada para a execução: o que deu errado é impresso e fica
     no resumo da etapa;
  3. grava o registro na pasta dos registros, AAAA-MM-DD_HHMM.json (os resumos de todas as etapas)
     e AAAA-MM-DD_HHMM.md (o mesmo, para ler). No topo do .md: o que deu errado e o que mudou
     desde a execução anterior (a do .json mais recente da pasta).

Nenhuma etapa está escrita aqui: elas vêm do .yaml. O registro não tem CPF/CNPJ: os resumos das
etapas só têm contagens.

Como rodar, da pasta do projeto:
    py -B 3_Scripts/rodar_tudo.py
"""

import datetime as dt
import importlib.util
import json
import time
import traceback
from pathlib import Path

import yaml

PASTA_PROJETO = Path(__file__).resolve().parents[1]
ARQUIVO_CONFIGURACAO = PASTA_PROJETO / "2_Metadados" / "2_1_configuracoes" / "rodar_tudo.yaml"
NAO_HAVIA = "—"      # no "o que mudou": a medida não existia numa das duas execuções


def numero(valor):
    """Um número inteiro como se escreve em português (1.144.693); o resto, como texto."""
    if isinstance(valor, int) and not isinstance(valor, bool):
        return f"{valor:,}".replace(",", ".")
    return NAO_HAVIA if valor is None else str(valor)


def celula(valor):
    """Um valor dentro de uma tabela .md: o "|" separaria colunas."""
    return numero(valor).replace("|", "\\|").replace("\n", " ")


def tabela_md(cabecalho, linhas):
    """Uma tabela .md: o cabeçalho e uma lista de linhas (listas de valores)."""
    texto = ["| " + " | ".join(cabecalho) + " |", "|" + "---|" * len(cabecalho)]
    return texto + ["| " + " | ".join(celula(v) for v in linha) + " |" for linha in linhas]


# =============================================================================
# 1. AS ETAPAS
# =============================================================================
def rodar_etapa(numero_da_etapa, etapa):
    """Carrega o script da etapa pelo caminho e roda main(). Devolve o registro da etapa: como
    terminou ("ok" ou "parou"), os segundos e o resumo (ou o erro)."""
    registro = {"nome": etapa["nome"], "script": etapa["script"]}
    inicio = time.perf_counter()
    try:
        spec = importlib.util.spec_from_file_location(f"etapa_{numero_da_etapa}",
                                                      PASTA_PROJETO / etapa["script"])
        modulo = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(modulo)
        resumo = modulo.main()
        if not isinstance(resumo, dict):
            raise TypeError("main() não devolveu o resumo da etapa (um dicionário)")
        registro.update(terminou="ok", resumo=resumo)
    except SystemExit as erro:      # a etapa parou de propósito (ex.: um .yaml que não pode ser lido)
        registro.update(terminou="parou", erro=str(erro.code))
    except Exception as erro:       # um erro do Python: o detalhe (traceback) vai para o registro
        registro.update(terminou="parou", erro=f"{type(erro).__name__}: {erro}",
                        detalhe="".join(traceback.format_exception(erro)))
        print(registro["detalhe"])
    registro["segundos"] = round(time.perf_counter() - inicio, 1)
    return registro


# =============================================================================
# 2. O QUE MUDOU: as medidas de uma execução, comparadas com as da anterior.
#    Cada medida é "o quê" -> valor. Só entram as que mostram uma mudança no extrato: o arquivo e
#    as linhas de cada base, e o fim da série e os deixados de fora de cada indicador.
# =============================================================================
def medidas(registro):
    m = {}
    for etapa in registro["etapas"]:
        m[f"Etapa {etapa['nome']}: como terminou"] = etapa["terminou"]
        resumo = etapa.get("resumo") or {}
        for nome, base in (resumo.get("bases") or {}).items():
            if "nao_tratada" in base:
                m[f"Base {nome}"] = "não tratada"
                continue
            m[f"Base {nome}: arquivo"] = base.get("arquivo")
            m[f"Base {nome}: linhas"] = base.get("linhas")
            m[f"Base {nome}: linhas com algum problema"] = base.get("linhas_com_algum_problema")
        for id_ind, ind in (resumo.get("indicadores") or {}).items():
            m[f"{id_ind}: calculado"] = "sim" if ind.get("calculado") else "não"
            if ind.get("calculado"):
                m[f"{id_ind}: último dia da série"] = ind["periodo"]["ultimo_dia"]
            for r in ind.get("resultados") or []:
                rotulo = " / ".join(x for x in [id_ind, r["linha"], r["area"], r["marco"]] if x)
                m[f"{rotulo}: deixados de fora"] = r["deixados_de_fora"]
                m[f"{rotulo}: sem data"] = r["sem_data"]
    return m


def o_que_mudou(antes, agora):
    """As medidas diferentes nas duas execuções (também as que só existem numa delas)."""
    mudou = []
    for chave in dict.fromkeys([*agora, *antes]):
        a, b = antes.get(chave, NAO_HAVIA), agora.get(chave, NAO_HAVIA)
        if a != b:
            mudou.append({"o_que": chave, "antes": a, "agora": b})
    return mudou


def execucao_anterior(pasta, nome_atual):
    """O nome e o conteúdo do .json mais recente da pasta, antes deste (os nomes AAAA-MM-DD_HHMM
    ficam em ordem de data quando ordenados como texto)."""
    anteriores = sorted(c for c in pasta.glob("*.json") if c.stem < nome_atual)
    if not anteriores:
        return None, None
    return anteriores[-1].stem, json.loads(anteriores[-1].read_text(encoding="utf-8"))


# =============================================================================
# 3. O REGISTRO EM .md: o mesmo conteúdo do .json, para ler
# =============================================================================
def partes_das_bases(resumo):
    linhas, problemas = [], []
    for nome, base in resumo["bases"].items():
        if "nao_tratada" in base:
            linhas.append([nome, base.get("arquivo"), "não tratada: " + base["nao_tratada"], "", ""])
            continue
        linhas.append([nome, base["arquivo"], base["linhas"], base["colunas"], base["linhas_com_algum_problema"]])
        problemas += [[nome, coluna, motivo, n] for coluna, motivos in base["problemas"].items()
                      for motivo, n in motivos.items()]
    texto = ["## Bases tratadas", ""]
    texto += tabela_md(["Base", "Arquivo original", "Linhas", "Colunas", "Linhas com algum problema"], linhas)
    texto += ["", "Valores anormais (a tabela de problemas de cada base), por coluna e motivo:", ""]
    texto += tabela_md(["Base", "Coluna", "Motivo", "Linhas"], problemas) if problemas else ["Nenhum."]
    return texto + [""]


def partes_dos_indicadores(resumo):
    periodos, resultados, deixados, erros = [], [], [], []
    for id_ind, ind in resumo["indicadores"].items():
        if not ind.get("calculado"):
            erros.append(f"- {id_ind}: não calculado: " + "; ".join(ind.get("erros") or []))
            continue
        p = ind["periodo"]
        periodos.append([id_ind, ind["tipo"], p["primeiro_dia"], p["ultimo_dia"], p["pedacos"]])
        for r in ind["resultados"]:
            chave = [id_ind, r["linha"], r["area"], r["marco"] or ""]
            resultados.append(chave + [r["numerador"], r["denominador"], r["deixados_de_fora"], r["sem_data"]])
            deixados += [chave + [coluna, motivo, n] for coluna, motivos in r["deixados_por_coluna_e_motivo"].items()
                         for motivo, n in motivos.items()]
    texto = ["## Indicadores", ""] + erros + ([""] if erros else [])
    texto += tabela_md(["Indicador", "Tipo", "Primeiro dia", "Último dia", "Pedaços de mês"], periodos)
    texto += ["", "Totais da série inteira. Na permanência, o numerador e o denominador são os do último"
              " pedaço de cada marco. Sem data: alvarás que entrariam no indicador, mas cuja data não se"
              " sabe (não caem em nenhum pedaço).", ""]
    texto += tabela_md(["Indicador", "Linha", "Área", "Marco", "Numerador", "Denominador",
                        "Deixados de fora", "Sem data"], resultados)
    texto += ["", "Deixados de fora, por coluna e motivo (um alvará com dois valores anormais conta nos dois):", ""]
    texto += (tabela_md(["Indicador", "Linha", "Área", "Marco", "Coluna", "Motivo", "Alvarás"], deixados)
              if deixados else ["Nenhum."])
    return texto + [""]


def escrever_md(registro, nome):
    texto = [f"# Execução de {registro['inicio']}", "",
             f"Começou em {registro['inicio']} e terminou em {registro['fim']} ({registro['segundos']} s)."
             f" Comando: `py -B 3_Scripts/rodar_tudo.py`. O mesmo conteúdo, para o código: `{nome}.json`.", ""]

    texto += ["## O que deu errado", ""]
    texto += [f"- {t}" for t in registro["o_que_deu_errado"]] or ["Nada."]

    texto += ["", "## O que mudou desde a última execução", ""]
    if registro["comparado_com"] is None:
        texto.append("Não há execução anterior nesta pasta para comparar.")
    elif not registro["o_que_mudou"]:
        texto.append(f"Comparado com `{registro['comparado_com']}.md`: nada mudou.")
    else:
        texto += [f"Comparado com `{registro['comparado_com']}.md`. Só o que mudou"
                  f" ({NAO_HAVIA} = não havia):", ""]
        texto += tabela_md(["O quê", "Antes", "Agora"],
                           [[m["o_que"], m["antes"], m["agora"]] for m in registro["o_que_mudou"]])

    texto += ["", "## Etapas", ""]
    texto += tabela_md(["Etapa", "Script", "Como terminou", "Segundos"],
                       [[e["nome"], e["script"], e["terminou"], e.get("segundos", "")] for e in registro["etapas"]])
    for e in registro["etapas"]:
        if e["terminou"] == "parou":
            texto += ["", f"Erro em {e['nome']}:", "", "```", e.get("detalhe") or e["erro"], "```"]
    texto.append("")

    saidas, versoes = [], {}
    for e in registro["etapas"]:
        resumo = e.get("resumo") or {}
        if "bases" in resumo:
            texto += partes_das_bases(resumo)
            saidas += [s for base in resumo["bases"].values() for s in base.get("saidas") or []]
        if "indicadores" in resumo:
            texto += partes_dos_indicadores(resumo)
        saidas += resumo.get("saidas") or []
        versoes.update(resumo.get("versoes") or {})

    texto += ["## Arquivos gravados", ""] + [f"- `{s}`" for s in saidas] + [""]
    texto += ["## Versões", ""] + tabela_md(["Pacote", "Versão"], list(versoes.items()))
    return "\n".join(texto) + "\n"


# =============================================================================
# 4. TUDO
# =============================================================================
def main(arquivo_configuracao=ARQUIVO_CONFIGURACAO):
    inicio = dt.datetime.now()
    try:
        config = yaml.safe_load(Path(arquivo_configuracao).read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as erro:
        raise SystemExit(f"PAROU: não foi possível ler {arquivo_configuracao}:\n{erro}")
    pasta = PASTA_PROJETO / config["pasta_dos_registros"]
    nome = f"{inicio:%Y-%m-%d_%H%M}"
    if (pasta / f"{nome}.json").exists():       # outra execução no mesmo minuto: não a sobrescreve
        nome = f"{inicio:%Y-%m-%d_%H%M%S}"

    registro = {"inicio": f"{inicio:%Y-%m-%d %H:%M:%S}", "fim": None, "segundos": None,
                "o_que_deu_errado": [], "comparado_com": None, "o_que_mudou": [], "etapas": []}
    parou = None
    for numero_da_etapa, etapa in enumerate(config["etapas"], 1):
        if parou:
            registro["etapas"].append({"nome": etapa["nome"], "script": etapa["script"], "terminou": "não rodou"})
            registro["o_que_deu_errado"].append(f"{etapa['nome']}: não rodou, porque a etapa {parou} parou")
            continue
        print("\n" + "#" * 100 + f"\nETAPA {numero_da_etapa} de {len(config['etapas'])}: {etapa['nome']}\n"
              + "#" * 100)
        r = rodar_etapa(numero_da_etapa, etapa)
        registro["etapas"].append(r)
        if r["terminou"] == "parou":
            parou = etapa["nome"]
            erro = r["erro"] if r["erro"].startswith("PAROU") else f"PAROU: {r['erro']}"
            registro["o_que_deu_errado"].append(f"{etapa['nome']}: {erro}")
        else:
            registro["o_que_deu_errado"] += [f"{etapa['nome']}: {t}" for t in r["resumo"].get("o_que_deu_errado") or []]
    fim = dt.datetime.now()
    registro.update(fim=f"{fim:%Y-%m-%d %H:%M:%S}", segundos=round((fim - inicio).total_seconds()))

    pasta.mkdir(parents=True, exist_ok=True)
    try:
        registro["comparado_com"], anterior = execucao_anterior(pasta, nome)
        if anterior is not None:
            registro["o_que_mudou"] = o_que_mudou(medidas(anterior), medidas(registro))
    except (OSError, ValueError, KeyError, TypeError) as erro:
        registro["comparado_com"] = None
        registro["o_que_deu_errado"].append(f"o registro anterior não pôde ser lido, sem comparação: {erro}")
    (pasta / f"{nome}.json").write_text(json.dumps(registro, ensure_ascii=False, indent=2), encoding="utf-8")
    (pasta / f"{nome}.md").write_text(escrever_md(registro, nome), encoding="utf-8")

    print("\n" + "#" * 100 + "\nRODAR_TUDO\n" + "#" * 100)
    for e in registro["etapas"]:
        print(f"  {e['nome']}: {e['terminou']}" + (f" ({e['segundos']} s)" if "segundos" in e else ""))
    print("O que deu errado:" if registro["o_que_deu_errado"] else "O que deu errado: nada.")
    for texto in registro["o_que_deu_errado"]:
        print(f"  - {texto}")
    if registro["comparado_com"]:
        print(f"O que mudou desde {registro['comparado_com']}: "
              + (f"{len(registro['o_que_mudou'])} medidas (ver o registro)" if registro["o_que_mudou"] else "nada"))
    caminho = pasta / nome
    caminho = caminho.relative_to(PASTA_PROJETO) if caminho.is_relative_to(PASTA_PROJETO) else caminho
    print(f"Registro gravado em {caminho.as_posix()}.md e .json")
    return registro


if __name__ == "__main__":
    main()
