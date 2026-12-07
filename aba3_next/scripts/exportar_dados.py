"""
Exporta os dados da Aba 3 (mapa dos alvarás) para o site estático em aba3_next/public/dados/.

Lê o que o aba3_mapa/preparar_dados.py já gerou em aba3_mapa/dados/ e grava:
  - alvaras.bin.gz   uma coluna atrás da outra (vetores tipados), comprimida em gzip
  - alvaras.json     cabeçalho: número de linhas, posição de cada coluna, categorias e extensão das coordenadas
  - uips.json        lotes UIP do SERC (lat, lon, endereço)
  - *.geojson        malha do IPPUC e perímetros do SERC (cópia)

O navegador baixa o .bin.gz uma vez, descompacta e faz todas as contas (filtros, cartões, gráficos e
mapa de calor). Não há servidor: o site pode ficar em qualquer hospedagem de arquivos (GitHub Pages).

Uso (na pasta do projeto, depois de preparar_dados.py):
    python aba3_next/scripts/exportar_dados.py
"""

import gzip
import json
import shutil
from pathlib import Path

import numpy as np
import pandas as pd

AQUI = Path(__file__).resolve().parent.parent
ORIGEM = AQUI.parent / "aba3_mapa" / "dados"
SAIDA = AQUI / "public" / "dados"

# anos em 1 byte: 0 = sem data; 1900 -> 1 ... 2154 -> 255 (datas depois disso viram 255, que segue
# "depois de 2025" para todas as contas do painel)
ANO_BASE = 1899
VAZIO_U8 = 255
VAZIO_U16 = 65535

# as ruas não vão como GeoJSON: scripts/cortar_ruas.py as corta em pedaços vetoriais (public/tiles/ruas)
GEOJSON = ["bairros", "regionais", "serc_perimetro", "subsetores_serc"]


def codigos(serie, ordem=None):
    """Códigos inteiros de uma coluna de texto + lista das categorias (vazio vira -1)."""
    cats = ordem if ordem is not None else sorted(serie.dropna().unique())
    cod = pd.Categorical(serie, categories=cats).codes
    return cod, list(cats)


def main():
    SAIDA.mkdir(parents=True, exist_ok=True)
    df = pd.read_parquet(ORIGEM / "alvaras_mapa.parquet")
    # linhas ordenadas por posição: vizinhos no arquivo ficam perto no mapa e o gzip comprime bem melhor
    df = df.sort_values(["lat", "lon"], ignore_index=True)
    n = len(df)

    lat, lon = df["lat"].to_numpy(), df["lon"].to_numpy()
    ext = {"lat0": float(lat.min()), "lat1": float(lat.max()), "lon0": float(lon.min()), "lon1": float(lon.max())}
    q_lat = np.round((lat - ext["lat0"]) / (ext["lat1"] - ext["lat0"]) * 65535).astype(np.uint16)
    q_lon = np.round((lon - ext["lon0"]) / (ext["lon1"] - ext["lon0"]) * 65535).astype(np.uint16)

    def ano(col):
        v = df[col].astype("float").to_numpy()
        return np.where(np.isnan(v), 0, np.clip(v - ANO_BASE, 1, 255)).astype(np.uint8)

    categorias, colunas_cat = {}, {}
    for col in ["atividade", "secao", "decreto_420", "tipo_local", "tipo_negocio", "bairro", "subsetor"]:
        cod, cats = codigos(df[col])
        vazio = VAZIO_U16 if len(cats) > 254 else VAZIO_U8
        tipo = np.uint16 if len(cats) > 254 else np.uint8
        colunas_cat[col] = np.where(cod < 0, vazio, cod).astype(tipo)
        categorias[col] = cats

    bandeiras = (df["serc"].to_numpy().astype(np.uint8)
                 | (df["ativo"].fillna(False).to_numpy().astype(np.uint8) << 1)
                 | (df["uip"].to_numpy().astype(np.uint8) << 2))

    # colunas de 2 bytes primeiro, para ficarem alinhadas (Uint16Array exige posição par)
    colunas = {"lat": q_lat, "lon": q_lon, "atividade": colunas_cat.pop("atividade"),
               "emissao": ano("ano_emissao"), "fechamento": ano("ano_fechamento"), "bandeiras": bandeiras,
               **colunas_cat}
    pos, partes, cabecalho_colunas = 0, [], {}
    for nome, vetor in colunas.items():
        assert len(vetor) == n
        bruto = np.ascontiguousarray(vetor).tobytes()
        cabecalho_colunas[nome] = {"pos": pos, "tipo": "u16" if vetor.dtype == np.uint16 else "u8"}
        partes.append(bruto)
        pos += len(bruto)
    dados = b"".join(partes)
    (SAIDA / "alvaras.bin.gz").write_bytes(gzip.compress(dados, 9))

    # regional de cada bairro e atividades de cada seção (para as listas dos filtros)
    regional_do_bairro = df.dropna(subset=["bairro"]).groupby("bairro")["regional"].first().to_dict()
    atividades_por_secao = {s: sorted(g.dropna().unique()) for s, g in df.groupby("secao")["atividade"]}

    cabecalho = {
        "n": n, "bytes": len(dados), "colunas": cabecalho_colunas, "extensao": ext,
        "ano_base": ANO_BASE, "vazio_u8": VAZIO_U8, "vazio_u16": VAZIO_U16,
        "bandeiras": {"serc": 1, "ativo": 2, "uip": 4},
        "categorias": categorias,
        "regional_do_bairro": regional_do_bairro,
        "atividades_por_secao": atividades_por_secao,
    }
    (SAIDA / "alvaras.json").write_text(json.dumps(cabecalho, ensure_ascii=False), encoding="utf-8")

    uips = pd.read_parquet(ORIGEM / "uips.parquet")
    (SAIDA / "uips.json").write_text(json.dumps([
        [round(la, 6), round(lo, 6), f"{lg}, {int(nu) if pd.notna(nu) else 's/n'}"]
        for la, lo, lg, nu in zip(uips["lat"], uips["lon"], uips["logradouro"], uips["numero"])
    ], ensure_ascii=False), encoding="utf-8")

    for nome in GEOJSON:
        shutil.copyfile(ORIGEM / f"{nome}.geojson", SAIDA / f"{nome}.geojson")

    tam = (SAIDA / "alvaras.bin.gz").stat().st_size
    print(f"{n:,} alvarás · {len(dados) / 1e6:.1f} MB descompactados · {tam / 1e6:.1f} MB em alvaras.bin.gz")


if __name__ == "__main__":
    main()
