'use client';

// Peças comuns dos painéis das Abas 1 e 2, no desenho da Aba 3: cabeçalho da página, quadro com
// título, dica (ⓘ) e botão "Dados" (tabela e CSV), botões de alternar e cartões de número.

import Link from 'next/link';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { csv, type TabelaDados } from '../lib/tabelas';

/** Botão "Nota técnica": leva à parte da aba na página única de notas. Fica sempre no fim da faixa branca. */
export function BotaoNota({ secao, className = '' }: { secao: 'descritiva' | 'indicadores' | 'mapa'; className?: string }) {
  return (
    <Link href={`/notas/#${secao}`} title="Fontes, regras de cálculo e limitações desta aba"
          className={`flex h-7 flex-none items-center gap-1.5 border border-borda bg-white px-2.5 text-[13px] font-semibold text-destaque hover:bg-destaque-claro ${className}`}>
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
        <path d="M9.5 1.5H3.5v13h9V4.5zM9.5 1.5v3h3M5.5 8h5M5.5 11h5" />
      </svg>
      Nota técnica
    </Link>
  );
}

/** Faixa branca abaixo do cabeçalho verde: título, subtítulo, ações e o botão da nota técnica (igual à do mapa). */
export function CabecalhoPagina({ titulo, subtitulo, nota, children }: { titulo: string; subtitulo?: ReactNode; nota?: 'descritiva' | 'indicadores'; children?: ReactNode }) {
  return (
    <header className="flex flex-none flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-borda bg-white px-3.5 py-2.5 text-escuro desk:h-[54px] desk:flex-nowrap desk:gap-3 desk:px-5 desk:py-0">
      <h1 className="flex-auto text-base font-bold tracking-tight desk:flex-none desk:text-lg">{titulo}</h1>
      {subtitulo && <div className="order-3 w-full text-xs text-suave desk:order-none desk:w-auto desk:text-[13px]">{subtitulo}</div>}
      {(children || nota) && <div className="order-2 flex flex-none items-center gap-2 desk:order-none desk:ml-auto">{children}{nota && <BotaoNota secao={nota} />}</div>}
    </header>
  );
}

/**
 * Posição de um cartão flutuante em relação ao seu botão, sempre inteiro dentro da janela: abre para baixo
 * quando cabe, senão para cima, e anda para o lado perto das bordas. O cartão é desenhado direto na página
 * (portal), fora dos quadros com rolagem, que antes o cortavam.
 */
function usePosicao(aberto: boolean, alvo: React.RefObject<HTMLElement | null>, cartao: React.RefObject<HTMLElement | null>, alinhar: 'esquerda' | 'direita') {
  const posicionar = useCallback(() => {
    const a = alvo.current, c = cartao.current;
    if (!a || !c) return;
    const M = 8, r = a.getBoundingClientRect();
    const vw = document.documentElement.clientWidth, vh = window.innerHeight;
    const abaixo = vh - r.bottom - M - 6, acima = r.top - M - 6;
    c.style.maxHeight = '';
    const h = c.offsetHeight, w = c.offsetWidth;
    const embaixo = h <= abaixo || abaixo >= acima;
    const alt = Math.min(h, Math.max(80, embaixo ? abaixo : acima));
    c.style.maxHeight = `${alt}px`;
    c.style.top = `${embaixo ? r.bottom + 6 : r.top - 6 - alt}px`;
    const x = alinhar === 'direita' ? r.right - w : r.left - 8;
    c.style.left = `${Math.max(M, Math.min(x, vw - w - M))}px`;
    c.style.visibility = 'visible';
  }, [alvo, cartao, alinhar]);
  useLayoutEffect(() => {
    if (!aberto) return;
    posicionar();
    window.addEventListener('resize', posicionar);
    window.addEventListener('scroll', posicionar, true);
    return () => {
      window.removeEventListener('resize', posicionar);
      window.removeEventListener('scroll', posicionar, true);
    };
  }, [aberto, posicionar]);
}

/** Ícone ⓘ com um cartão de explicação: ao passar o mouse, ao focar com o teclado ou ao tocar no celular. */
export function Info({ titulo, children, obs }: { titulo: string; children: ReactNode; obs?: string }) {
  const [aberto, setAberto] = useState(false);
  const alvo = useRef<HTMLButtonElement>(null);
  const cartao = useRef<HTMLDivElement>(null);
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined);
  const id = useId();
  usePosicao(aberto, alvo, cartao, 'esquerda');
  const abrir = () => { clearTimeout(espera.current); setAberto(true); };
  const fechar = () => { clearTimeout(espera.current); espera.current = setTimeout(() => setAberto(false), 120); };
  useEffect(() => () => clearTimeout(espera.current), []);
  useEffect(() => {
    if (!aberto) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
    const fora = (e: PointerEvent) => !alvo.current?.contains(e.target as Node) && !cartao.current?.contains(e.target as Node) && setAberto(false);
    document.addEventListener('keydown', esc);
    document.addEventListener('pointerdown', fora);
    return () => {
      document.removeEventListener('keydown', esc);
      document.removeEventListener('pointerdown', fora);
    };
  }, [aberto]);
  return (
    <>
      <button ref={alvo} type="button" aria-label={`Sobre este quadro: ${titulo}`} aria-describedby={aberto ? id : undefined}
              onPointerEnter={(e) => e.pointerType === 'mouse' && abrir()} onPointerLeave={(e) => e.pointerType === 'mouse' && fechar()}
              onFocus={abrir} onBlur={fechar} onClick={abrir}
              className="-m-1 inline-grid flex-none cursor-help place-items-center p-1 text-suave hover:text-destaque">
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
          <circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M8 7.2v4.2M8 4.6v.1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
      {aberto && createPortal(
        <div ref={cartao} id={id} role="tooltip" onPointerEnter={abrir} onPointerLeave={(e) => e.pointerType === 'mouse' && fechar()}
             style={{ visibility: 'hidden' }}
             className="fixed left-0 top-0 z-[200] w-[min(340px,calc(100vw-16px))] space-y-1.5 overflow-y-auto border border-t-[3px] border-borda border-t-destaque bg-white p-3 text-left text-[12px] leading-relaxed text-tinta shadow-xl">
          <b className="block text-[12.5px] text-escuro">{titulo}</b>
          {children}
          {obs && <p className="border-t border-linha pt-1.5 text-[11.5px] text-suave">{obs}</p>}
        </div>,
        document.body,
      )}
    </>
  );
}

/** Botões lado a lado para trocar a visão de um quadro (mesmo desenho do "Comparar" do mapa). */
export function Alternar<T extends string>({ opcoes, valor, onChange, rotulo }: { opcoes: readonly T[]; valor: T; onChange: (v: T) => void; rotulo: string }) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label={rotulo}>
      {opcoes.map((o) => (
        <button key={o} type="button" aria-pressed={valor === o} onClick={() => onChange(o)}
                className={`h-6 border px-2 text-[11.5px] font-semibold transition-colors
                  ${valor === o ? 'border-filete bg-filete text-escuro' : 'border-borda bg-white text-destaque hover:bg-destaque-claro'}`}>
          {o}
        </button>
      ))}
    </div>
  );
}

/** Botão "Dados": abre a tabela do quadro, com o download em CSV. */
export function BotaoDados({ tabela, arquivo }: { tabela: TabelaDados; arquivo: string }) {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const cartao = useRef<HTMLDivElement>(null);
  usePosicao(aberto, caixa, cartao, 'direita');
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => !caixa.current?.contains(e.target as Node) && !cartao.current?.contains(e.target as Node) && setAberto(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
    document.addEventListener('pointerdown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto]);
  const baixar = () => {
    const url = URL.createObjectURL(new Blob([csv(tabela)], { type: 'text/csv;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${arquivo}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div ref={caixa} className="flex-none">
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} title="Ver a tabela usada no gráfico e baixar em CSV"
              className={`flex h-6 items-center gap-1 border px-2 text-[11.5px] font-semibold transition-colors
                ${aberto ? 'border-escuro bg-destaque-claro text-escuro' : 'border-borda bg-white text-destaque hover:bg-destaque-claro'}`}>
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
          <path d="M2 3h12v10H2zM2 6.5h12M2 10h12M6.5 3v10" />
        </svg>
        Dados
      </button>
      {aberto && createPortal(
        <div ref={cartao} style={{ visibility: 'hidden' }}
             className="fixed left-0 top-0 z-[200] flex w-[min(560px,calc(100vw-16px))] flex-col border border-slate-300 bg-white p-2 shadow-2xl">
          <div className="max-h-72 min-h-0 flex-1 overflow-auto">
            <table className="w-full border-collapse text-[11.5px]">
              <thead className="sticky top-0">
                <tr>{tabela.colunas.map((c, i) => <th key={c} className={`border border-borda bg-destaque-claro px-2 py-1 font-semibold text-escuro ${i ? 'text-right' : 'text-left'}`}>{c}</th>)}</tr>
              </thead>
              <tbody>
                {tabela.linhas.map((l, i) => (
                  <tr key={i} className="even:bg-slate-50">
                    {l.map((v, j) => (
                      <td key={j} className={`border border-borda px-2 py-0.5 ${j ? 'text-right tabular-nums' : ''}`}>
                        {typeof v === 'number' ? v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" onClick={baixar} className="mt-2 flex-none self-start border border-escuro bg-escuro px-2.5 py-1 text-[11.5px] font-semibold text-white hover:bg-destaque">
            Baixar CSV
          </button>
        </div>,
        document.body,
      )}
    </div>
  );
}

/** Quadro de um gráfico: título com a dica, ações à direita, corpo e controles embaixo. */
export function Quadro({
  titulo, info, acoes, rodape, children, className = '',
}: {
  titulo: ReactNode;
  info?: ReactNode;
  acoes?: ReactNode;
  rodape?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`flex min-w-0 flex-col border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.06)] ${className}`}>
      <div className="flex items-start gap-2 border-b border-linha px-3 py-2">
        <h2 className="flex min-w-0 flex-1 items-center gap-1.5 text-[13px] font-semibold leading-snug text-escuro">
          <span>{titulo}</span>
          {info}
        </h2>
        {acoes}
      </div>
      <div className="min-h-0 flex-1 px-2 pb-2 pt-2">{children}</div>
      {rodape && <div className="border-t border-linha px-3 py-2">{rodape}</div>}
    </section>
  );
}

/** Cartão de número do topo da página. */
export function Cartao({ rotulo, principal, secundario, barra, nota }: {
  rotulo: string;
  principal: [string, string];
  secundario?: [string, string];
  barra?: number;
  nota?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col border border-slate-200 border-t-[3px] border-t-destaque bg-white px-3 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.06)]">
      <div className="mb-1.5 text-[11.5px] font-semibold leading-tight text-tinta">{rotulo}</div>
      <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
        <div className="min-w-0">
          <div className="text-[10px] uppercase tracking-wider text-suave">{principal[0]}</div>
          <div className="text-[18px] font-bold leading-tight tabular-nums text-escuro">{principal[1]}</div>
        </div>
        {secundario && (
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-suave">{secundario[0]}</div>
            <div className="text-[13px] font-semibold leading-tight tabular-nums text-texto">{secundario[1]}</div>
          </div>
        )}
      </div>
      {barra != null && (
        <div className="mt-2 h-1 bg-slate-200">
          <div className="h-1 bg-azul" style={{ width: `${Math.min(100, Math.max(1, barra))}%` }} />
        </div>
      )}
      {nota && <div className="mt-1 text-[11px] text-suave">{nota}</div>}
    </div>
  );
}
