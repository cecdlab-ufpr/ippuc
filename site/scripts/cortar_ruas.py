"""
Corta o eixo de ruas do IPPUC em "tiles" vetoriais (pedaços de mapa prontos para cada zoom), como os
mapas da internet. O MapLibre só baixa os pedaços da área visível e desenha na hora, sem recortar
o arquivo inteiro de ruas a cada arraste (com GeoJSON, as ruas locais levavam ~0,6 s para aparecer).

Lê aba3_mapa/dados/ruas_principais.geojson e ruas_locais.geojson e grava
aba3_next/public/tiles/ruas/{z}/{x}/{y}.pbf, com duas camadas:
  - "principais"  vias de hierarquia 1 a 3 (propriedade h), zoom 9 a 14
  - "locais"      demais vias, zoom 12 a 14 (o mapa só mostra a partir de 12,5)
Acima do zoom 14 o MapLibre amplia os pedaços do 14 (as ruas já vêm simplificadas em 3 m).

Uso (na pasta do projeto; precisa de: pip install mapbox-vector-tile mercantile):
    python aba3_next/scripts/cortar_ruas.py
"""

import json
import math
import shutil
from pathlib import Path

import mapbox_vector_tile
import mercantile
import numpy as np
import shapely
from shapely.geometry import shape

AQUI = Path(__file__).resolve().parent.parent
ORIGEM = AQUI.parent / "aba3_mapa" / "dados"
SAIDA = AQUI / "public" / "tiles" / "ruas"

ZOOM_MIN, ZOOM_MAX, ZOOM_LOCAIS = 9, 14, 12
EXTENSAO = 4096  # resolução interna de cada pedaço
FOLGA = 64 / EXTENSAO  # sobra em volta de cada pedaço, para as linhas não cortarem na emenda
R = 6378137.0


def para_mercator(geom):
    """lon/lat (graus) -> Web Mercator (metros)."""
    def conv(c):
        x = np.radians(c[:, 0]) * R
        y = np.log(np.tan(np.pi / 4 + np.radians(c[:, 1]) / 2)) * R
        return np.column_stack([x, y])
    return shapely.transform(geom, conv)


def ler(nome):
    geo = json.loads((ORIGEM / f"{nome}.geojson").read_text(encoding="utf-8"))
    return [(f["properties"].get("h", 4), para_mercator(shape(f["geometry"]))) for f in geo["features"]]


def main():
    camadas = {"principais": ler("ruas_principais"), "locais": ler("ruas_locais")}
    todas = shapely.union_all([g for lista in camadas.values() for _, g in lista])
    o, s, l, n = todas.bounds
    lon0, lat0 = math.degrees(o / R), math.degrees(2 * math.atan(math.exp(s / R)) - math.pi / 2)
    lon1, lat1 = math.degrees(l / R), math.degrees(2 * math.atan(math.exp(n / R)) - math.pi / 2)

    if SAIDA.exists():
        shutil.rmtree(SAIDA)
    total, bytes_ = 0, 0
    for z in range(ZOOM_MIN, ZOOM_MAX + 1):
        tam = 2 * math.pi * R / 2**z  # lado do pedaço em metros
        tol = tam / EXTENSAO  # 1 unidade interna: menos que isso não aparece
        simples = {
            nome: [(h, shapely.simplify(g, tol)) for h, g in lista]
            for nome, lista in camadas.items() if nome == "principais" or z >= ZOOM_LOCAIS
        }
        for t in mercantile.tiles(lon0, lat0, lon1, lat1, z):
            b = mercantile.xy_bounds(t)
            f = (b.right - b.left) * FOLGA
            layers = []
            for nome, lista in simples.items():
                feicoes = []
                for h, g in lista:
                    parte = shapely.clip_by_rect(g, b.left - f, b.bottom - f, b.right + f, b.top + f)
                    if not parte.is_empty:
                        feicoes.append({"geometry": parte, "properties": {"h": int(h)}})
                if feicoes:
                    layers.append({"name": nome, "features": feicoes})
            if not layers:
                continue
            dados = mapbox_vector_tile.encode(layers, default_options={
                "quantize_bounds": (b.left, b.bottom, b.right, b.top), "extents": EXTENSAO})
            arq = SAIDA / str(z) / str(t.x) / f"{t.y}.pbf"
            arq.parent.mkdir(parents=True, exist_ok=True)
            arq.write_bytes(dados)
            total += 1
            bytes_ += len(dados)
        print(f"  zoom {z}: pronto")
    print(f"{total} pedaços, {bytes_ / 1e6:.1f} MB em {SAIDA}")


if __name__ == "__main__":
    main()
