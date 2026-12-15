// Carrega a base de alvarás exportada por scripts/exportar_dados.py (alvaras.json + alvaras.bin.gz)
// e a deixa em vetores tipados, prontos para as contas do painel.

import type { FeatureCollection, Geometry } from 'geojson';

export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || '';
/** Endereço do código desta cópia do site (rodapé e nota técnica). */
export const REPOSITORIO = process.env.NEXT_PUBLIC_REPOSITORIO || 'https://github.com/fujimoto01/curitiba-centro';
export const url = (arquivo: string) => `${BASE_PATH}/dados/${arquivo}`;

export const ANO_INI = 2015;
export const ANO_FIM = 2025;

// Detalhe do mapa conforme o tamanho da área visível (maior lado do retângulo, em graus), igual ao Dash:
// até · passo da grade do calor em graus · raio mínimo do calor em px
export const NIVEIS = [
  { ate: 0.06, passo: 0.0004, raio: 18 }, // SERC, subsetores e bairros
  { ate: 0.15, passo: 0.001, raio: 11 }, // regionais e bairros grandes
  { ate: Infinity, passo: 0.002, raio: 7 }, // cidade inteira
];

export interface Grade {
  passo: number;
  ix0: number; // índice da primeira coluna (lon / passo arredondado)
  iy0: number;
  nx: number;
  ny: number;
  celula: Uint32Array; // célula de cada alvará
}

interface Cabecalho {
  n: number;
  bytes: number;
  colunas: Record<string, { pos: number; tipo: 'u8' | 'u16' }>;
  extensao: { lat0: number; lat1: number; lon0: number; lon1: number };
  ano_base: number;
  vazio_u8: number;
  vazio_u16: number;
  bandeiras: { serc: number; ativo: number; uip: number };
  categorias: Record<string, string[]>;
  regional_do_bairro: Record<string, string>;
  atividades_por_secao: Record<string, string[]>;
}

export interface Base {
  n: number;
  lat: Float32Array;
  lon: Float32Array;
  atividade: Uint16Array;
  emissao: Uint8Array; // ano - ano_base; 0 = sem data
  fechamento: Uint8Array;
  bandeiras: Uint8Array;
  secao: Uint8Array;
  decreto: Uint8Array;
  tipoLocal: Uint8Array;
  tipoNegocio: Uint8Array;
  bairro: Uint8Array;
  subsetor: Uint8Array;
  regional: Uint8Array; // derivada do bairro
  anoBase: number;
  vazioU8: number;
  vazioU16: number;
  flag: { serc: number; ativo: number; uip: number };
  cat: {
    atividade: string[];
    secao: string[];
    decreto: string[];
    tipoLocal: string[];
    tipoNegocio: string[];
    bairro: string[];
    subsetor: string[];
    regional: string[];
  };
  regionalDoBairro: Record<string, string>;
  atividadesPorSecao: Record<string, string[]>;
  grades: Grade[]; // uma por nível de NIVEIS
}

export type Geo = FeatureCollection<Geometry, { nome: string; regional?: string; sigla?: string }>;

export interface Malha {
  bairros: Geo;
  regionais: Geo;
  serc: Geo;
  subsetores: Geo;
  uips: [number, number, string][];
}

/** Baixa um arquivo mostrando o progresso (bytes recebidos). */
async function baixar(caminho: string, progresso?: (recebido: number) => void): Promise<Uint8Array> {
  const r = await fetch(url(caminho));
  if (!r.ok || !r.body) throw new Error(`Não foi possível baixar ${caminho} (${r.status})`);
  const leitor = r.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    partes.push(value);
    total += value.length;
    progresso?.(total);
  }
  const saida = new Uint8Array(total);
  let pos = 0;
  for (const p of partes) {
    saida.set(p, pos);
    pos += p.length;
  }
  return saida;
}

async function descompactar(dados: Uint8Array): Promise<ArrayBuffer> {
  const fluxo = new Blob([dados as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(fluxo).arrayBuffer();
}

function montarGrade(lat: Float32Array, lon: Float32Array, passo: number): Grade {
  let la0 = Infinity, la1 = -Infinity, lo0 = Infinity, lo1 = -Infinity;
  for (let i = 0; i < lat.length; i++) {
    if (lat[i] < la0) la0 = lat[i];
    if (lat[i] > la1) la1 = lat[i];
    if (lon[i] < lo0) lo0 = lon[i];
    if (lon[i] > lo1) lo1 = lon[i];
  }
  const ix0 = Math.round(lo0 / passo), iy0 = Math.round(la0 / passo);
  const nx = Math.round(lo1 / passo) - ix0 + 1, ny = Math.round(la1 / passo) - iy0 + 1;
  const celula = new Uint32Array(lat.length);
  for (let i = 0; i < lat.length; i++) {
    celula[i] = (Math.round(lat[i] / passo) - iy0) * nx + (Math.round(lon[i] / passo) - ix0);
  }
  return { passo, ix0, iy0, nx, ny, celula };
}

export async function carregarBase(progresso?: (recebido: number, total: number) => void): Promise<Base> {
  const cab: Cabecalho = await fetch(url('alvaras.json')).then((r) => r.json());
  // tamanho aproximado do arquivo comprimido, só para a barra de progresso
  const comprimido = await baixar('alvaras.bin.gz', (r) => progresso?.(r, 0));
  const buf = await descompactar(comprimido);
  if (buf.byteLength !== cab.bytes) throw new Error('Arquivo de dados incompleto');

  const col = (nome: string) => {
    const c = cab.colunas[nome];
    return c.tipo === 'u16' ? new Uint16Array(buf, c.pos, cab.n) : new Uint8Array(buf, c.pos, cab.n);
  };
  const { lat0, lat1, lon0, lon1 } = cab.extensao;
  const qLat = col('lat') as Uint16Array, qLon = col('lon') as Uint16Array;
  const lat = new Float32Array(cab.n), lon = new Float32Array(cab.n);
  const fLat = (lat1 - lat0) / 65535, fLon = (lon1 - lon0) / 65535;
  for (let i = 0; i < cab.n; i++) {
    lat[i] = lat0 + qLat[i] * fLat;
    lon[i] = lon0 + qLon[i] * fLon;
  }

  const bairros = cab.categorias.bairro;
  const regionais = [...new Set(Object.values(cab.regional_do_bairro))].sort((a, b) => a.localeCompare(b, 'pt'));
  const regionalDoCodigo = bairros.map((b) => regionais.indexOf(cab.regional_do_bairro[b]));
  const bairro = col('bairro') as Uint8Array;
  const regional = new Uint8Array(cab.n);
  for (let i = 0; i < cab.n; i++) regional[i] = bairro[i] === cab.vazio_u8 ? cab.vazio_u8 : regionalDoCodigo[bairro[i]];

  return {
    n: cab.n,
    lat,
    lon,
    atividade: col('atividade') as Uint16Array,
    emissao: col('emissao') as Uint8Array,
    fechamento: col('fechamento') as Uint8Array,
    bandeiras: col('bandeiras') as Uint8Array,
    secao: col('secao') as Uint8Array,
    decreto: col('decreto_420') as Uint8Array,
    tipoLocal: col('tipo_local') as Uint8Array,
    tipoNegocio: col('tipo_negocio') as Uint8Array,
    bairro,
    subsetor: col('subsetor') as Uint8Array,
    regional,
    anoBase: cab.ano_base,
    vazioU8: cab.vazio_u8,
    vazioU16: cab.vazio_u16,
    flag: cab.bandeiras,
    cat: {
      atividade: cab.categorias.atividade,
      secao: cab.categorias.secao,
      decreto: cab.categorias.decreto_420,
      tipoLocal: cab.categorias.tipo_local,
      tipoNegocio: cab.categorias.tipo_negocio,
      bairro: bairros,
      subsetor: cab.categorias.subsetor,
      regional: regionais,
    },
    regionalDoBairro: cab.regional_do_bairro,
    atividadesPorSecao: cab.atividades_por_secao,
    grades: NIVEIS.map((nv) => montarGrade(lat, lon, nv.passo)),
  };
}

export async function carregarMalha(): Promise<Malha> {
  const json = (a: string) => fetch(url(a)).then((r) => r.json());
  const [bairros, regionais, serc, subsetores, uips] = await Promise.all([
    json('bairros.geojson'),
    json('regionais.geojson'),
    json('serc_perimetro.geojson'),
    json('subsetores_serc.geojson'),
    json('uips.json'),
  ]);
  return { bairros, regionais, serc, subsetores, uips };
}
