'use client';

// Controles da coluna de filtros, no formato dos filtros institucionais
// (seleção múltipla com "Todos (N)", busca, "Apenas", "Selecionar Todos"/"Desmarcar Todos" e
// "Restaurar"; faixa de anos com campos e dois cursores quadrados), nas cores do site.
//
// Valor da seleção múltipla: [] = todas as opções (sem recorte); [NENHUM] = nenhuma; senão, as escolhidas.

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CORES_CVCO } from '../lib/cvco';

export const NENHUM = '__NONE__';

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const igual = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join('\u0001') === [...b].sort().join('\u0001');

/** Seção da coluna de filtros: título e controle, separada da seguinte por uma linha. */
export function Filtro({ titulo, extra, children }: { titulo: ReactNode; extra?: ReactNode; children: ReactNode }) {
  return (
    <div className="border-b border-linha py-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-escuro">{titulo}</div>
        {extra}
      </div>
      {children}
    </div>
  );
}

function Marca({ marcado, redonda }: { marcado: boolean; redonda?: boolean }) {
  return (
    <span
      aria-hidden
      className={`grid h-3.5 w-3.5 flex-none place-items-center border transition-colors
        ${marcado ? 'border-destaque bg-destaque text-escuro' : 'border-borda bg-white'}`}
    >
      {marcado &&
        (redonda ? (
          <span className="h-1.5 w-1.5 bg-white" />
        ) : (
          <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M2.5 6.2 5 8.6l4.6-5.2" />
          </svg>
        ))}
    </span>
  );
}

const Contador = ({ n, aviso }: { n: number; aviso?: boolean }) => (
  <span className={`px-1.5 text-[10px] font-bold leading-4 text-escuro ${aviso ? 'bg-atencao' : 'bg-destaque'}`}>{n}</span>
);

const Seta = ({ aberto }: { aberto: boolean }) => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"
       className={`flex-none text-slate-500 transition-transform ${aberto ? 'rotate-180' : ''}`}>
    <path d="m4 6 4 4 4-4" />
  </svg>
);

export function MultiSelect({
  titulo, opcoes, valor, onChange, padrao = [], rotulo = (o) => o, busca: comBusca = true,
}: {
  titulo: string;
  opcoes: string[];
  valor: string[];
  onChange: (v: string[]) => void;
  padrao?: string[];
  rotulo?: (o: string) => string;
  busca?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const caixa = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => !caixa.current?.contains(e.target as Node) && setAberto(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
    document.addEventListener('pointerdown', fora);
    document.addEventListener('keydown', esc);
    campo.current?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('pointerdown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto]);

  // escolhidas que existem nas opções atuais (as opções da atividade mudam com a seção)
  const nenhum = valor.length === 1 && valor[0] === NENHUM;
  const existe = useMemo(() => new Set(opcoes), [opcoes]);
  const sel = nenhum ? [] : valor.filter((v) => existe.has(v));
  const todos = !nenhum && (valor.length === 0 || sel.length === opcoes.length);
  const vazio = !todos && sel.length === 0; // nenhuma escolhida
  const marcados = new Set(todos ? opcoes : sel);

  const texto = vazio ? 'Nenhum selecionado' : todos ? `Todos (${opcoes.length})` : sel.length === 1 ? rotulo(sel[0]) : `${sel.length} de ${opcoes.length} selecionados`;
  // "Restaurar" aparece quando o que está marcado difere do padrão do filtro
  const restaurar = vazio || !igual(todos ? opcoes : sel, padrao.length ? padrao : opcoes);

  const alternar = (o: string) => {
    if (vazio) return onChange([o]);
    if (todos) {
      const resto = opcoes.filter((x) => x !== o);
      return onChange(resto.length ? resto : [NENHUM]);
    }
    if (marcados.has(o)) {
      const resto = sel.filter((x) => x !== o);
      return onChange(resto.length ? resto : [NENHUM]);
    }
    const novo = [...sel, o];
    onChange(novo.length === opcoes.length ? [] : novo);
  };

  const filtradas = useMemo(() => {
    const b = semAcento(busca.trim());
    return b ? opcoes.filter((o) => semAcento(rotulo(o)).includes(b)) : opcoes;
  }, [opcoes, busca, rotulo]);

  return (
    <Filtro
      titulo={
        <>
          {titulo}
          {vazio ? <Contador n={0} aviso /> : !todos && <Contador n={sel.length} />}
        </>
      }
      extra={
        restaurar && (
          <button type="button" title="Voltar ao padrão deste filtro" onClick={() => onChange(padrao)}
                  className="text-[10px] font-semibold text-destaque hover:text-escuro hover:underline">
            Restaurar
          </button>
        )
      }
    >
      <div ref={caixa} className="relative">
        <button
          type="button"
          onClick={() => setAberto((a) => !a)}
          aria-expanded={aberto}
          className={`flex w-full items-center justify-between border px-2.5 py-1.5 text-left text-xs font-medium transition-colors
            ${aberto ? 'border-destaque bg-destaque-claro text-escuro'
              : vazio ? 'border-atencao bg-amber-50/70 text-amber-900'
              : 'border-borda bg-slate-50 text-slate-800 hover:bg-slate-100'}`}
        >
          <span className="truncate pr-2">{texto}</span>
          <Seta aberto={aberto} />
        </button>

        {aberto && (
          <div className="absolute left-0 right-0 top-full z-40 mt-1 min-w-[240px] space-y-2 border border-borda bg-white p-2 shadow-2xl">
            {comBusca && (
              <div className="relative">
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"
                     className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400">
                  <circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" />
                </svg>
                <input
                  ref={campo}
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder={`Buscar ${titulo.toLowerCase()}…`}
                  className="w-full border border-borda bg-slate-50 py-1.5 pl-8 pr-7 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-destaque"
                />
                {busca && (
                  <button type="button" aria-label="Limpar busca" onClick={() => setBusca('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600">
                    <svg width="12" height="12" viewBox="0 0 12 12" stroke="currentColor" strokeWidth="1.6"><path d="m3 3 6 6M9 3l-6 6" /></svg>
                  </button>
                )}
              </div>
            )}
            <div className="flex items-center justify-between border-b border-slate-100 px-1 pb-1 text-[11px] font-bold">
              <button type="button" onClick={() => onChange([])} className="text-escuro hover:underline">Selecionar Todos</button>
              <button type="button" onClick={() => onChange([NENHUM])} className="text-critico hover:underline">Desmarcar Todos</button>
            </div>
            <div className="max-h-56 space-y-0.5 overflow-y-auto pr-1">
              {filtradas.map((o) => {
                const m = marcados.has(o);
                return (
                  <div key={o}
                       className={`group relative flex select-none items-start px-2 py-1.5 text-xs transition-colors
                         ${m ? 'bg-destaque-claro/70 font-medium text-escuro' : 'text-slate-700 hover:bg-slate-50'}`}>
                    <div role="checkbox" aria-checked={m} tabIndex={0} onClick={() => alternar(o)}
                         onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && (e.preventDefault(), alternar(o))}
                         className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 leading-snug outline-none">
                      <span className="pt-px"><Marca marcado={m} /></span>
                      <span>{rotulo(o)}</span>
                    </div>
                    <button type="button" onClick={() => onChange([o])} title={`Filtrar apenas por ${rotulo(o)}`}
                            className="absolute right-1.5 top-1 whitespace-nowrap border border-destaque-borda bg-white px-1.5 py-0.5 text-[10px] font-semibold text-escuro opacity-0 shadow-sm transition-opacity hover:bg-destaque-claro focus:opacity-100 group-hover:opacity-100">
                      Apenas
                    </button>
                  </div>
                );
              })}
              {filtradas.length === 0 && <p className="py-3 text-center text-xs text-slate-400">Nenhum resultado encontrado</p>}
            </div>
          </div>
        )}
      </div>
    </Filtro>
  );
}

/**
 * Escolha de um local com busca: a pessoa digita parte do nome (sem precisar de acento) ou abre a lista,
 * separada por grupo. Setas, Enter e Esc funcionam; sair sem escolher mantém o local que estava.
 * A lista é desenhada direto na página (portal), porque o quadro do mapa corta o que passa dele.
 */
export function BuscaLocal({
  grupos, valor, onChange, rotulo, className = '',
}: { grupos: { rotulo: string; locais: string[] }[]; valor: string; onChange: (v: string) => void; rotulo: (l: string) => string; className?: string }) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const [ativo, setAtivo] = useState(0);
  const caixa = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const id = useId();

  // cada palavra digitada precisa aparecer no nome ou no grupo ("bairro centro", "regional matriz");
  // dentro do grupo, os nomes que começam com o texto vêm primeiro
  const achados = useMemo(() => {
    const b = semAcento(busca.trim()), palavras = b.split(/\s+/).filter(Boolean);
    return grupos
      .map((g) => ({
        rotulo: g.rotulo,
        locais: g.locais
          .filter((l) => { const t = semAcento(`${g.rotulo} ${l} ${rotulo(l)}`); return palavras.every((p) => t.includes(p)); })
          .sort((x, y) => (b ? +semAcento(rotulo(y)).startsWith(b) - +semAcento(rotulo(x)).startsWith(b) : 0)),
      }))
      .filter((g) => g.locais.length);
  }, [grupos, busca, rotulo]);
  const todos = achados.flatMap((g) => g.locais);

  const abrir = () => {
    if (aberto) return;
    setBusca('');
    setAtivo(Math.max(0, grupos.flatMap((g) => g.locais).indexOf(valor)));
    setAberto(true);
  };
  const fechar = () => { setAberto(false); setBusca(''); };
  const escolher = (l: string) => { onChange(l); fechar(); campo.current?.blur(); };

  // posição da lista: embaixo do campo, ou em cima quando não cabe
  useLayoutEffect(() => {
    if (!aberto) return;
    const posicionar = () => {
      const c = lista.current, r = caixa.current?.getBoundingClientRect();
      if (!c || !r) return;
      const M = 8, vw = document.documentElement.clientWidth, abaixo = window.innerHeight - r.bottom - M, acima = r.top - M;
      const embaixo = abaixo >= 220 || abaixo >= acima;
      c.style.width = `${Math.min(Math.max(r.width, 260), vw - 2 * M)}px`;
      c.style.maxHeight = `${Math.min(340, embaixo ? abaixo : acima)}px`;
      c.style.left = `${Math.max(M, Math.min(r.left, vw - c.offsetWidth - M))}px`;
      c.style.top = embaixo ? `${r.bottom + 2}px` : 'auto';
      c.style.bottom = embaixo ? 'auto' : `${window.innerHeight - r.top + 2}px`;
    };
    posicionar();
    const fora = (e: PointerEvent) => !caixa.current?.contains(e.target as Node) && !lista.current?.contains(e.target as Node) && fechar();
    window.addEventListener('resize', posicionar);
    window.addEventListener('scroll', posicionar, true);
    document.addEventListener('pointerdown', fora);
    return () => {
      window.removeEventListener('resize', posicionar);
      window.removeEventListener('scroll', posicionar, true);
      document.removeEventListener('pointerdown', fora);
    };
  }, [aberto]);
  // a opção ativa fica sempre à vista
  useEffect(() => {
    if (aberto) lista.current?.querySelector('[data-ativo]')?.scrollIntoView({ block: 'nearest' });
  }, [aberto, ativo, busca]);

  const tecla = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!aberto) abrir();
      else if (todos.length) setAtivo((ativo + (e.key === 'ArrowDown' ? 1 : -1) + todos.length) % todos.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!aberto) abrir();
      else if (todos[ativo]) escolher(todos[ativo]);
    } else if (e.key === 'Escape') { fechar(); campo.current?.blur(); } else if (e.key === 'Tab') fechar();
  };

  return (
    <div ref={caixa} className={`relative min-w-0 ${className}`}>
      <input
        ref={campo} type="text" role="combobox" aria-label="Local do mapa" aria-expanded={aberto} aria-controls={id}
        aria-autocomplete="list" aria-activedescendant={aberto && todos[ativo] ? `${id}-${ativo}` : undefined}
        autoComplete="off" spellCheck={false} title={aberto ? undefined : `${rotulo(valor)} (clique para digitar outro local)`}
        value={aberto ? busca : rotulo(valor)} placeholder="Digite um bairro, regional…"
        onFocus={abrir} onClick={abrir} onKeyDown={tecla}
        onChange={(e) => { setAberto(true); setBusca(e.target.value); setAtivo(0); }}
        className="h-7 w-full min-w-0 truncate border border-white bg-white pl-2 pr-6 text-[16px] font-semibold text-escuro desk:text-xs outline-none placeholder:font-normal placeholder:text-suave focus:ring-2 focus:ring-escuro"
      />
      <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2"><Seta aberto={aberto} /></span>
      {aberto && createPortal(
        <div ref={lista} id={id} role="listbox" aria-label="Locais" className="fixed z-[200] overflow-y-auto border border-borda bg-white py-1 shadow-2xl">
          {achados.map((g) => (
            <div key={g.rotulo} role="group" aria-label={g.rotulo}>
              <div className="px-2.5 pb-0.5 pt-1.5 font-negra text-[10px] uppercase text-suave">{g.rotulo}</div>
              {g.locais.map((l) => {
                const i = todos.indexOf(l);
                return (
                  <div key={l} id={`${id}-${i}`} role="option" aria-selected={l === valor} data-ativo={i === ativo || undefined}
                       onPointerDown={(e) => e.preventDefault()} onClick={() => escolher(l)} onPointerMove={() => i !== ativo && setAtivo(i)}
                       className={`cursor-pointer px-2.5 py-1.5 text-xs text-escuro ${i === ativo ? 'bg-destaque-claro' : ''} ${l === valor ? 'font-bold' : ''}`}>
                    {rotulo(l)}
                  </div>
                );
              })}
            </div>
          ))}
          {!todos.length && <p className="px-2.5 py-3 text-center text-xs text-suave">Nenhum local encontrado</p>}
        </div>,
        document.body,
      )}
    </div>
  );
}

/** Faixa de anos: campos de ano nas pontas e dois cursores sobre a mesma trilha. */
export function FaixaAnos({
  titulo, min, max, valor, onChange,
}: { titulo: string; min: number; max: number; valor: [number, number]; onChange: (v: [number, number]) => void }) {
  const [a, b] = valor;
  const pos = (v: number) => ((v - min) / (max - min)) * 100;
  return (
    <Filtro titulo={titulo}>
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <CampoAno valor={a} rotulo="Ano inicial" onChange={(v) => onChange([Math.max(min, Math.min(v, b)), b])} />
          <CampoAno valor={b} rotulo="Ano final" onChange={(v) => onChange([a, Math.min(max, Math.max(v, a))])} />
        </div>
        <div className="relative mx-1.5 h-5">
          <div className="absolute left-0 right-0 top-1/2 h-1 -translate-y-1/2 bg-slate-200" />
          <div className="absolute top-1/2 h-1 -translate-y-1/2 bg-destaque" style={{ left: `${pos(a)}%`, right: `${100 - pos(b)}%` }} />
          <input type="range" min={min} max={max} step={1} value={a} aria-label="Ano inicial" className="faixa"
                 onChange={(e) => onChange([Math.min(+e.target.value, b), b])} />
          <input type="range" min={min} max={max} step={1} value={b} aria-label="Ano final" className="faixa"
                 onChange={(e) => onChange([a, Math.max(+e.target.value, a)])} />
        </div>
      </div>
    </Filtro>
  );
}

function CampoAno({ valor, rotulo, onChange }: { valor: number; rotulo: string; onChange: (v: number) => void }) {
  const [texto, setTexto] = useState(String(valor));
  useEffect(() => setTexto(String(valor)), [valor]);
  const confirmar = () => {
    const v = parseInt(texto, 10);
    if (isNaN(v)) setTexto(String(valor));
    else onChange(v);
  };
  return (
    <input
      inputMode="numeric"
      aria-label={rotulo}
      value={texto}
      onChange={(e) => setTexto(e.target.value.replace(/\D/g, '').slice(0, 4))}
      onBlur={confirmar}
      onKeyDown={(e) => e.key === 'Enter' && confirmar()}
      className="w-[4.5rem] border border-borda bg-white px-1.5 py-0.5 text-xs font-semibold tabular-nums text-slate-800 outline-none focus:border-destaque"
    />
  );
}

/** Escolha de uma opção (lista com marcador). */
export function Opcoes<T extends string>({
  titulo, opcoes, valor, onChange,
}: { titulo: string; opcoes: [T, string][]; valor: T; onChange: (v: T) => void }) {
  return (
    <Filtro titulo={titulo}>
      <div role="radiogroup" aria-label={titulo} className="space-y-0.5">
        {opcoes.map(([v, r]) => {
          const m = v === valor;
          return (
            <button key={v} type="button" role="radio" aria-checked={m} onClick={() => onChange(v)}
                    className={`flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs transition-colors
                      ${m ? 'bg-destaque-claro/70 font-medium text-escuro' : 'text-slate-700 hover:bg-slate-50'}`}>
              <Marca marcado={m} redonda />
              {r}
            </button>
          );
        })}
      </div>
    </Filtro>
  );
}

/** Caixa de marcar avulsa (mesmo desenho das opções das listas). */
export function Marcar({
  marcado, onChange, children, title,
}: { marcado: boolean; onChange: (v: boolean) => void; children: ReactNode; title?: string }) {
  return (
    <label title={title} className="relative flex cursor-pointer select-none items-center gap-2 py-1 text-xs text-slate-700 hover:text-escuro">
      <input type="checkbox" className="sr-only" checked={marcado} onChange={(e) => onChange(e.target.checked)} />
      <Marca marcado={marcado} />
      {children}
    </label>
  );
}

/** Amostra da cor de um grupo de uso na legenda dos CVCOs (vazado = posição aproximada). */
export function PontoCvco({ grupo, vazado }: { grupo?: number; vazado?: boolean }) {
  const cor = grupo == null ? '#727376' : CORES_CVCO[grupo];
  return (
    <svg width="10" height="10" className="flex-none" aria-hidden>
      <circle cx="5" cy="5" r={vazado ? 3.6 : 4.5} fill={vazado ? '#fff' : cor} stroke={vazado ? cor : 'none'} strokeWidth={1.6} />
    </svg>
  );
}
