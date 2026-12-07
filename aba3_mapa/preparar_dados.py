"""
Preparação dos dados para a Aba 3 (Mapa interativo) do Painel Curitiba de Volta ao Centro.

Lê as bases tratadas em 03_tratados/ e gera arquivos leves em aba3_mapa/dados/:
  - alvaras_mapa.parquet    alvarás comerciais com coordenadas, flag SERC, CNAE, UIP e bairro
  - uips.parquet            lotes do SERC marcados como UIP (com lat/long)
  - serc_perimetro.geojson  perímetro oficial do SERC (shape serc_limites do IPPUC)
  - subsetores_serc.geojson perímetro oficial de cada subsetor do SERC (shape serc_subsetores)
  - bairros.geojson, regionais.geojson, ruas_*.geojson  malha oficial do IPPUC (cópia de geo/)

Uso (na pasta do projeto; precisa do pacote pyshp: pip install pyshp):
    python aba3_mapa/preparar_dados.py

Perímetros do SERC: lidos de 05_shapes.zip, na raiz do projeto (shapes do IPPUC em SIRGAS 2000 / UTM 22S,
cada um num zip dentro do zip). Bairros e regionais: a malha vem de aba3_mapa/geo/ (gerada por
geo/baixar_malha_ippuc.py, a partir dos shapefiles do IPPUC). Cada alvará recebe o bairro e a regional em que cai.
"""

import io
import json
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd
import shapely
from shapely.geometry import mapping, shape

RAIZ = Path(__file__).resolve().parent.parent
TRATADOS = RAIZ / "03_tratados"
DICIONARIO = RAIZ / "dicionario_de_dados"
SAIDA = Path(__file__).resolve().parent / "dados"
GEO = Path(__file__).resolve().parent / "geo"
SHAPES_SERC = RAIZ / "05_shapes.zip"

ANO_INI, ANO_FIM = 2015, 2025

# Seções da CNAE 2.0
SECOES_CNAE = {
    "A": "Agropecuária, pesca e aquicultura",
    "B": "Indústrias extrativas",
    "C": "Indústrias de transformação",
    "D": "Eletricidade e gás",
    "E": "Água, esgoto e resíduos",
    "F": "Construção",
    "G": "Comércio e reparação de veículos",
    "H": "Transporte, armazenagem e correio",
    "I": "Alojamento e alimentação",
    "J": "Informação e comunicação",
    "K": "Atividades financeiras e seguros",
    "L": "Atividades imobiliárias",
    "M": "Atividades profissionais, científicas e técnicas",
    "N": "Atividades administrativas e serviços complementares",
    "O": "Administração pública",
    "P": "Educação",
    "Q": "Saúde humana e serviços sociais",
    "R": "Artes, cultura, esporte e recreação",
    "S": "Outras atividades de serviços",
    "T": "Serviços domésticos",
    "U": "Organismos internacionais",
}
NAO_CLASSIFICADO = "Não classificado (código antigo)"


def utm22s_para_latlon(x, y):
    """Converte UTM zona 22S (SIRGAS 2000 / GRS80) para latitude/longitude em graus."""
    a, f, k0 = 6378137.0, 1 / 298.257222101, 0.9996
    e2 = f * (2 - f)
    ep2 = e2 / (1 - e2)
    x = np.asarray(x, dtype=float) - 500000.0
    y = np.asarray(y, dtype=float) - 10000000.0  # hemisfério sul
    lon0 = np.radians(-51.0)

    m = y / k0
    mu = m / (a * (1 - e2 / 4 - 3 * e2**2 / 64 - 5 * e2**3 / 256))
    e1 = (1 - np.sqrt(1 - e2)) / (1 + np.sqrt(1 - e2))
    phi1 = (
        mu
        + (3 * e1 / 2 - 27 * e1**3 / 32) * np.sin(2 * mu)
        + (21 * e1**2 / 16 - 55 * e1**4 / 32) * np.sin(4 * mu)
        + (151 * e1**3 / 96) * np.sin(6 * mu)
        + (1097 * e1**4 / 512) * np.sin(8 * mu)
    )
    n1 = a / np.sqrt(1 - e2 * np.sin(phi1) ** 2)
    t1 = np.tan(phi1) ** 2
    c1 = ep2 * np.cos(phi1) ** 2
    r1 = a * (1 - e2) / (1 - e2 * np.sin(phi1) ** 2) ** 1.5
    d = x / (n1 * k0)

    lat = phi1 - (n1 * np.tan(phi1) / r1) * (
        d**2 / 2
        - (5 + 3 * t1 + 10 * c1 - 4 * c1**2 - 9 * ep2) * d**4 / 24
        + (61 + 90 * t1 + 298 * c1 + 45 * t1**2 - 252 * ep2 - 3 * c1**2) * d**6 / 720
    )
    lon = lon0 + (
        d
        - (1 + 2 * t1 + c1) * d**3 / 6
        + (5 - 2 * c1 + 28 * t1 - 3 * c1**2 + 8 * ep2 + 24 * t1**2) * d**5 / 120
    ) / np.cos(phi1)
    return np.degrees(lat), np.degrees(lon)


def normalizar_if(serie):
    """Indicação fiscal como texto de 8 dígitos (ou NA)."""
    s = pd.to_numeric(serie, errors="coerce").astype("Int64").astype("string")
    return s.str.zfill(8)


def carregar_alvaras():
    colunas = [
        "OBJECTID", "situacao_ac_simplificada", "tipo_negocio_simplificado",
        "cod_ativ_principal_rev", "num_indicacao_fiscal", "ano_emissao_ac",
        "ano_fechamento_ac", "latitude", "longitude", "tipo",
    ]
    cidade = pd.read_csv(
        TRATADOS / "alvaras_comerciais_curitiba_limpo_20260923.csv",
        sep=";", usecols=colunas, dtype=str, low_memory=False,
    )
    serc_ids = pd.read_csv(
        TRATADOS / "alvaras_comerciais_serc_limpo_20260923.csv",
        sep=";", usecols=["OBJECTID"], dtype=str,
    )["OBJECTID"]

    df = pd.DataFrame({
        "objectid": pd.to_numeric(cidade["OBJECTID"]).astype("int64"),
        "serc": cidade["OBJECTID"].isin(set(serc_ids)),
        "lat": pd.to_numeric(cidade["latitude"], errors="coerce"),
        "lon": pd.to_numeric(cidade["longitude"], errors="coerce"),
        "ano_emissao": pd.to_numeric(cidade["ano_emissao_ac"], errors="coerce").astype("Int16"),
        "ano_fechamento": pd.to_numeric(cidade["ano_fechamento_ac"], errors="coerce").astype("Int16"),
        "ativo": cidade["situacao_ac_simplificada"].str.startswith("ATIVO"),
        "tipo_negocio": cidade["tipo_negocio_simplificado"],
        "tipo_local": cidade["tipo"].fillna("sem info"),
        "cnae": cidade["cod_ativ_principal_rev"].str.strip(),
        "indicacao_fiscal": normalizar_if(cidade["num_indicacao_fiscal"]),
    })

    # Mantém só quem tem coordenada e esteve vigente em algum momento de 2015-2025
    # (emitido até 2025 e não fechado antes de 2015) -> permite aberturas, fechamentos e estoque.
    vigente = (df["ano_emissao"] <= ANO_FIM) & (
        df["ano_fechamento"].isna() | (df["ano_fechamento"] >= ANO_INI)
    )
    df = df[df["lat"].notna() & df["lon"].notna() & vigente.fillna(False)].copy()
    return df


def juntar_cnae(df):
    cnae = pd.read_csv(DICIONARIO / "CNAE_Detalhado_Completo_semvazio.csv", dtype=str)
    cnae = cnae.rename(columns={
        "Código Atividade Revisado": "cnae",
        "Denominação": "atividade",
        "Setor": "setor",
        "Decreto 420 Ctba. De volta ao Centro Corrigido": "decreto_420",
    })[["cnae", "atividade", "setor", "decreto_420"]].drop_duplicates("cnae")
    df = df.merge(cnae, on="cnae", how="left")

    letra = df["cnae"].str[0]
    df["secao"] = letra.map(SECOES_CNAE)
    df.loc[df["atividade"].isna(), "secao"] = NAO_CLASSIFICADO
    df["secao"] = df["secao"].fillna(NAO_CLASSIFICADO)
    df["atividade"] = df["atividade"].fillna(NAO_CLASSIFICADO)
    df["setor"] = df["setor"].fillna(NAO_CLASSIFICADO)
    df["decreto_420"] = df["decreto_420"].fillna("Não estratégica")
    return df


def carregar_lotes():
    lotes = pd.read_excel(TRATADOS / "Lotes Serc 260923.xlsx")
    lat, lon = utm22s_para_latlon(lotes["Coord X"], lotes["Coord Y"])
    return pd.DataFrame({
        "indicacao_fiscal": normalizar_if(lotes["IF"]),
        "x": lotes["Coord X"], "y": lotes["Coord Y"],
        "lat": lat, "lon": lon,
        "bairro_lote": lotes["Bairro"],
        "subsetor": lotes["Subsetor"],
        "subsetor_sigla": lotes["Subsetor sigla"],
        "uip": lotes["UIP"].notna(),
        "logradouro": lotes["Logradouro"],
        "numero": lotes["Número"],
    })


def utm_para_latlon(geom):
    def conv(coords):
        lat, lon = utm22s_para_latlon(coords[:, 0], coords[:, 1])
        return np.column_stack([lon, lat])
    return shapely.transform(geom, conv)


def ler_shape_serc(nome):
    """Lê um shapefile de 05_shapes.zip (cada shape vem num zip próprio dentro do zip).

    Devolve [(atributos, geometria em UTM 22S)]. Os textos dos shapes do SERC estão em UTF-8.
    """
    import shapefile  # pyshp

    with zipfile.ZipFile(SHAPES_SERC) as externo:
        interno = next(n for n in externo.namelist() if Path(n).name == f"{nome}.zip")
        zf = zipfile.ZipFile(io.BytesIO(externo.read(interno)))
    arquivos = {Path(n).suffix.lower(): n for n in zf.namelist()}
    leitor = shapefile.Reader(
        shp=io.BytesIO(zf.read(arquivos[".shp"])), shx=io.BytesIO(zf.read(arquivos[".shx"])),
        dbf=io.BytesIO(zf.read(arquivos[".dbf"])), encoding="utf-8",
    )
    return [(rec.as_dict(), shape(shp.__geo_interface__)) for shp, rec in zip(leitor.shapes(), leitor.records())]


def feicao(props, geom_utm):
    # 1 m de simplificação não aparece no mapa e tira os vértices repetidos do desenho original
    geom = shapely.set_precision(utm_para_latlon(shapely.simplify(geom_utm, 1)), 1e-6)
    return {"type": "Feature", "properties": props, "geometry": mapping(geom)}


def perimetro_serc():
    """Perímetro oficial do SERC (shape serc_limites do IPPUC)."""
    (_, limite), = ler_shape_serc("serc_limites")
    return limite, {"type": "FeatureCollection", "features": [
        feicao({"nome": "SERC", "obs": "Perímetro oficial (IPPUC, serc_limites)"}, limite)
    ]}


def perimetro_subsetores():
    """Perímetro oficial de cada subsetor do SERC (shape serc_subsetores do IPPUC).

    O shape tem 9 polígonos para 7 subsetores (ST-01 e ST-02 vêm em duas partes cada): as partes
    do mesmo subsetor são juntadas num polígono múltiplo.
    """
    partes, siglas = {}, {}
    for props, geom in ler_shape_serc("serc_subsetores"):
        partes.setdefault(props["subsetor"], []).append(geom)
        siglas[props["subsetor"]] = props["subsetor_s"]
    return {"type": "FeatureCollection", "features": [
        feicao({"nome": nome, "sigla": siglas[nome]}, shapely.union_all(partes[nome]))
        for nome in sorted(partes)
    ]}


def atribuir_bairros(df):
    """Bairro e regional de cada alvará, pela malha oficial do IPPUC (geo/bairros.geojson)."""
    arquivo = GEO / "bairros.geojson"
    df["bairro"] = pd.NA
    df["regional"] = pd.NA
    if not arquivo.exists():
        print("  (sem geo/bairros.geojson: rode geo/baixar_malha_ippuc.py; 'bairro' ficará vazio)")
        return df

    geo = json.loads(arquivo.read_text(encoding="utf-8"))
    lon, lat = df["lon"].to_numpy(), df["lat"].to_numpy()
    for feat in geo["features"]:
        dentro = shapely.contains_xy(shape(feat["geometry"]), lon, lat) & df["bairro"].isna().to_numpy()
        df.loc[dentro, "bairro"] = feat["properties"]["nome"]
        df.loc[dentro, "regional"] = feat["properties"]["regional"]
    print(f"  bairros atribuídos a {df['bairro'].notna().mean():.1%} dos alvarás")
    return df


def main():
    SAIDA.mkdir(exist_ok=True)

    print("Lendo alvarás comerciais...")
    df = carregar_alvaras()
    print(f"  {len(df):,} alvarás com coordenada vigentes em {ANO_INI}-{ANO_FIM}")

    print("Juntando CNAE...")
    df = juntar_cnae(df)

    print("Lendo lotes do SERC...")
    lotes = carregar_lotes()
    df = df.merge(
        lotes[["indicacao_fiscal", "uip", "subsetor"]].drop_duplicates("indicacao_fiscal"),
        on="indicacao_fiscal", how="left",
    )
    df["uip"] = df["uip"].eq(True)

    print("Bairros e regionais...")
    df = atribuir_bairros(df)

    df.to_parquet(SAIDA / "alvaras_mapa.parquet", index=False)
    lotes[lotes["uip"]].drop(columns=["x", "y", "subsetor_sigla"]).to_parquet(SAIDA / "uips.parquet", index=False)

    print("Perímetros do SERC e dos subsetores (shapes oficiais do IPPUC)...")
    limite, serc = perimetro_serc()
    subsetores = perimetro_subsetores()
    (SAIDA / "serc_perimetro.geojson").write_text(json.dumps(serc), encoding="utf-8")
    (SAIDA / "subsetores_serc.geojson").write_text(json.dumps(subsetores, ensure_ascii=False), encoding="utf-8")
    # conferências: subsetores com o mesmo nome da planilha de lotes e alvarás do SERC dentro do perímetro
    sem_par = set(lotes["subsetor"].dropna()) ^ {f["properties"]["nome"] for f in subsetores["features"]}
    if sem_par:
        print(f"  ATENÇÃO: subsetores sem correspondência entre a planilha de lotes e o shape: {sem_par}")
    poligono = shape(serc["features"][0]["geometry"])
    s = df[df["serc"]]
    print(f"  {shapely.contains_xy(poligono, s['lon'], s['lat']).mean():.1%} dos alvarás do SERC "
          f"caem dentro do perímetro oficial ({limite.area / 1e6:.2f} km²)")
    for nome in ["bairros.geojson", "regionais.geojson", "ruas_principais.geojson", "ruas_locais.geojson"]:
        if (GEO / nome).exists():
            (SAIDA / nome).write_bytes((GEO / nome).read_bytes())

    print(f"Pronto. Arquivos em {SAIDA}")
    print(df.groupby("serc").size().rename("alvarás").to_string())


if __name__ == "__main__":
    main()
