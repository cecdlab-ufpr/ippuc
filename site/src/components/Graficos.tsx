'use client';

// Gráficos do painel em SVG, com um acabamento só para as três abas: cantos retos, grade fina,
// textos nas cores de texto (nunca na cor da série) e uma dica ao passar o mouse.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';

export const TEXTO_EIXO = '#727376';
const GRADE = '#dcddde';
const EIXO = '#bdbfc1';
const REFERENCIA = '#727376';

export interface Serie {
  nome: string;
  cor: string;
  valores: (number | null)[];
}

// ------------------------------------------------------------------ utilidades
const useIsoLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Largura do elemento, atualizada quando ele muda de tamanho. */
function useLargura<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useIsoLayout(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(ref.current);
    setW(Math.floor(ref.current.getBoundingClientRect().width));
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** Marcas "redondas" de um eixo: 0, 1, 2, 2,5 ou 5 × 10ⁿ. */
export function marcas(min: number, max: number, alvo = 5): number[] {
  if (!isFinite(min) || !isFinite(max)) return [0, 1];
  if (max === min) max = min + 1;
  const bruto = (max - min) / alvo;
  const p = Math.pow(10, Math.floor(Math.log10(bruto)));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= bruto) ?? 10 * p;
  const ini = Math.floor(min / passo) * passo;
  const out: number[] = [];
  for (let v = ini; v <= max + passo * 0.5; v += passo) out.push(Math.round(v / passo) * passo);
  if (out[out.length - 1] < max) out.push(out[out.length - 1] + passo);
  return out;
}

/** Número do eixo: completo abaixo de 10 mil, compacto acima (12 mil, 1,2 mi). */
export function compacto(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e6) return `${(v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  if (a >= 1e4) return `${(v / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} mil`;
  return v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
}

/** Mede o texto (para os rótulos não estourarem); estimativa quando não há canvas. */
let ctx: CanvasRenderingContext2D | null = null;
function medir(texto: string, px = 11): number {
  if (typeof document !== 'undefined') {
    ctx ??= document.createElement('canvas').getContext('2d');
    if (ctx) {
      ctx.font = `${px}px "Helvetica LT Std", "Helvetica Neue", Helvetica, Arial, sans-serif`;
      return ctx.measureText(texto).width;
    }
  }
  return texto.length * px * 0.55;
}

function cortar(texto: string, max: number, px = 11): string {
  if (medir(texto, px) <= max) return texto;
  let t = texto;
  while (t.length > 3 && medir(`${t}…`, px) > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

// ------------------------------------------------------------------ legenda e dica
export function Legenda({ itens }: { itens: { nome: string; cor: string; linha?: boolean; tracejada?: boolean }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px] text-tinta">
      {itens.map((i) => (
        <span key={i.nome} className="inline-flex items-center gap-1.5">
          {i.linha ? (
            <svg width="16" height="8" aria-hidden>
              <line x1="0" y1="4" x2="16" y2="4" stroke={i.cor} strokeWidth="2" strokeDasharray={i.tracejada ? '4 3' : undefined} />
              <circle cx="8" cy="4" r="3" fill={i.cor} stroke="#fff" strokeWidth="1" />
            </svg>
          ) : (
            <span className="inline-block h-2.5 w-2.5" style={{ background: i.cor }} />
          )}
          {i.nome}
        </span>
      ))}
    </div>
  );
}

interface DicaEstado {
  x: number;
  y: number;
  titulo: string;
  linhas: { nome: string; cor?: string; valor: string }[];
}

function Dica({ d, largura }: { d: DicaEstado | null; largura: number }) {
  if (!d) return null;
  const esquerda = d.x > largura / 2;
  return (
    <div
      className="pointer-events-none absolute z-30 min-w-[140px] max-w-[300px] border border-borda bg-white px-2.5 py-1.5 text-[11.5px] leading-snug text-texto shadow-lg"
      style={{ top: Math.max(0, d.y - 10), ...(esquerda ? { right: largura - d.x + 12 } : { left: d.x + 12 }) }}
    >
      <div className="mb-0.5 font-semibold text-escuro">{d.titulo}</div>
      {d.linhas.map((l) => (
        <div key={l.nome} className="flex items-center gap-1.5">
          {l.cor && <span className="inline-block h-2 w-2 flex-none" style={{ background: l.cor }} />}
          <span className="flex-1 text-tinta">{l.nome}</span>
          <b className="pl-2 font-semibold tabular-nums">{l.valor}</b>
        </div>
      ))}
    </div>
  );
}

function Caixa({ altura, children, refEl }: { altura: number; children: ReactNode; refEl: React.RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={refEl} className="relative w-full" style={{ height: altura }}>
      {children}
    </div>
  );
}

// ------------------------------------------------------------------ colunas agrupadas (verticais)
export function Colunas({
  categorias, series, altura = 260, formato = compacto, rotulos = false, sufixo = '',
}: {
  categorias: string[];
  series: Serie[];
  altura?: number;
  formato?: (v: number) => string;
  rotulos?: boolean;
  sufixo?: string;
}) {
  const [ref, w] = useLargura<HTMLDivElement>();
  const [dica, setDica] = useState<DicaEstado | null>(null);
  const todos = series.flatMap((s) => s.valores.filter((v): v is number => v != null));
  const max = Math.max(0, ...todos);
  const tk = marcas(0, max || 1, 4);
  const topo = tk[tk.length - 1];
  const rotX = categorias.map((c) => c.split('\n'));
  const linhasX = Math.max(1, ...rotX.map((r) => r.length));
  const m = { t: rotulos ? 16 : 8, r: 6, b: 8 + linhasX * 12, l: rotulos ? 6 : 8 + Math.max(...tk.map((v) => medir(formato(v) + sufixo, 10))) };
  const iw = Math.max(10, w - m.l - m.r), ih = altura - m.t - m.b;
  const banda = iw / Math.max(1, categorias.length);
  const grupo = Math.min(banda * 0.8, series.length * 24 + (series.length - 1) * 2);
  const larg = (grupo - (series.length - 1) * 2) / series.length;
  const y = (v: number) => m.t + ih - (v / topo) * ih;

  return (
    <Caixa altura={altura} refEl={ref}>
      {w > 0 && (
        <svg width={w} height={altura} onMouseLeave={() => setDica(null)} role="img">
          {!rotulos && tk.map((v) => (
            <g key={v}>
              <line x1={m.l} x2={m.l + iw} y1={y(v)} y2={y(v)} stroke={GRADE} />
              <text x={m.l - 5} y={y(v)} dy="0.32em" textAnchor="end" fontSize={10} fill={TEXTO_EIXO}>{formato(v)}{sufixo}</text>
            </g>
          ))}
          <line x1={m.l} x2={m.l + iw} y1={y(0)} y2={y(0)} stroke={EIXO} />
          {categorias.map((c, i) => {
            const x0 = m.l + i * banda + (banda - grupo) / 2;
            return (
              <g key={c}>
                <rect x={m.l + i * banda} y={m.t} width={banda} height={ih} fill="transparent"
                      onMouseMove={(e) => {
                        const r = ref.current!.getBoundingClientRect();
                        setDica({ x: e.clientX - r.left, y: e.clientY - r.top, titulo: c.replace('\n', ' '),
                          linhas: series.map((s) => ({ nome: s.nome, cor: s.cor, valor: s.valores[i] == null ? '—' : formato(s.valores[i]!) + sufixo })) });
                      }} />
                {series.map((s, j) => {
                  const v = s.valores[i];
                  if (v == null) return null;
                  const x = x0 + j * (larg + 2);
                  return (
                    <g key={s.nome} pointerEvents="none">
                      <rect x={x} y={y(v)} width={larg} height={Math.max(0, y(0) - y(v))} fill={s.cor} />
                      {rotulos && larg >= medir(formato(v) + sufixo, 9) - 4 && (
                        <text x={x + larg / 2} y={y(v) - 3} textAnchor="middle" fontSize={9} fill={TEXTO_EIXO}>{formato(v)}{sufixo}</text>
                      )}
                    </g>
                  );
                })}
                {rotX[i].map((t, k) => (
                  <text key={k} x={m.l + i * banda + banda / 2} y={m.t + ih + 13 + k * 12} textAnchor="middle" fontSize={10} fill={TEXTO_EIXO}>
                    {cortar(t, banda - 2, 10)}
                  </text>
                ))}
              </g>
            );
          })}
        </svg>
      )}
      <Dica d={dica} largura={w} />
    </Caixa>
  );
}

// ------------------------------------------------------------------ barras horizontais
export function Barras({
  categorias, series, altura, formato = compacto, sufixo = '', referencia, sobrepor = false, rotulos = true, larguraRotulo = 0.42, extras,
}: {
  categorias: string[];
  series: Serie[];
  altura?: number;
  formato?: (v: number) => string;
  sufixo?: string;
  referencia?: { valor: number; rotulo: string };
  sobrepor?: boolean;
  rotulos?: boolean;
  larguraRotulo?: number;
  /** linhas a mais na dica de uma categoria: [nome, valor] */
  extras?: (i: number) => [string, string][];
}) {
  const [ref, w] = useLargura<HTMLDivElement>();
  const [dica, setDica] = useState<DicaEstado | null>(null);
  const nBarras = sobrepor ? 1 : series.length;
  const passoCat = Math.max(18, nBarras * 12 + 8);
  const alt = altura ?? Math.max(120, categorias.length * passoCat + 24);
  const todos = series.flatMap((s) => s.valores.filter((v): v is number => v != null));
  const max = Math.max(0, ...todos, referencia?.valor ?? 0);
  const rotMax = Math.max(0, ...todos.map((v) => medir(formato(v) + sufixo, 10)));
  const m = { t: referencia ? 16 : 4, r: rotulos ? rotMax + 8 : 8, b: rotulos ? 4 : 18, l: Math.min(w * larguraRotulo, 8 + Math.max(...categorias.map((c) => medir(c, 10.5)))) };
  const iw = Math.max(10, w - m.l - m.r), ih = alt - m.t - m.b;
  const banda = ih / Math.max(1, categorias.length);
  const grupo = Math.min(banda * 0.78, nBarras * 18 + (nBarras - 1) * 2);
  const esp = (grupo - (nBarras - 1) * 2) / nBarras;
  const tk = marcas(0, max || 1, 4);
  const fim = rotulos ? max || 1 : tk[tk.length - 1];
  const x = (v: number) => m.l + (v / fim) * iw;

  return (
    <Caixa altura={alt} refEl={ref}>
      {w > 0 && (
        <svg width={w} height={alt} onMouseLeave={() => setDica(null)} role="img">
          {!rotulos && tk.map((v) => (
            <g key={v}>
              <line x1={x(v)} x2={x(v)} y1={m.t} y2={m.t + ih} stroke={GRADE} />
              <text x={x(v)} y={alt - 4} textAnchor="middle" fontSize={10} fill={TEXTO_EIXO}>{formato(v)}{sufixo}</text>
            </g>
          ))}
          <line x1={m.l} x2={m.l} y1={m.t} y2={m.t + ih} stroke={EIXO} />
          {categorias.map((c, i) => {
            const y0 = m.t + i * banda + (banda - grupo) / 2;
            return (
              <g key={c}>
                <rect x={0} y={m.t + i * banda} width={w} height={banda} fill="transparent"
                      onMouseMove={(e) => {
                        const r = ref.current!.getBoundingClientRect();
                        setDica({ x: e.clientX - r.left, y: e.clientY - r.top, titulo: c,
                          linhas: [...series.map((s) => ({ nome: s.nome, cor: s.cor, valor: s.valores[i] == null ? '—' : formato(s.valores[i]!) + sufixo })),
                            ...(extras?.(i) ?? []).map(([nome, valor]) => ({ nome, valor }))] });
                      }} />
                <text x={m.l - 6} y={m.t + i * banda + banda / 2} dy="0.32em" textAnchor="end" fontSize={10.5} fill="#231f20" pointerEvents="none">
                  {cortar(c, m.l - 8, 10.5)}
                </text>
                {series.map((s, j) => {
                  const v = s.valores[i];
                  if (v == null) return null;
                  const yb = sobrepor ? y0 : y0 + j * (esp + 2);
                  const h = sobrepor ? esp * (j === 0 ? 1 : 0.55) : esp;
                  const yy = sobrepor && j > 0 ? yb + (esp - h) / 2 : yb;
                  return (
                    <g key={s.nome} pointerEvents="none">
                      <rect x={m.l} y={yy} width={Math.max(0, x(v) - m.l)} height={h} fill={s.cor} />
                      {rotulos && (!sobrepor || j === 0) && (
                        <text x={x(v) + 4} y={yb + esp / 2} dy="0.32em" fontSize={10} fill={TEXTO_EIXO}>{formato(v)}{sufixo}</text>
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}
          {referencia && (
            <g pointerEvents="none">
              <line x1={x(referencia.valor)} x2={x(referencia.valor)} y1={m.t - 2} y2={m.t + ih} stroke={REFERENCIA} strokeWidth={1.5} strokeDasharray="6 4" />
              <text x={x(referencia.valor)} y={m.t - 5} textAnchor="middle" fontSize={10} fill={REFERENCIA}>{referencia.rotulo}</text>
            </g>
          )}
        </svg>
      )}
      <Dica d={dica} largura={w} />
    </Caixa>
  );
}

// ------------------------------------------------------------------ linhas
export function Linhas({
  x, series, altura = 260, rotuloX, ticksX, formato = compacto, sufixo = '', desdeZero = true, marco, marcadores,
  titulo, preencher = false, valorDica,
}: {
  x: number[];
  series: Serie[];
  altura?: number;
  rotuloX: (v: number) => string;
  ticksX?: { valor: number; rotulo: string }[];
  formato?: (v: number) => string;
  sufixo?: string;
  desdeZero?: boolean;
  marco?: { x: number; rotulo: string } | null;
  marcadores?: boolean;
  titulo?: string;
  preencher?: boolean;
  /** texto do valor na dica (série k, ponto i), quando precisa dizer mais que o número do gráfico */
  valorDica?: (k: number, i: number) => string;
}) {
  const [ref, w] = useLargura<HTMLDivElement>();
  const [foco, setFoco] = useState<{ i: number; y: number } | null>(null);
  const alt = preencher ? 0 : altura;
  const [refAlt, setRefAlt] = useState(altura);
  useIsoLayout(() => {
    if (!preencher || !ref.current) return;
    const ro = new ResizeObserver(([e]) => setRefAlt(Math.max(160, Math.floor(e.contentRect.height))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [preencher]);
  const h = preencher ? refAlt : alt;

  const vals = series.flatMap((s) => s.valores.filter((v): v is number => v != null && isFinite(v)));
  let lo = vals.length ? Math.min(...vals) : 0, hi = vals.length ? Math.max(...vals) : 1;
  if (desdeZero) lo = Math.min(0, lo);
  else { const folga = (hi - lo) * 0.1 || 1; lo -= folga; hi += folga; }
  const tk = marcas(lo, hi, 5).filter((v) => desdeZero || (v >= lo && v <= hi));
  const y0v = desdeZero ? tk[0] : lo, y1v = desdeZero ? tk[tk.length - 1] : hi;
  const m = { t: titulo ? 24 : 10, r: 14, b: 22, l: 10 + Math.max(...tk.map((v) => medir(formato(v) + sufixo, 10))) };
  const iw = Math.max(10, w - m.l - m.r), ih = Math.max(10, h - m.t - m.b);
  const xmin = x[0], xmax = x[x.length - 1];
  const umPonto = x.length <= 1 || xmax === xmin;
  const folgaX = umPonto ? 1 : (xmax - xmin) * (x.length <= 13 ? 0.04 : 0);
  const sx = (v: number) => m.l + (umPonto ? iw / 2 : ((v - xmin + folgaX) / (xmax - xmin + 2 * folgaX)) * iw);
  const sy = (v: number) => m.t + ih - ((v - y0v) / (y1v - y0v || 1)) * ih;
  const comPontos = marcadores ?? x.length <= 13;

  const caminhos = useMemo(
    () => series.map((s) => {
      let d = '';
      let aberto = false;
      s.valores.forEach((v, i) => {
        if (v == null || !isFinite(v)) { aberto = false; return; }
        d += `${aberto ? 'L' : 'M'}${sx(x[i]).toFixed(1)},${sy(v).toFixed(1)}`;
        aberto = true;
      });
      return d;
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [series, x, w, h, y0v, y1v],
  );

  const mover = (e: React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const px = e.clientX - r.left;
    let melhor = 0, dist = Infinity;
    x.forEach((v, i) => { const dd = Math.abs(sx(v) - px); if (dd < dist) { dist = dd; melhor = i; } });
    setFoco({ i: melhor, y: e.clientY - r.top });
  };
  const ticks = ticksX ?? x.map((v) => ({ valor: v, rotulo: rotuloX(v) }));
  // rótulos do eixo X sem encavalar
  const visiveis: typeof ticks = [];
  let ultimo = -Infinity;
  for (const t of ticks) {
    const px = sx(t.valor), lw = medir(t.rotulo, 10);
    if (px - lw / 2 > ultimo + 6) { visiveis.push(t); ultimo = px + lw / 2; }
  }

  return (
    <div ref={ref} className={`relative w-full ${preencher ? 'h-full min-h-[160px]' : ''}`} style={preencher ? undefined : { height: h }}>
      {w > 0 && (
        <svg width={w} height={h} onMouseMove={mover} onMouseLeave={() => setFoco(null)} role="img" className="absolute inset-0">
          {titulo && <text x={m.l} y={14} fontSize={12} fontWeight={700} fill="#231f20">{titulo}</text>}
          {tk.map((v) => (
            <g key={v}>
              <line x1={m.l} x2={m.l + iw} y1={sy(v)} y2={sy(v)} stroke={GRADE} />
              <text x={m.l - 6} y={sy(v)} dy="0.32em" textAnchor="end" fontSize={10} fill={TEXTO_EIXO}>{formato(v)}{sufixo}</text>
            </g>
          ))}
          <line x1={m.l} x2={m.l + iw} y1={m.t + ih} y2={m.t + ih} stroke={EIXO} />
          {visiveis.map((t) => (
            <text key={t.valor} x={sx(t.valor)} y={m.t + ih + 15} textAnchor="middle" fontSize={10} fill={TEXTO_EIXO}>{t.rotulo}</text>
          ))}
          {marco && marco.x >= xmin && marco.x <= xmax && (
            <g>
              <line x1={sx(marco.x)} x2={sx(marco.x)} y1={m.t} y2={m.t + ih} stroke={REFERENCIA} strokeWidth={1.5} strokeDasharray="6 4" />
              <text x={sx(marco.x) - 4} y={m.t + 10} textAnchor="end" fontSize={10.5} fill={REFERENCIA}
                    paintOrder="stroke" stroke="#fff" strokeWidth={3}>{marco.rotulo}</text>
            </g>
          )}
          {foco && <line x1={sx(x[foco.i])} x2={sx(x[foco.i])} y1={m.t} y2={m.t + ih} stroke="#727376" strokeWidth={1} />}
          {series.map((s, k) => (
            <g key={s.nome}>
              <path d={caminhos[k]} fill="none" stroke={s.cor} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {(comPontos || foco) && s.valores.map((v, i) => (v == null || !isFinite(v) || (!comPontos && foco?.i !== i) ? null : (
                <circle key={i} cx={sx(x[i])} cy={sy(v)} r={4} fill={s.cor} stroke="#fff" strokeWidth={2} />
              )))}
            </g>
          ))}
        </svg>
      )}
      {foco && (
        <Dica largura={w} d={{
          x: sx(x[foco.i]), y: foco.y, titulo: rotuloX(x[foco.i]),
          linhas: series.map((s, k) => ({
            nome: s.nome, cor: s.cor,
            valor: s.valores[foco.i] == null || !isFinite(s.valores[foco.i]!) ? '—' : valorDica?.(k, foco.i) ?? formato(s.valores[foco.i]!) + sufixo,
          })),
        }} />
      )}
    </div>
  );
}

// ------------------------------------------------------------------ halteres (dois pontos ligados por uma linha)
export function Halteres({
  categorias, a, b, formato = compacto, sufixo = '', larguraRotulo = 0.42, detalhe,
}: {
  categorias: string[];
  a: Serie;
  b: Serie;
  formato?: (v: number) => string;
  sufixo?: string;
  larguraRotulo?: number;
  detalhe?: (i: number) => string;
}) {
  const [ref, w] = useLargura<HTMLDivElement>();
  const [dica, setDica] = useState<DicaEstado | null>(null);
  const alt = Math.max(120, categorias.length * 22 + 26);
  const vals = [...a.valores, ...b.valores].filter((v): v is number => v != null);
  const tk = marcas(Math.min(0, ...vals), Math.max(...vals), 4);
  const m = { t: 6, r: 12, b: 20, l: Math.min(w * larguraRotulo, 8 + Math.max(...categorias.map((c) => medir(c, 10.5)))) };
  const iw = Math.max(10, w - m.l - m.r), ih = alt - m.t - m.b;
  const banda = ih / Math.max(1, categorias.length);
  const sx = (v: number) => m.l + ((v - tk[0]) / (tk[tk.length - 1] - tk[0])) * iw;
  return (
    <Caixa altura={alt} refEl={ref}>
      {w > 0 && (
        <svg width={w} height={alt} onMouseLeave={() => setDica(null)} role="img">
          {tk.map((v) => (
            <g key={v}>
              <line x1={sx(v)} x2={sx(v)} y1={m.t} y2={m.t + ih} stroke={v === 0 ? EIXO : GRADE} />
              <text x={sx(v)} y={alt - 5} textAnchor="middle" fontSize={10} fill={TEXTO_EIXO}>{formato(v)}{sufixo}</text>
            </g>
          ))}
          {categorias.map((c, i) => {
            const yc = m.t + i * banda + banda / 2;
            const va = a.valores[i], vb = b.valores[i];
            return (
              <g key={c}>
                <rect x={0} y={m.t + i * banda} width={w} height={banda} fill="transparent"
                      onMouseMove={(e) => {
                        const r = ref.current!.getBoundingClientRect();
                        setDica({ x: e.clientX - r.left, y: e.clientY - r.top, titulo: detalhe ? detalhe(i) : c,
                          linhas: [a, b].map((s) => ({ nome: s.nome, cor: s.cor, valor: s.valores[i] == null ? '—' : formato(s.valores[i]!) + sufixo })) });
                      }} />
                <text x={m.l - 8} y={yc} dy="0.32em" textAnchor="end" fontSize={10.5} fill="#231f20" pointerEvents="none">{cortar(c, m.l - 10, 10.5)}</text>
                {va != null && vb != null && <line x1={sx(va)} x2={sx(vb)} y1={yc} y2={yc} stroke="#bdbfc1" strokeWidth={2} pointerEvents="none" />}
                {[[b, vb], [a, va]].map(([s, v]) => (v == null ? null : (
                  <circle key={(s as Serie).nome} cx={sx(v as number)} cy={yc} r={4.5} fill={(s as Serie).cor} stroke="#fff" strokeWidth={2} pointerEvents="none" />
                )))}
              </g>
            );
          })}
        </svg>
      )}
      <Dica d={dica} largura={w} />
    </Caixa>
  );
}
