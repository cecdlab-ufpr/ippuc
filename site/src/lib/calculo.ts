// Contas do painel, feitas no navegador sobre os vetores da base (mesmas regras do app.py em Dash).
// Uma passada pela base (~970 mil alvarás) calcula cartões, tabela da região, atividades e série anual.

import { ANO_FIM, ANO_INI, type Base } from './dados';

export type Indicador = 'aberturas' | 'fechamentos' | 'estoque';

export const INDICADORES: Record<Indicador, string> = {
  aberturas: 'Aberturas',
  fechamentos: 'Fechamentos',
  estoque: 'Estoque ativo',
};

export interface Filtros {
  periodo: [number, number];
  indicador: Indicador;
  secoes: string[];
  estrategicas: string[];
  atividades: string[];
  tiposLocal: string[];
  tiposNegocio: string[];
  soUip: boolean;
}

/** Nome do tipo de negócio na tela. */
export const nomeNegocio = (t: string) =>
  ({ EMPRESA: 'Empresa (CNPJ)', MEI: 'MEI', AUTONOMO: 'Autônomo' } as Record<string, string>)[t] ?? t.charAt(0) + t.slice(1).toLowerCase();

export const CIDADE_TODA = 'Curitiba (cidade toda)';
export const PADRAO_TIPOS_LOCAL = ['local', 'apoio']; // "remoto" fica de fora: não é atividade no endereço

export function filtrosPadrao(base: Base): Filtros {
  return {
    periodo: [ANO_INI, ANO_FIM],
    indicador: 'aberturas',
    secoes: [],
    estrategicas: [],
    atividades: [],
    tiposLocal: PADRAO_TIPOS_LOCAL,
    tiposNegocio: [...base.cat.tipoNegocio],
    soUip: false,
  };
}

/** Tabela 0/1 por código da categoria; null = sem recorte (todos passam, inclusive os vazios). */
function tabela(categorias: string[], escolhidos: string[], tamanho: number): Uint8Array | null {
  if (!escolhidos.length) return null;
  const t = new Uint8Array(tamanho);
  const set = new Set(escolhidos);
  categorias.forEach((c, i) => {
    if (set.has(c)) t[i] = 1;
  });
  return t;
}

/** Máscara dos filtros de categoria (sem período e indicador): 1 = o alvará entra. */
export function mascaraBase(base: Base, f: Filtros): Uint8Array {
  const tabs: [Uint8Array | Uint16Array, Uint8Array][] = [];
  const add = (col: Uint8Array | Uint16Array, cats: string[], esc: string[], tam: number) => {
    const t = tabela(cats, esc, tam);
    if (t) tabs.push([col, t]);
  };
  add(base.secao, base.cat.secao, f.secoes, 256);
  add(base.decreto, base.cat.decreto, f.estrategicas, 256);
  add(base.atividade, base.cat.atividade, f.atividades, 65536);
  // funcionamento e tipo de negócio sempre filtram (como no Dash: o valor padrão já é um recorte)
  tabs.push([base.tipoLocal, tabela(base.cat.tipoLocal, f.tiposLocal, 256) ?? new Uint8Array(256)]);
  tabs.push([base.tipoNegocio, tabela(base.cat.tipoNegocio, f.tiposNegocio, 256) ?? new Uint8Array(256)]);

  const m = new Uint8Array(base.n);
  const uip = f.soUip ? base.flag.uip : 0;
  const band = base.bandeiras;
  outer: for (let i = 0; i < base.n; i++) {
    if (uip && !(band[i] & uip)) continue;
    for (let k = 0; k < tabs.length; k++) if (!tabs[k][1][tabs[k][0][i]]) continue outer;
    m[i] = 1;
  }
  return m;
}

/** Alvarás do indicador (com os filtros) por local: cidade, SERC, cada bairro e cada subsetor. */
export interface Contagens {
  total: number;
  serc: number;
  porBairro: Uint32Array;
  porSubsetor: Uint32Array;
}

export function contarPorLocal(base: Base, m: Uint8Array, f: Filtros): Contagens {
  const ab = base.anoBase;
  const a = f.periodo[0] - ab, b = f.periodo[1] - ab;
  const emi = base.emissao, fec = base.fechamento, band = base.bandeiras, bai = base.bairro, sub = base.subsetor;
  const SERC = base.flag.serc, ATIVO = base.flag.ativo;
  const porBairro = new Uint32Array(256), porSubsetor = new Uint32Array(256);
  let total = 0, serc = 0;
  for (let i = 0; i < base.n; i++) {
    if (!m[i]) continue;
    const e = emi[i], fc = fec[i];
    let sel: boolean;
    if (f.indicador === 'aberturas') sel = e !== 0 && e >= a && e <= b;
    else if (f.indicador === 'fechamentos') sel = fc !== 0 && fc >= a && fc <= b;
    else sel = e !== 0 && e <= b && (fc !== 0 || (band[i] & ATIVO) !== 0) && (fc === 0 || fc > b);
    if (!sel) continue;
    total++;
    if (band[i] & SERC) serc++;
    porBairro[bai[i]]++;
    porSubsetor[sub[i]]++;
  }
  return { total, serc, porBairro, porSubsetor };
}

/** Valor de um local a partir das contagens (regional = soma dos seus bairros). */
export function valorDoLocal(base: Base, c: Contagens, regiao: string): number {
  if (regiao === CIDADE_TODA) return c.total;
  if (regiao === 'SERC') return c.serc;
  if (regiao === 'Restante da cidade') return c.total - c.serc;
  if (regiao.startsWith('SERC · ')) return c.porSubsetor[base.cat.subsetor.indexOf(regiao.slice(7))] ?? 0;
  if (regiao.startsWith('Bairro · ')) return c.porBairro[base.cat.bairro.indexOf(regiao.slice(9))] ?? 0;
  if (regiao.startsWith('Regional · ')) {
    const r = regiao.slice(11);
    return base.cat.bairro.reduce((s, b, i) => (base.regionalDoBairro[b] === r ? s + c.porBairro[i] : s), 0);
  }
  return 0;
}

/** Contagem de alvarás do indicador por célula, nos 3 níveis de grade de uma vez (cidade inteira). */
export function contarNiveis(base: Base, m: Uint8Array, f: Filtros): Uint32Array[] {
  const conts = base.grades.map((g) => new Uint32Array(g.nx * g.ny));
  const [c0, c1, c2] = conts;
  const [g0, g1, g2] = base.grades.map((g) => g.celula);
  const ab = base.anoBase;
  const a = f.periodo[0] - ab, b = f.periodo[1] - ab;
  const emi = base.emissao, fec = base.fechamento, band = base.bandeiras;
  const ATIVO = base.flag.ativo;
  for (let i = 0; i < base.n; i++) {
    if (!m[i]) continue;
    const e = emi[i], fc = fec[i];
    let sel: boolean;
    if (f.indicador === 'aberturas') sel = e !== 0 && e >= a && e <= b;
    else if (f.indicador === 'fechamentos') sel = fc !== 0 && fc >= a && fc <= b;
    else sel = e !== 0 && e <= b && (fc !== 0 || (band[i] & ATIVO) !== 0) && (fc === 0 || fc > b);
    if (sel) {
      c0[g0[i]]++;
      c1[g1[i]]++;
      c2[g2[i]]++;
    }
  }
  return conts;
}

export const fmt = (n: number) => Math.round(n).toLocaleString('pt-BR');
export const pct = (x: number | null | undefined) =>
  x == null || !isFinite(x) ? '–' : (x * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
