"""
Baixa a malha oficial de bairros, regionais e ruas de Curitiba (IPPUC, SIRGAS 2000 / UTM 22S)
e grava em aba3_mapa/geo/ como GeoJSON em lat/long, já simplificado para o mapa:
  - bairros.geojson          75 bairros, com o nome da regional de cada um
  - regionais.geojson        10 administrações regionais
  - ruas_principais.geojson  eixo das vias de hierarquia 1 a 3 (estruturais, arteriais, coletoras)
  - ruas_locais.geojson      eixo das demais ruas (hierarquia 4)

Fonte: https://ippuc.org.br/geodownloads/geo.htm (DIVISA_DE_BAIRROS, DIVISA_DE_REGIONAIS e EIXO_RUA).

Uso (na pasta do projeto; precisa dos pacotes pyshp e pyproj: pip install pyshp pyproj):
    python aba3_mapa/geo/baixar_malha_ippuc.py
Depois rode preparar_dados.py para atribuir bairro e regional a cada alvará.
"""

import io
import json
import sys
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
import shapefile  # pyshp
import shapely
import unicodedata
from shapely.geometry import mapping, shape

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from preparar_dados import utm22s_para_latlon  # noqa: E402

GEO = Path(__file__).resolve().parent
URL = "https://ippuc.org.br/geodownloads/SHAPES_SIRGAS/{}_SIRGAS.zip"
TOLERANCIA_M = 12  # simplificação do contorno, em metros (invisível na escala da cidade)

MINUSCULAS = {"de", "da", "do", "das", "dos", "e"}
SIGLAS = {"cic": "CIC", "xv": "XV"}


def nome_bonito(texto):
    """'CIDADE INDUSTRIAL DE CURITIBA' -> 'Cidade Industrial de Curitiba'."""
    palavras = str(texto).strip().lower().split()
    return " ".join(SIGLAS.get(p) or (p if (i and p in MINUSCULAS) else p.capitalize())
                    for i, p in enumerate(palavras))


def ordem_alfabetica(texto):
    """Ordena ignorando acentos ('Água Verde' junto do 'A')."""
    return unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode().lower()


def ler_shape(nome, codificacao="latin1"):
    pedido = urllib.request.Request(URL.format(nome), headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(pedido, timeout=300) as r:
        zf = zipfile.ZipFile(io.BytesIO(r.read()))
    arquivos = {Path(n).suffix.lower(): n for n in zf.namelist()}
    leitor = shapefile.Reader(
        shp=io.BytesIO(zf.read(arquivos[".shp"])), shx=io.BytesIO(zf.read(arquivos[".shx"])),
        dbf=io.BytesIO(zf.read(arquivos[".dbf"])), encoding=codificacao,
    )
    return [(rec.as_dict(), shape(shp.__geo_interface__)) for shp, rec in zip(leitor.shapes(), leitor.records())]


def para_latlon(geom):
    def conv(c):
        lat, lon = utm22s_para_latlon(c[:, 0], c[:, 1])
        return np.column_stack([lon, lat])
    return shapely.transform(geom, conv)


def gravar(nome_arquivo, feicoes):
    geoms = shapely.coverage_simplify([g for _, g in feicoes], TOLERANCIA_M)  # sem abrir frestas entre vizinhos
    saida = {"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": props,
         "geometry": mapping(shapely.set_precision(para_latlon(g), 1e-5))}
        for (props, _), g in zip(feicoes, geoms)
    ]}
    (GEO / nome_arquivo).write_text(json.dumps(saida, ensure_ascii=False), encoding="utf-8")
    print(f"  {nome_arquivo}: {len(feicoes)} polígonos, {(GEO / nome_arquivo).stat().st_size / 1024:.0f} KB")


def gravar_ruas():
    """Eixo de ruas juntado por hierarquia viária, em dois arquivos (principais e locais).

    Os trechos de cada hierarquia viram uma única linha múltipla (o MapLibre corta em blocos sozinho),
    simplificada em 3 m. Ficam de fora as vias oficiais ainda não implantadas.
    """
    grupos = {}
    for p, g in ler_shape("EIXO_RUA"):  # o .cpg diz UTF-8, mas os textos estão em Latin-1
        if "NÃO IMPLANTADA" in (p.get("STATUS") or "").upper():
            continue
        h = str(p.get("HIERARQUIA") or "").strip()
        h = int(h) if h.isdigit() else 4
        grupos.setdefault(max(h, 1), []).append(g)  # hierarquia 0 (3 trechos) junto com a 1
    for nome_arquivo, hierarquias in [("ruas_principais.geojson", (1, 2, 3)), ("ruas_locais.geojson", (4,))]:
        feicoes = []
        for h in hierarquias:
            linhas = shapely.line_merge(shapely.union_all(grupos.get(h, [])))
            linhas = shapely.simplify(linhas, 3)
            feicoes.append({"type": "Feature", "properties": {"h": h},
                            "geometry": mapping(shapely.set_precision(para_latlon(linhas), 1e-5))})
        (GEO / nome_arquivo).write_text(json.dumps({"type": "FeatureCollection", "features": feicoes}),
                                        encoding="utf-8")
        n = sum(len(grupos.get(h, [])) for h in hierarquias)
        print(f"  {nome_arquivo}: {n} trechos, {(GEO / nome_arquivo).stat().st_size / 1024:.0f} KB")


def main():
    print("Ruas...")
    gravar_ruas()

    print("Regionais...")
    regionais = [({"nome": nome_bonito(p["NOME"])}, g) for p, g in ler_shape("DIVISA_DE_REGIONAIS")]
    regionais.sort(key=lambda f: ordem_alfabetica(f[0]["nome"]))
    gravar("regionais.geojson", regionais)

    print("Bairros...")
    # a regional de cada bairro sai do cruzamento com os polígonos das regionais (o campo NM_REGIONA
    # do IPPUC tem um bairro dividido entre duas regionais): vale a de maior área em comum
    bairros = []
    for p, g in ler_shape("DIVISA_DE_BAIRROS"):
        regional = max(regionais, key=lambda r: g.intersection(r[1]).area)[0]["nome"]
        bairros.append(({"nome": nome_bonito(p["NOME"]), "regional": regional}, g))
    bairros.sort(key=lambda f: ordem_alfabetica(f[0]["nome"]))
    gravar("bairros.geojson", bairros)


if __name__ == "__main__":
    main()
