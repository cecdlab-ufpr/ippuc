'use client';

// Página do mapa: filtros e perímetros à esquerda; à direita de 1 a 6 quadros de mapa lado a lado
// (como no ParanáChuva), cada um mostrando um local de Curitiba. Os filtros valem para todos os quadros.
// Tudo é calculado no navegador.

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { FaixaAnos, Filtro, Marcar, MultiSelect, Opcoes } from '../components/Controles';
import {
  CIDADE_TODA, contarPorLocal, filtrosPadrao, fmt, INDICADORES, mascaraBase, PADRAO_TIPOS_LOCAL, pct, valorDoLocal,
  type Filtros, type Indicador,
} from '../lib/calculo';
import { montarMalhas, prepararCalor } from '../lib/calor';
import { ANO_FIM, ANO_INI, BASE_PATH, carregarBase, carregarMalha, type Base, type Malha } from '../lib/dados';
import { CORES_SUBSETOR, COR_SERC } from '../lib/cores';

// o MapLibre só roda no navegador
const Mapa = dynamic(() => import('../components/Mapa'), { ssr: false });

const GUARDA = 'aba3-estado'; // filtros e quadros mantidos ao recarregar a página
const MAX_QUADROS = 6;
const TIPOS_LOCAL = ['local', 'apoio', 'remoto'];
const maiuscula = (t: string) => t.charAt(0) + t.slice(1).toLowerCase();
// locais sugeridos ao acrescentar um quadro (o primeiro que ainda não estiver aberto)
const SUGESTOES = [CIDADE_TODA, 'SERC', 'Regional · Matriz', 'Bairro · Centro', 'Bairro · Batel', 'Bairro · Água Verde', 'Restante da cidade'];

interface Quadro {
  id: number;
  regiao: string;
  enquadrar: number;
}

/** Arranjo dos quadros no computador: 1 inteiro; 2 lado a lado; 3 = um grande + dois; 4 = 2×2; 5 e 6 = 3×2. */
function arranjo(n: number): { grade: string; spans: string[] } {
  if (n === 1) return { grade: 'desk:grid-cols-1 desk:grid-rows-1', spans: [''] };
  if (n === 2) return { grade: 'desk:grid-cols-2 desk:grid-rows-1', spans: ['', ''] };
  if (n === 3) return { grade: 'desk:grid-cols-[3fr_2fr] desk:grid-rows-2', spans: ['desk:row-span-2', '', ''] };
  if (n === 4) return { grade: 'desk:grid-cols-2 desk:grid-rows-2', spans: ['', '', '', ''] };
  return { grade: 'desk:grid-cols-3 desk:grid-rows-2', spans: ['', '', '', '', '', ''] };
}

export default function Pagina() {
  const [base, setBase] = useState<Base | null>(null);
  const [malha, setMalha] = useState<Malha | null>(null);
  const [baixado, setBaixado] = useState(0);
  const [erro, setErro] = useState('');

  useEffect(() => {
    const t0 = performance.now();
    Promise.all([carregarBase((r) => setBaixado(r)), carregarMalha()])
      .then(([b, m]) => {
        window.__tempos = { ...(window.__tempos || {}), carregar_ms: Math.round(performance.now() - t0) };
        setBase(b);
        setMalha(m);
      })
      .catch((e) => setErro(String(e)));
  }, []);

  if (erro) return <Aviso>Erro ao carregar os dados: {erro}</Aviso>;
  if (!base || !malha)
    return (
      <Aviso>
        Carregando os alvarás…{' '}
        <span className="tabular-nums">{(baixado / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB</span>
      </Aviso>
    );
  return <Painel base={base} malha={malha} />;
}

function Aviso({ children }: { children: React.ReactNode }) {
  return <div className="grid h-screen place-items-center text-suave">{children}</div>;
}

function Painel({ base, malha }: { base: Base; malha: Malha }) {
  const salvo = useMemo(() => {
    try {
      return JSON.parse(sessionStorage.getItem(GUARDA) || 'null');
    } catch {
      return null;
    }
  }, []);
  const [filtros, setFiltros] = useState<Filtros>(() => ({ ...filtrosPadrao(base), ...(salvo?.filtros || {}) }));
  const [perimetros, setPerimetros] = useState<string[]>(salvo?.perimetros ?? ['serc']);
  const [mostrarUips, setMostrarUips] = useState(false);
  const [quadros, setQuadros] = useState<Quadro[]>(
    () => (salvo?.quadros as string[] | undefined)?.map((regiao, i) => ({ id: i + 1, regiao, enquadrar: 0 })) ?? [{ id: 1, regiao: CIDADE_TODA, enquadrar: 0 }],
  );
  const [filtrosAbertos, setFiltrosAbertos] = useState(false); // só no celular
  const [recolhido, setRecolhido] = useState(false); // coluna de filtros escondida (computador)
  const [maisAberto, setMaisAberto] = useState(false);

  useEffect(
    () => sessionStorage.setItem(GUARDA, JSON.stringify({ filtros, perimetros, quadros: quadros.map((q) => q.regiao) })),
    [filtros, perimetros, quadros],
  );
  const muda = <K extends keyof Filtros>(k: K, v: Filtros[K]) => setFiltros((f) => ({ ...f, [k]: v }));

  // ---- listas de locais
  const subsetores = malha.subsetores.features.map((f) => f.properties);
  const grupos = useMemo(() => [
    { rotulo: 'Geral', locais: [CIDADE_TODA, 'SERC', 'Restante da cidade'] },
    { rotulo: 'Subsetores do SERC', locais: subsetores.map((s) => `SERC · ${s.nome}`) },
    { rotulo: 'Regionais', locais: malha.regionais.features.map((f) => `Regional · ${f.properties.nome}`) },
    { rotulo: 'Bairros', locais: malha.bairros.features.map((f) => `Bairro · ${f.properties.nome}`) },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [malha]);
  const secoesOpcoes = useMemo(() => base.cat.secao.filter(Boolean).sort((x, y) => x.localeCompare(y, 'pt')), [base]);
  const decretoOpcoes = useMemo(() => base.cat.decreto.filter(Boolean), [base]);
  const atividadesOpcoes = useMemo(() => {
    let lista = filtros.secoes.length ? [...new Set(filtros.secoes.flatMap((s) => base.atividadesPorSecao[s] ?? []))] : [...base.cat.atividade];
    lista = lista.filter(Boolean);
    return lista.sort((a, b) => a.localeCompare(b, 'pt'));
  }, [base, filtros.secoes]);

  // ---- quadros
  const mudarQuantidade = (n: number) =>
    setQuadros((qs) => {
      if (n <= qs.length) return qs.slice(0, n);
      const usados = new Set(qs.map((q) => q.regiao));
      const novos = [...qs];
      let id = Math.max(...qs.map((q) => q.id));
      while (novos.length < n) {
        const regiao = SUGESTOES.find((s) => !usados.has(s)) ?? CIDADE_TODA;
        usados.add(regiao);
        novos.push({ id: ++id, regiao, enquadrar: 0 });
      }
      return novos;
    });
  const mudarQuadro = (id: number, q: Partial<Quadro>) => setQuadros((qs) => qs.map((x) => (x.id === id ? { ...x, ...q } : x)));

  // ---- contas (no navegador), compartilhadas por todos os quadros
  const malhas = useMemo(() => montarMalhas(base), [base]);
  const mascara = useMemo(
    () => mascaraBase(base, filtros),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base, filtros.secoes, filtros.estrategicas, filtros.atividades, filtros.tiposLocal, filtros.tiposNegocio, filtros.soUip],
  );
  const [dados, contagens] = useMemo(() => {
    const t0 = performance.now();
    const d = prepararCalor(base, malhas, mascara, filtros);
    const c = contarPorLocal(base, mascara, filtros);
    window.__tempos = { ...(window.__tempos || {}), contas_ms: Math.round((performance.now() - t0) * 10) / 10 };
    return [d, c] as const;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, malhas, mascara, filtros.periodo[0], filtros.periodo[1], filtros.indicador]);

  const [a, b] = filtros.periodo;
  const periodoTxt = filtros.indicador === 'estoque' ? `fim de ${b}` : a === b ? `${a}` : `${a}–${b}`;
  // quantos filtros estão fora do padrão (para os contadores e o "Limpar filtros")
  const padrao = filtrosPadrao(base);
  const difere = (x: string[], y: string[]) => [...x].sort().join('') !== [...y].sort().join('');
  const maisAtivos = [
    filtros.atividades.length > 0,
    difere(filtros.tiposLocal, PADRAO_TIPOS_LOCAL),
    difere(filtros.tiposNegocio, padrao.tiposNegocio),
    filtros.soUip,
    mostrarUips,
  ].filter(Boolean).length;
  const ativos = maisAtivos + [
    filtros.periodo[0] !== padrao.periodo[0] || filtros.periodo[1] !== padrao.periodo[1],
    filtros.indicador !== padrao.indicador,
    filtros.secoes.length > 0,
    filtros.estrategicas.length > 0,
  ].filter(Boolean).length;
  const limpar = () => {
    setFiltros(padrao);
    setMostrarUips(false);
  };

  const opcoesPerimetro = [
    { valor: 'serc', rotulo: 'SERC', cor: COR_SERC, dica: 'Setor Especial da Região Central (perímetro oficial do IPPUC)' },
    ...subsetores.map((s) => ({ valor: `sub:${s.nome}`, rotulo: s.sigla!, cor: CORES_SUBSETOR[s.nome] ?? '#555', dica: `${s.nome} (perímetro oficial do IPPUC)` })),
    { valor: 'regionais', rotulo: 'Regionais', cor: '#5f6d66', dica: 'Divisa das 10 administrações regionais (IPPUC)' },
  ];
  const layout = arranjo(quadros.length);

  return (
    <div className="flex min-h-screen flex-col desk:h-screen">
      {/* cabeçalho */}
      <header className="flex flex-none flex-wrap items-center gap-x-3 gap-y-1.5 border-b-[3px] border-filete bg-escuro px-3.5 py-2.5 text-white desk:h-[54px] desk:flex-nowrap desk:gap-3 desk:px-5 desk:py-0">
        <div className="flex-auto text-base font-bold tracking-tight desk:flex-none desk:text-lg">Curitiba de Volta ao Centro</div>
        <div className="order-3 w-full text-xs text-white/75 desk:order-none desk:w-auto desk:text-[13px]">Mapa interativo dos alvarás comerciais</div>
        <div className="order-4 flex items-center gap-2 desk:order-none desk:ml-auto">
          <span className="text-xs text-white/75" title="Quantos mapas mostrar lado a lado, para comparar locais">Comparar</span>
          <div className="flex gap-1" role="group" aria-label="Quantidade de mapas">
            {Array.from({ length: MAX_QUADROS }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={quadros.length === n}
                onClick={() => mudarQuantidade(n)}
                className={`h-7 min-w-7 border px-2 text-[13px] font-semibold tabular-nums transition-colors
                  ${quadros.length === n ? 'border-filete bg-filete text-escuro' : 'border-white/30 bg-white/5 text-white hover:bg-white/15'}`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
        <Link
          href="/nota-tecnica/"
          title="Fontes, tratamento e como ler o mapa"
          className="order-2 flex h-7 flex-none items-center gap-1.5 border border-white/30 bg-white/5 px-2.5 text-[13px] font-semibold text-white hover:bg-white/15 desk:order-none"
        >
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <path d="M9.5 1.5H3.5v13h9V4.5zM9.5 1.5v3h3M5.5 8h5M5.5 11h5" />
          </svg>
          Nota técnica
        </Link>
        <div className="order-2 desk:order-none desk:ml-1 desk:border-l desk:border-white/25 desk:pl-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${BASE_PATH}/logos/ippuc.svg`} alt="IPPUC" className="h-[22px] brightness-0 invert desk:h-7" />
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col desk:flex-row">
        {/* botão "Filtros": só no celular */}
        <button
          type="button"
          onClick={() => setFiltrosAbertos((v) => !v)}
          className={`mx-2.5 mt-2.5 flex items-center gap-2 border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-escuro desk:hidden
                      ${filtrosAbertos ? 'border-b-linha' : ''}`}
        >
          Filtros e perímetros
          {ativos > 0 && <span className="bg-escuro px-1.5 text-[10px] font-bold leading-4 text-white">{ativos}</span>}
          <span className="ml-auto text-slate-500">{filtrosAbertos ? '▴' : '▾'}</span>
        </button>

        {/* filtros */}
        <aside
          className={`${filtrosAbertos ? 'block' : 'hidden'} mx-2.5 border border-t-0 border-slate-200 bg-white px-4 pb-3
                      desk:mx-0 desk:w-[288px] desk:flex-none desk:overflow-y-auto desk:overflow-x-hidden desk:border-y-0 desk:border-l-0
                      ${recolhido ? 'desk:hidden' : 'desk:block'}`}
        >
          <div className="flex items-center justify-between border-b border-linha py-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Filtros</span>
            <div className="flex items-center gap-3">
              {ativos > 0 && (
                <button type="button" onClick={limpar} title="Voltar todos os filtros ao padrão"
                        className="text-[11px] font-semibold text-red-600 hover:underline">
                  Limpar filtros
                </button>
              )}
              <button type="button" onClick={() => setRecolhido(true)} title="Esconder a coluna de filtros"
                      className="hidden items-center gap-1 text-xs text-slate-600 hover:text-escuro desk:flex">
                <span aria-hidden>‹</span> Recolher
              </button>
            </div>
          </div>

          <FaixaAnos titulo="Período" min={ANO_INI} max={ANO_FIM} valor={filtros.periodo} onChange={(v) => muda('periodo', v)} />
          <Opcoes<Indicador>
            titulo="Indicador"
            valor={filtros.indicador}
            onChange={(v) => muda('indicador', v)}
            opcoes={[
              ['aberturas', 'Aberturas (alvarás emitidos)'],
              ['fechamentos', 'Fechamentos (baixas)'],
              ['estoque', 'Estoque ativo no fim do período'],
            ]}
          />
          <MultiSelect titulo="Seção CNAE" opcoes={secoesOpcoes} valor={filtros.secoes} onChange={(v) => muda('secoes', v)} />
          <MultiSelect titulo="Atividades estratégicas (Decreto 420)" opcoes={decretoOpcoes} valor={filtros.estrategicas}
                       onChange={(v) => muda('estrategicas', v)} />

          <button
            type="button"
            onClick={() => setMaisAberto((v) => !v)}
            aria-expanded={maisAberto}
            className="flex w-full items-center gap-1.5 border-b border-linha py-3 text-left text-xs font-semibold text-escuro hover:text-destaque"
          >
            {maisAberto ? 'Menos filtros' : 'Mais filtros'}
            {maisAtivos > 0 && <span className="bg-escuro px-1.5 text-[10px] font-bold leading-4 text-white">{maisAtivos}</span>}
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"
                 className={`ml-auto text-slate-500 transition-transform ${maisAberto ? 'rotate-180' : ''}`}>
              <path d="m4 6 4 4 4-4" />
            </svg>
          </button>
          {maisAberto && (
            <>
              <MultiSelect titulo="Atividade detalhada (CNAE)" opcoes={atividadesOpcoes} valor={filtros.atividades}
                           onChange={(v) => muda('atividades', v)} />
              <MultiSelect titulo="Funcionamento" opcoes={TIPOS_LOCAL} valor={filtros.tiposLocal} padrao={PADRAO_TIPOS_LOCAL}
                           busca={false} rotulo={maiuscula}
                           onChange={(v) => muda('tiposLocal', v.length ? v : TIPOS_LOCAL)} />
              <MultiSelect titulo="Tipo de negócio" opcoes={base.cat.tipoNegocio} valor={filtros.tiposNegocio} padrao={base.cat.tipoNegocio}
                           busca={false} rotulo={maiuscula}
                           onChange={(v) => muda('tiposNegocio', v.length ? v : base.cat.tipoNegocio)} />
              <Filtro titulo="Patrimônio (UIP)">
                <Marcar marcado={filtros.soUip} onChange={(v) => muda('soUip', v)}>Somente alvarás em UIP</Marcar>
                <Marcar marcado={mostrarUips} onChange={setMostrarUips}>Mostrar lotes UIP no mapa</Marcar>
              </Filtro>
            </>
          )}

          <Filtro titulo="Perímetros no mapa">
            <div className="grid grid-cols-[repeat(3,auto)] justify-between gap-x-2">
              {opcoesPerimetro.map((o) => (
                <Marcar key={o.valor} title={o.dica} marcado={perimetros.includes(o.valor)}
                        onChange={() => setPerimetros((v) => (v.includes(o.valor) ? v.filter((x) => x !== o.valor) : [...v, o.valor]))}>
                  <span className="inline-block h-0 w-3 flex-none border-t-[3px]" style={{ borderColor: o.cor }} />
                  <span className="whitespace-nowrap">{o.rotulo}</span>
                </Marcar>
              ))}
            </div>
          </Filtro>
          <p className="pt-3 text-[11px] leading-snug text-slate-500">
            Escolha o local no topo de cada mapa. Use a roda do mouse (ou dois dedos) para aproximar e arraste para mover.
          </p>
        </aside>

        {/* coluna recolhida: só a aba para reabrir os filtros (computador) */}
        {recolhido && (
          <button
            type="button"
            onClick={() => setRecolhido(false)}
            title="Mostrar os filtros"
            className="hidden w-9 flex-none flex-col items-center gap-2 border-r border-slate-200 bg-white pt-3 text-xs font-semibold text-slate-600 hover:text-escuro desk:flex"
          >
            <span aria-hidden>›</span>
            <span style={{ writingMode: 'vertical-rl' }} className="uppercase tracking-[0.12em]">Filtros</span>
            {ativos > 0 && <span className="bg-escuro px-1.5 text-[10px] font-bold leading-4 text-white">{ativos}</span>}
          </button>
        )}

        {/* quadros */}
        <main className={`flex min-w-0 flex-1 flex-col gap-2.5 p-2.5 desk:grid desk:gap-2.5 desk:px-3.5 desk:py-3 ${layout.grade}`}>
          {quadros.map((q, i) => {
            const valor = valorDoLocal(base, contagens, q.regiao);
            return (
              <section key={q.id} className={`flex h-[70vh] min-h-[360px] min-w-0 flex-col overflow-hidden border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.06)] desk:h-auto desk:min-h-0 ${layout.spans[i]}`}>
                <div className="flex flex-none items-center gap-2 border-b border-linha px-2.5 py-1.5">
                  <select
                    value={q.regiao}
                    onChange={(e) => mudarQuadro(q.id, { regiao: e.target.value })}
                    aria-label="Local do mapa"
                    className="h-7 min-w-0 max-w-[60%] flex-shrink border border-slate-300 bg-slate-50 px-1.5 text-xs font-semibold text-slate-800 outline-none hover:bg-slate-100 focus:border-escuro"
                  >
                    {grupos.map((g) => (
                      <optgroup key={g.rotulo} label={g.rotulo}>
                        {g.locais.map((l) => (
                          <option key={l} value={l}>{l.replace(/^(SERC|Regional|Bairro) · /, (m) => (m.startsWith('SERC') ? 'SERC · ' : ''))}</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <div
                    className="flex-none whitespace-nowrap text-xs text-suave"
                    title={`${INDICADORES[filtros.indicador]} · ${periodoTxt}: ${fmt(valor)} alvarás neste local, ${pct(valor / contagens.total)} do total de Curitiba`}
                  >
                    <b className="text-[14px] font-semibold tabular-nums text-texto">{fmt(valor)}</b>
                    {q.regiao !== CIDADE_TODA && <span className="ml-1.5 font-semibold text-destaque">{pct(contagens.total ? valor / contagens.total : null)}</span>}
                  </div>
                  <div className="ml-auto flex flex-none items-center gap-1">
                    <button type="button" title="Enquadrar o local" onClick={() => mudarQuadro(q.id, { enquadrar: Date.now() })}
                            className="grid h-7 w-7 place-items-center rounded-md text-suave hover:bg-destaque-claro hover:text-escuro">
                      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M1 5V1h4M9 1h4v4M13 9v4H9M5 13H1V9" /></svg>
                    </button>
                    {quadros.length > 1 && (
                      <button type="button" title="Fechar este mapa" onClick={() => setQuadros((qs) => qs.filter((x) => x.id !== q.id))}
                              className="grid h-7 w-7 place-items-center rounded-md text-lg leading-none text-suave hover:bg-destaque-claro hover:text-escuro">
                        ×
                      </button>
                    )}
                  </div>
                </div>
                <div className="relative min-h-0 flex-1">
                  <Mapa base={base} malha={malha} malhas={malhas} dados={dados} regiao={q.regiao}
                        perimetros={perimetros} mostrarUips={mostrarUips} enquadrar={q.enquadrar} />
                </div>
              </section>
            );
          })}
        </main>
      </div>
    </div>
  );
}
