"""
Exporta os dados das Abas 1 (estatística descritiva) e 2 (indicadores econômicos) para os JSON
que o site lê no navegador (public/dados/descritiva.json e public/dados/indicadores.json).

Os dados de origem são os já tratados do repositório do projeto (github.com/cecdlab-ufpr/ippuc),
na pasta painel_integrado/. Nada aqui lê as bases originais do IPPUC.

Uso, da pasta deste site:
    python scripts/exportar_abas_1_2.py "<pasta painel_integrado do repositório do projeto>"

Precisa de pandas, pyarrow e PyYAML.
"""

import json
import sys
from pathlib import Path

import pandas as pd
import yaml

SITE = Path(__file__).resolve().parents[1]
SAIDA = SITE / "public" / "dados"


def tabela(df, categoricas):
    """Uma tabela compacta: as colunas de texto viram índices numa lista de categorias."""
    df = df.reset_index(drop=True)
    cats = {}
    linhas = df.copy()
    for c in categoricas:
        valores = sorted(df[c].dropna().astype(str).unique().tolist())
        cats[c] = valores
        idx = {v: i for i, v in enumerate(valores)}
        linhas[c] = df[c].map(lambda v: -1 if pd.isna(v) else idx[str(v)])
    for c in linhas.columns:
        if linhas[c].dtype == bool:
            linhas[c] = linhas[c].astype(int)
        elif pd.api.types.is_float_dtype(linhas[c]):
            linhas[c] = linhas[c].round(2)
    return {"colunas": list(df.columns), "categorias": cats,
            "linhas": json.loads(linhas.to_json(orient="values"))}


def aba1(pasta):
    dados = pasta / "painel 1" / "painel" / "dados"
    ler = lambda n: pd.read_parquet(dados / f"{n}.parquet")
    con = (ler("construcao").groupby(["base", "ano", "recorte", "uso"], as_index=False)
           [["documentos", "area_m2", "unidades_residenciais"]].sum())
    emi = (ler("comerciais_emissoes").groupby(["ano", "recorte", "tipo", "tipo_negocio", "decreto_420", "atividade"],
                                               as_index=False)["alvaras"].sum())
    return {
        "construcao": tabela(con, ["base", "recorte", "uso"]),
        "emissoes": tabela(emi, ["recorte", "tipo", "tipo_negocio", "decreto_420", "atividade"]),
        "fechamentos": tabela(ler("comerciais_fechamentos"), ["recorte", "tipo", "tipo_negocio"]),
        "situacao": tabela(ler("comerciais_situacao"), ["situacao", "recorte", "tipo", "tipo_negocio"]),
        "lotes": tabela(ler("lotes"), ["bairro", "subsetor", "zoneamento"]),
    }


def aba2(pasta):
    raiz = pasta / "aba2_indicadores_economicos"
    meta = raiz / "2_Metadados" / "2_1_configuracoes"
    config = yaml.safe_load((meta / "indicadores.yaml").read_text(encoding="utf-8"))
    painel = yaml.safe_load((meta / "painel.yaml").read_text(encoding="utf-8"))
    geral = config["geral"]
    valores = pd.read_csv(raiz / geral["pasta_tabelas_indicadores"] / geral["arquivo_valores"],
                          sep=geral["separador"], encoding=geral["codificacao"], keep_default_na=False, na_values=[""],
                          dtype={"marco": "string"})
    valores = valores[["indicador", "linha", "area", "marco", "primeiro_dia", "ultimo_dia",
                       "numerador", "denominador", "deixados_de_fora"]]
    indicadores = {
        k: {"nome": v["nome"], "formula": v.get("formula"), "tipo": v["tipo"], "areas": v["areas"],
            "linhas": v["linhas"], "notas": v.get("notas") or []}
        for k, v in config["indicadores"].items()
    }
    return {
        "valores": tabela(valores, ["indicador", "linha", "area", "marco", "primeiro_dia", "ultimo_dia"]),
        "indicadores": indicadores,
        "linhas": {k: {"nome": v.get("nome", k), **({"anos": v["anos"]} if "anos" in v else {})}
                   for k, v in (config.get("linhas") or {}).items()},
        "marcos": [{"id": m["id"], "nome": m["nome"], "data": str(m["data"]), "principal": bool(m.get("principal"))}
                   for m in config.get("marcos") or []],
        "notas_comuns": config.get("notas_comuns") or [],
        "painel": {
            "cores": painel["cores_das_areas"],
            "area_com_grafico_proprio": painel["area_com_grafico_proprio"],
            "meses_ultimos": painel["meses_ultimos"],
            "janela": painel["observacoes"]["janela_meses"],
            "quantas": painel["observacoes"]["quantas"],
            "meses_com_pontos": painel["grafico"]["meses_com_pontos"],
            "meses_rotulo_por_ano": painel["grafico"]["meses_rotulo_por_ano"],
        },
    }


def main():
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    pasta = Path(sys.argv[1])
    SAIDA.mkdir(parents=True, exist_ok=True)
    for nome, dados in (("descritiva", aba1(pasta)), ("indicadores", aba2(pasta))):
        arquivo = SAIDA / f"{nome}.json"
        arquivo.write_text(json.dumps(dados, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"{arquivo.relative_to(SITE)}: {arquivo.stat().st_size / 1e3:.0f} kB")


if __name__ == "__main__":
    main()
