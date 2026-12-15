"""
Localiza os CVCOs (obras concluídas) e os exporta para os pontos do mapa (public/dados/cvcos.json).

A base de CVCO não tem coordenadas. Ela se liga às outras pela Indicação Fiscal do lote, a mesma do
alvará de construção que deu origem à obra (o número do alvará confere em 99,99% dos casos em que ele está
na base). A posição de cada CVCO vem, nesta ordem:
  1. do próprio lote, na base de lotes do SERC (UTM 22S, convertida para latitude e longitude);
  2. dos alvarás comerciais com a mesma Indicação Fiscal (a mediana das coordenadas deles);
  3. aproximada: do lote de número mais próximo na mesma quadra (os 5 primeiros dígitos da Indicação
     Fiscal), marcado com aprox = 1. Um lote longe demais do bairro do CVCO é descartado.
Sem nenhuma das três, o CVCO fica fora do mapa (o total continua na Aba 1).

Saem as regularizações e os outros casos que o IPPUC marcou em "Requisitos de exclusão (Serc)", como na
Aba 1. O arquivo gerado não leva Indicação Fiscal, endereço nem número de alvará ou de CVCO.

Uso (as bases originais não estão em nenhum repositório):
    python scripts/exportar_cvcos.py "<pasta com as bases tratadas>" "<pasta aba3_mapa do repositório oficial>"

Precisa de pandas, numpy, openpyxl, shapely e pyproj.
"""

import json
import sys
import unicodedata
from pathlib import Path

import numpy as np
import pandas as pd

SITE = Path(__file__).resolve().parents[1]
SAIDA = SITE / "public" / "dados"
DIST_MAX_BAIRRO = 300  # metros: quanto uma posição aproximada pode ficar fora do bairro do CVCO

# usos da base -> grupos da legenda do mapa (o uso original aparece na dica do ponto)
GRUPOS = ["Habitação unifamiliar ou em série", "Habitação coletiva", "Comércio e serviço", "Uso misto e outros"]
GRUPO_DO_USO = {"Habitação unifamiliar": 0, "Habitação em série": 0, "Habitação coletiva": 1, "Comércio e serviço": 2}


def indicacao(s):
    """Indicação Fiscal com 8 dígitos (vazia quando não é um número de lote)."""
    n = pd.to_numeric(s, errors="coerce")
    return n.where(n > 0).astype("Int64").astype("string").str.zfill(8)


def simples(t):
    return "".join(c for c in unicodedata.normalize("NFD", str(t).upper()) if unicodedata.category(c) != "Mn").strip()


def aneis(geometria):
    """Os anéis de um Polygon ou MultiPolygon."""
    poligonos = geometria["coordinates"] if geometria["type"] == "MultiPolygon" else [geometria["coordinates"]]
    return [np.asarray(a, dtype=float)[:, :2] for p in poligonos for a in p]


def distancia(lon, lat, geometria):
    """Distância em metros de um ponto a um polígono (0 se está dentro)."""
    kx, ky = 111320 * np.cos(np.radians(lat)), 110574
    dentro, menor = False, np.inf
    for a in aneis(geometria):
        p, q = a[:-1], a[1:]
        cruza = (p[:, 1] > lat) != (q[:, 1] > lat)
        with np.errstate(divide="ignore", invalid="ignore"):
            xi = p[:, 0] + (lat - p[:, 1]) * (q[:, 0] - p[:, 0]) / (q[:, 1] - p[:, 1])
        dentro ^= bool((cruza & (lon < xi)).sum() % 2)
        P = (p - [lon, lat]) * [kx, ky]
        D = (q - p) * [kx, ky]
        t = np.clip(-(P * D).sum(1) / np.maximum((D * D).sum(1), 1e-9), 0, 1)
        menor = min(menor, np.hypot(*(P + D * t[:, None]).T).min())
    return 0.0 if dentro else menor


def um(pasta, padrao):
    achados = sorted(pasta.glob(padrao))
    if len(achados) != 1:
        raise SystemExit(f"Esperava um arquivo {padrao} em {pasta}; achei {len(achados)}.")
    return achados[0]


def main():
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    bases, aba3 = Path(sys.argv[1]), Path(sys.argv[2])
    sys.path.insert(0, str(aba3))
    from preparar_dados import utm22s_para_latlon  # a mesma conversão dos outros dados do mapa

    cv = pd.read_excel(um(bases, "cvco*.xlsx"))
    cv = cv[cv["Requisitos de exclusão (Serc)"].isna()].reset_index(drop=True)
    cv["if"] = indicacao(cv["Indicação Fiscal"])

    lotes = pd.read_excel(um(bases, "Lotes Serc*.xlsx"))
    lat, lon = utm22s_para_latlon(lotes["Coord X"], lotes["Coord Y"])
    do_serc = pd.DataFrame({"lat": lat, "lon": lon}, index=indicacao(lotes["IF"]))

    com = pd.read_csv(um(bases, "alvaras_comerciais_curitiba*.csv"), sep=";", dtype=str,
                      usecols=["num_indicacao_fiscal", "latitude", "longitude"])
    com = pd.DataFrame({"if": indicacao(com["num_indicacao_fiscal"]),
                        "lat": pd.to_numeric(com["latitude"], errors="coerce"),
                        "lon": pd.to_numeric(com["longitude"], errors="coerce")}).dropna()
    dos_alvaras = com.groupby("if")[["lat", "lon"]].median()

    conhecidos = pd.concat([do_serc, dos_alvaras[~dos_alvaras.index.isin(do_serc.index)]])
    conhecidos = conhecidos[~conhecidos.index.duplicated()]
    quadras = {q: (g.index.str[5:].astype(int).to_numpy(), g[["lat", "lon"]].to_numpy())
               for q, g in conhecidos.groupby(conhecidos.index.str[:5])}

    bairros = json.loads((SAIDA / "bairros.geojson").read_text(encoding="utf-8"))["features"]
    nome_bairro = {simples(f["properties"]["nome"]): f["properties"]["nome"] for f in bairros}
    nome_bairro.setdefault("CIDADE INDUSTRIAL", nome_bairro.get("CIDADE INDUSTRIAL DE CURITIBA"))
    poligono = {f["properties"]["nome"]: f["geometry"] for f in bairros}
    cv["bairro"] = cv["Bairro"].map(lambda b: nome_bairro.get(simples(b)))
    print("bairros sem correspondência:", sorted(cv.loc[cv["bairro"].isna(), "Bairro"].astype(str).unique()))

    subs = json.loads((SAIDA / "subsetores_serc.geojson").read_text(encoding="utf-8"))["features"]
    nome_sub = {f["properties"]["sigla"].replace("-", ""): f["properties"]["nome"] for f in subs}

    pos, aprox, longe = [], [], 0
    for i, b in zip(cv["if"], cv["bairro"]):
        if i in conhecidos.index:
            pos.append(tuple(conhecidos.loc[i])); aprox.append(0)
            continue
        lista = quadras.get(i[:5]) if isinstance(i, str) else None
        p = None
        if lista is not None:
            p = tuple(lista[1][np.abs(lista[0] - int(i[5:])).argmin()])
            if b and distancia(p[1], p[0], poligono[b]) > DIST_MAX_BAIRRO:
                p, longe = None, longe + 1
        pos.append(p or (np.nan, np.nan)); aprox.append(1)
    cv[["lat", "lon"]] = pos
    cv["aprox"] = aprox

    total, serc = len(cv), cv["Serc"].notna()
    fora = cv["lat"].isna()
    exato = ~fora & (cv["aprox"] == 0)
    d = [distancia(x, y, poligono[b]) for x, y, b, e in zip(cv["lon"], cv["lat"], cv["bairro"], exato) if e and b]
    print(f"conferência: {np.mean(np.array(d) == 0):.1%} dos CVCOs no lote caem no bairro da base; "
          f"{(np.array(d) > DIST_MAX_BAIRRO).sum()} a mais de {DIST_MAX_BAIRRO} m dele")
    print(f"CVCOs: {total} ({serc.sum()} no SERC)")
    print(f"  no lote: {exato.sum()} ({exato.mean():.1%}); no SERC, {(exato & serc).sum()}")
    print(f"  aproximados pela quadra: {(~fora & (cv['aprox'] == 1)).sum()}")
    print(f"  fora do mapa: {fora.sum()} (dos quais {longe} por caírem longe do bairro)")

    v = cv[~fora].sort_values(["lat", "lon"]).reset_index(drop=True)
    usos = sorted(v["Uso - Volta ao Centro"].unique())
    cat_b = sorted(v["bairro"].dropna().unique())
    cat_s = sorted({nome_sub.get(s, s) for s in v["Serc"].dropna()})
    print("subsetores:", v["Serc"].dropna().map(lambda s: nome_sub.get(s, s)).value_counts().to_dict())
    idx = lambda serie, cats: [cats.index(x) if isinstance(x, str) else -1 for x in serie]
    saida = {
        "total": total, "total_serc": int(serc.sum()), "fora_do_mapa": int(fora.sum()),
        "grupos": GRUPOS, "usos": usos, "grupo_do_uso": [GRUPO_DO_USO.get(u, 3) for u in usos],
        "bairros": cat_b, "subsetores": cat_s,
        "lat": v["lat"].round(5).tolist(), "lon": v["lon"].round(5).tolist(),
        "ano": v["Ano"].astype(int).tolist(),
        "uso": idx(v["Uso - Volta ao Centro"], usos),
        "bairro": idx(v["bairro"], cat_b),
        "subsetor": idx(v["Serc"].map(lambda s: nome_sub.get(s, s) if isinstance(s, str) else None), cat_s),
        "unidades": v["Unidades residenciais"].fillna(0).astype(int).tolist(),
        "area": v["Área construída"].round().astype(int).tolist(),
        "aprox": v["aprox"].tolist(),
    }
    arquivo = SAIDA / "cvcos.json"
    arquivo.write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{arquivo.relative_to(SITE)}: {arquivo.stat().st_size / 1e3:.0f} kB")


if __name__ == "__main__":
    main()
