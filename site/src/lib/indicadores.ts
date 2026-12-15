// Aba 2: indicadores econômicos. As mesmas regras do painel original
// (aba2_indicadores_economicos/3_Scripts/3_3_dashboard/app.py), em TypeScript:
//   contagem: soma os pedaços de mês do período;
//   razão e sobrevivência: soma numeradores e denominadores e divide no fim (nunca soma porcentagens);
//   permanência: o ponto da curva do marco escolhido no último dia do período.
// Datas são textos "AAAA-MM-DD" e meses "AAAA-MM": comparar os textos compara as datas.

import { CORES_AREA } from './cores';
import { decodificar, type TabelaCompacta } from './tabelas';

export type Tipo = 'contagem' | 'razao' | 'sobrevivencia' | 'permanencia';
const PORCENTAGEM: Tipo[] = ['razao', 'sobrevivencia'];

export interface Valor {
  indicador: string; linha: string; area: string; marco: string | null;
  primeiro_dia: string; ultimo_dia: string; numerador: number | null; denominador: number | null; deixados_de_fora: number | null;
  mes: string; parte: string; completo_nos_dados: boolean;
}
export interface Marco { id: string; nome: string; data: string; principal: boolean }
export interface Indicador { nome: string; formula: string | null; tipo: Tipo; areas: string[]; linhas: [string, string][]; notas: string[] }
export interface Periodo { atalho: string | null; nome: string; p0: string; p1: string | null; disponivel: boolean; observacao: string | null; mesDe: string | null; mesAte: string | null }
export interface Escolha { atalho: string | null; mesDe: string | null; mesAte: string | null }

export interface Arquivo {
  valores: TabelaCompacta;
  indicadores: Record<string, { nome: string; formula: string | null; tipo: Tipo; areas: string[]; linhas: string[]; notas: string[] }>;
  linhas: Record<string, { nome: string; anos?: number }>;
  marcos: Marco[];
  notas_comuns: string[];
  painel: { cores: Record<string, string>; area_com_grafico_proprio: string; meses_ultimos: number; janela: number; quantas: number; meses_com_pontos: number; meses_rotulo_por_ano: number };
}

// ------------------------------------------------------------------ datas e números
const d = (s: string) => new Date(`${s}T00:00:00Z`);
const iso = (x: Date) => x.toISOString().slice(0, 10);
export const somaDias = (s: string, n: number) => { const x = d(s); x.setUTCDate(x.getUTCDate() + n); return iso(x); };
export const fimDoMes = (s: string) => iso(new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7), 0)));
export const dataBr = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
export const mesBr = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;
export const tempo = (s: string) => d(s).getTime();
export const numero = (n: number) => Math.trunc(n).toLocaleString('pt-BR');
export const porcentagem = (p: number) => `${p.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const min = (a: string, b: string) => (a < b ? a : b);
const max = (a: string, b: string) => (a > b ? a : b);

export function valorTexto(razao: boolean, num: number | null, den: number | null) {
  if (num == null) return '—';
  if (!razao) return numero(num);
  return den ? porcentagem((100 * num) / den) : '—';
}

// ------------------------------------------------------------------ os dados
export class Dados {
  valores: Valor[];
  marcos: Marco[];
  marcoPrincipal: string;
  pedacos: Valor[];
  meses: string[];
  fim: string;
  periodos: Map<string, Omit<Periodo, 'atalho' | 'mesDe' | 'mesAte'>>;
  indicadores: Record<string, Indicador> = {};
  linhasConfig: Arquivo['linhas'];
  painel: Arquivo['painel'];

  constructor(a: Arquivo) {
    this.painel = a.painel;
    this.linhasConfig = a.linhas;
    const brutos = decodificar<Omit<Valor, 'mes' | 'parte' | 'completo_nos_dados'>>(a.valores);
    const maxU = brutos.reduce((m, v) => max(m, v.ultimo_dia), '0000');
    this.valores = brutos.map((v) => {
      const p = v.primeiro_dia, u = v.ultimo_dia, fm = fimDoMes(p);
      const inteiro = p.slice(8) === '01' && u === fm;
      const parte = inteiro ? 'mês inteiro' : p === u ? `dia ${p.slice(8)}` : `dias ${p.slice(8)} a ${u.slice(8)}`;
      return { ...v, mes: p.slice(0, 7), parte, completo_nos_dados: fm <= maxU };
    });
    this.marcos = a.marcos;
    this.marcoPrincipal = (a.marcos.find((m) => m.principal) ?? a.marcos[0])?.id;
    const vistos = new Set<string>();
    this.pedacos = this.valores
      .filter((v) => v.marco == null && !vistos.has(v.primeiro_dia) && vistos.add(v.primeiro_dia))
      .sort((x, y) => (x.primeiro_dia < y.primeiro_dia ? -1 : 1));
    this.meses = [...new Set(this.pedacos.map((p) => p.mes))].sort();
    this.fim = this.pedacos[this.pedacos.length - 1].ultimo_dia;
    this.periodos = this.atalhos(a.painel.meses_ultimos);
    for (const [id, ind] of Object.entries(a.indicadores)) {
      const doInd = this.valores.filter((v) => v.indicador === id);
      if (!doInd.length) continue;
      const areas = new Set(doInd.map((v) => v.area)), linhas = new Set(doInd.map((v) => v.linha));
      this.indicadores[id] = {
        nome: ind.nome, formula: ind.formula, tipo: ind.tipo,
        areas: ind.areas.filter((x) => areas.has(x)),
        linhas: ind.linhas.filter((x) => linhas.has(x)).map((l) => [l, a.linhas[l]?.nome ?? l]),
        notas: [...ind.notas, ...a.notas_comuns],
      };
    }
  }

  cor = (area: string) => CORES_AREA[area] ?? this.painel.cores[area] ?? '#727376';
  tipo = (ind: string) => this.indicadores[ind].tipo;
  razao = (ind: string) => PORCENTAGEM.includes(this.tipo(ind));
  marco = (id: string) => this.marcos.find((m) => m.id === id)!;

  /** Os atalhos do período, calculados dos dados e dos marcos. */
  private atalhos(mesesUltimos: number) {
    const inicio = this.pedacos[0].primeiro_dia, fim = this.fim, dfim = dataBr(fim);
    const out = new Map<string, Omit<Periodo, 'atalho' | 'mesDe' | 'mesAte'>>();
    out.set('todo_periodo', { nome: 'Todo o período', p0: inicio, p1: fim, disponivel: true, observacao: null });
    for (const m of this.marcos) {
      const antesFim = somaDias(m.data, -1);
      out.set(`antes_${m.id}`, {
        nome: `Antes do marco (${m.nome})`, p0: inicio, p1: min(antesFim, fim), disponivel: m.data > inicio,
        observacao: antesFim > fim ? `os dados terminam em ${dfim}, antes do marco: o período ainda não está completo` : null,
      });
      const tem = m.data <= fim;
      out.set(`depois_${m.id}`, {
        nome: `Depois do marco (${m.nome})`, p0: m.data, p1: tem ? fim : null, disponivel: tem,
        observacao: tem ? `até ${dfim}, a última data dos dados` : `ainda sem dados: os dados terminam em ${dfim}`,
      });
    }
    for (let ano = +inicio.slice(0, 4); ano <= +fim.slice(0, 4); ano++) {
      const a = max(`${ano}-01-01`, inicio), b = min(`${ano}-12-31`, fim);
      out.set(`ano_${ano}`, { nome: String(ano), p0: a, p1: b, disponivel: true, observacao: b < `${ano}-12-31` ? `até ${dfim}: o ano ainda não terminou nos dados` : null });
    }
    const [fy, fm] = [+fim.slice(0, 4), +fim.slice(5, 7)];
    const primeiro = iso(new Date(Date.UTC(fy, fm - mesesUltimos, 1)));
    out.set('ultimos_meses', { nome: `Últimos ${mesesUltimos} meses`, p0: max(primeiro, inicio), p1: fim, disponivel: true, observacao: `até ${dfim}, a última data dos dados` });
    return out;
  }

  /** As datas da escolha (um atalho, ou os meses De/Até). */
  resolver(e: Escolha): Periodo {
    let atalho = e.atalho;
    if (atalho && !this.periodos.has(atalho)) atalho = 'todo_periodo';
    if (atalho) {
      const p = this.periodos.get(atalho)!;
      return { atalho, ...p, p1: p.disponivel ? p.p1 : null, mesDe: p.disponivel ? p.p0.slice(0, 7) : null, mesAte: p.disponivel && p.p1 ? p.p1.slice(0, 7) : null };
    }
    const ms = this.meses;
    const de = max(e.mesDe ?? ms[0], ms[0]), ate = min(e.mesAte ?? ms[ms.length - 1], ms[ms.length - 1]);
    if (de > ate) return this.resolver({ atalho: 'todo_periodo', mesDe: null, mesAte: null });
    const p0 = this.pedacos.filter((p) => p.mes === de).reduce((m, p) => min(m, p.primeiro_dia), '9999');
    const p1 = this.pedacos.filter((p) => p.mes === ate).reduce((m, p) => max(m, p.ultimo_dia), '0000');
    return { atalho: null, nome: `${mesBr(de)} a ${mesBr(ate)}`, p0, p1, disponivel: true, observacao: null, mesDe: de, mesAte: ate };
  }

  noPeriodo(ind: string, linha: string, p: Periodo) {
    return this.valores.filter((v) => v.indicador === ind && v.linha === linha && v.primeiro_dia >= p.p0 && v.ultimo_dia <= p.p1!);
  }

  somar(ind: string, linha: string, p: Periodo) {
    const out = new Map<string, { num: number | null; den: number | null; fora: number | null }>();
    const add = (a: number | null, b: number | null) => (b == null ? a : (a ?? 0) + b);
    for (const v of this.noPeriodo(ind, linha, p)) {
      const s = out.get(v.area) ?? { num: null, den: null, fora: null };
      out.set(v.area, { num: add(s.num, v.numerador), den: add(s.den, v.denominador), fora: add(s.fora, v.deixados_de_fora) });
    }
    return out;
  }

  /** Permanência: os pontos da curva do marco no período, ou o aviso de por que não há valor. */
  curva(ind: string, linha: string, marco: string, p: Periodo): [Valor[] | null, string | null] {
    const m = this.marco(marco);
    const c = this.valores.filter((v) => v.indicador === ind && v.linha === linha && v.marco === marco);
    if (!p.disponivel) return [null, 'Ainda sem dados para este período.'];
    if (!c.length) return [null, `Ainda sem dados depois do marco ${m.nome} (${dataBr(m.data)}).`];
    if (p.p1! < m.data) return [null, `A permanência é medida a partir do marco ${m.nome} (${dataBr(m.data)}), e este período termina antes dele. Escolha um período que termine depois do marco.`];
    return [c.filter((v) => v.ultimo_dia >= p.p0 && v.ultimo_dia <= p.p1!), null];
  }

  /** O valor de cada área no período e o texto embaixo dele. */
  resumo(ind: string, linha: string, p: Periodo, marco: string): [string, string, string][] {
    const tipo = this.tipo(ind), areas = this.indicadores[ind].areas;
    if (tipo === 'permanencia') {
      const [c, aviso] = this.curva(ind, linha, marco, p);
      if (!c) return areas.map((a) => [a, '—', aviso!]);
      const dm = this.marco(marco).data;
      return areas.map((a) => {
        const pt = c.find((v) => v.area === a && v.ultimo_dia === p.p1);
        if (!pt) return [a, '—', 'sem valor no último dia do período'];
        return [a, valorTexto(true, pt.numerador, pt.denominador), `${numero(pt.numerador ?? 0)} dos ${numero(pt.denominador ?? 0)} abertos em ${dataBr(dm)} continuavam abertos em ${dataBr(pt.ultimo_dia)}`];
      });
    }
    const razao = this.razao(ind);
    const nomeLinha = Object.fromEntries(this.indicadores[ind].linhas)[linha];
    const somas = p.disponivel ? this.somar(ind, linha, p) : new Map();
    return areas.map((a) => {
      const s = somas.get(a);
      if (!s) return [a, '—', 'ainda sem dados'];
      let quanto: string;
      if (tipo === 'sobrevivencia') quanto = `${numero(s.num ?? 0)} dos ${numero(s.den ?? 0)} que completaram ${this.linhasConfig[linha].anos} anos`;
      else quanto = razao ? `${numero(s.num ?? 0)} de ${numero(s.den ?? 0)}` : nomeLinha.toLowerCase();
      return [a, valorTexto(razao, s.num, s.den), `${quanto}, de ${dataBr(p.p0)} a ${dataBr(p.p1!)}`];
    });
  }

  /** Os pontos do gráfico por área (um por mês), ou o aviso de por que não há pontos. */
  pontos(ind: string, linha: string, p: Periodo, marco: string): [Map<string, Ponto[]> | null, string | null] {
    if (!p.disponivel) return [null, 'Ainda sem dados para este período.'];
    const areas = this.indicadores[ind].areas;
    const out = new Map<string, Ponto[]>();
    if (this.tipo(ind) === 'permanencia') {
      const [c, aviso] = this.curva(ind, linha, marco, p);
      if (!c) return [null, aviso];
      for (const a of areas) out.set(a, pontosPermanencia(c.filter((v) => v.area === a)));
      return [out, null];
    }
    const r = this.noPeriodo(ind, linha, p);
    for (const a of areas) out.set(a, pontosAgrupados(r.filter((v) => v.area === a), this.razao(ind)));
    return [out, null];
  }
}

export interface Ponto { mes: string; x: string; valor: number | null; num: number; den: number; aviso: string; rotulo: string; completo: boolean }

function pontosAgrupados(r: Valor[], razao: boolean): Ponto[] {
  const g = new Map<string, { num: number; den: number; p: string; u: string; nos: boolean }>();
  for (const v of r) {
    const s = g.get(v.mes) ?? { num: 0, den: 0, p: '9999', u: '0000', nos: true };
    s.num += v.numerador ?? 0; s.den += v.denominador ?? 0; s.p = min(s.p, v.primeiro_dia); s.u = max(s.u, v.ultimo_dia); s.nos &&= v.completo_nos_dados;
    g.set(v.mes, s);
  }
  return [...g.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([mes, s]) => {
    const inteiro = s.p === `${mes}-01` && s.u === fimDoMes(s.p);
    return {
      mes, x: s.p, num: s.num, den: s.den, rotulo: mesBr(mes),
      valor: razao ? (s.den > 0 ? (100 * s.num) / s.den : null) : s.num,
      aviso: inteiro ? '' : s.p === s.u ? ` (só ${dataBr(s.p)})` : ` (de ${dataBr(s.p)} a ${dataBr(s.u)})`,
      completo: inteiro && s.nos,
    };
  });
}

function pontosPermanencia(r: Valor[]): Ponto[] {
  const ult = new Map<string, Valor>();
  for (const v of [...r].sort((a, b) => (a.ultimo_dia < b.ultimo_dia ? -1 : 1))) ult.set(v.mes, v);
  return [...ult.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([mes, v]) => ({
    mes, x: v.ultimo_dia, num: v.numerador ?? 0, den: v.denominador ?? 0, rotulo: mesBr(mes),
    valor: v.denominador ? (100 * (v.numerador ?? 0)) / v.denominador : null, aviso: ` (em ${dataBr(v.ultimo_dia)})`, completo: true,
  }));
}

// ------------------------------------------------------------------ observações: as mudanças de patamar
function mediaJanela(p: Ponto[], i: number, j: number, tipo: Tipo): number | null {
  const w = p.slice(i, j);
  if (tipo === 'permanencia') return w.reduce((s, x) => s + (x.valor ?? 0), 0) / w.length;
  if (PORCENTAGEM.includes(tipo)) {
    const den = w.reduce((s, x) => s + x.den, 0);
    return den > 0 ? (100 * w.reduce((s, x) => s + x.num, 0)) / den : null;
  }
  return w.reduce((s, x) => s + x.num, 0) / w.length;
}

const tamanho = (a: number, b: number, tipo: Tipo) =>
  PORCENTAGEM.includes(tipo) || tipo === 'permanencia' ? Math.abs(b - a) : Math.abs(Math.log((b + 1) / (a + 1)));

function textoMudanca(mes: string, a: number, b: number, tipo: Tipo, porMes: string) {
  const sentido = b > a ? 'subiu' : 'caiu';
  if (PORCENTAGEM.includes(tipo) || tipo === 'permanencia') {
    return `${mesBr(mes)}: ${sentido} ${Math.abs(b - a).toFixed(1).replace('.', ',')} p.p. (de ${porcentagem(a)} para ${porcentagem(b)})`;
  }
  const quanto = a > 0 ? ` ${Math.round(Math.abs(b / a - 1) * 100)}%` : '';
  return `${mesBr(mes)}: ${sentido}${quanto} (de ${numero(Math.round(a))} para ${numero(Math.round(b))}${porMes})`;
}

export function mudancas(todos: Ponto[], tipo: Tipo, j: number, quantas: number): string[] {
  const p = todos.filter((x) => x.completo);
  const n = p.length;
  const cand: [number, number, number, number][] = [];
  let escolhidas: typeof cand, porMes: string;
  if (n >= 2 * j) {
    for (let i = j; i <= n - j; i++) {
      const a = mediaJanela(p, i - j, i, tipo), b = mediaJanela(p, i, i + j, tipo);
      if (a != null && b != null && a !== b) cand.push([tamanho(a, b, tipo), i, a, b]);
    }
    escolhidas = [];
    for (const c of cand.sort((x, y) => y[0] - x[0])) {
      if (escolhidas.every((e) => Math.abs(c[1] - e[1]) >= j)) escolhidas.push(c);
      if (escolhidas.length === quantas) break;
    }
    porMes = ' por mês';
  } else if (n >= 2) {
    for (let i = 1; i < n; i++) {
      const a = mediaJanela(p, i - 1, i, tipo), b = mediaJanela(p, i, i + 1, tipo);
      if (a != null && b != null && a !== b) cand.push([tamanho(a, b, tipo), i, a, b]);
    }
    escolhidas = cand.sort((x, y) => y[0] - x[0]).slice(0, 1);
    porMes = '';
  } else return [];
  return escolhidas.sort((x, y) => x[1] - y[1]).map(([, i, a, b]) => textoMudanca(p[i].mes, a, b, tipo, porMes));
}
