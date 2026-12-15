'use client';

// Página do mapa: filtros e perímetros à esquerda; à direita de 1 a 6 quadros de mapa lado a lado
// (como no ParanáChuva), cada um mostrando um local de Curitiba. Os filtros valem para todos os quadros; o período pode ser
// o mesmo em todos (vinculado) ou um para cada quadro.
// Tudo é calculado no navegador.

import dynamic from 'next/dynamic';
import { BotaoNota } from '../../components/Quadro';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FaixaAnos, Filtro, Marcar, MultiSelect, Opcoes, PontoCvco } from '../../components/Controles';
import {
  CIDADE_TODA, contarPorLocal, filtrosPadrao, fmt, INDICADORES, mascaraBase, nomeNegocio, PADRAO_TIPOS_LOCAL, pct, valorDoLocal,
  type Contagens, type Filtros, type Indicador,
} from '../../lib/calculo';
import { montarMalhas, prepararCalor, type DadosCalor } from '../../lib/calor';
import { carregarCvcos, contarCvcos, GRUPOS_CVCO, type Cvcos } from '../../lib/cvco';
import { ANO_FIM, ANO_INI, BASE_PATH, carregarBase, carregarMalha, type Base, type Malha } from '../../lib/dados';
import { CORES_SUBSETOR, COR_SERC } from '../../lib/cores';

// o MapLibre só roda no navegador
const Mapa = dynamic(() => import('../../components/Mapa'), { ssr: false });

const GUARDA = 'aba3-estado'; // filtros e quadros mantidos ao recarregar a página
const MAX_QUADROS = 6;
const TODOS_CVCO = GRUPOS_CVCO.map((_, i) => i);
const TIPOS_LOCAL = ['local', 'apoio', 'remoto'];
const maiuscula = (t: string) => t.charAt(0) + t.slice(1).toLowerCase();
// locais sugeridos ao acrescentar um quadro (o primeiro que ainda não estiver aberto)
const SUGESTOES = [CIDADE_TODA, 'SERC', 'Regional · Matriz', 'Bairro · Centro', 'Bairro · Batel', 'Bairro · Água Verde', 'Restante da cidade'];

// o que aparece nos mapas
type Visao = 'calor' | 'cvco' | 'ambos';
const VISOES: [Visao, string, string][] = [
  ['calor', 'Mapa de calor', 'Só a concentração de alvarás comerciais'],
  ['cvco', 'CVCOs', 'Só as obras concluídas (CVCO), em pontos'],
  ['ambos', 'Os dois', 'Os CVCOs em pontos por cima do mapa de calor'],
];

type Anos = [number, number];
const chaveAnos = ([a, b]: Anos) => `${a}-${b}`;
const TODOS_OS_ANOS = Array.from({ length: ANO_FIM - ANO_INI + 1 }, (_, i) => ANO_INI + i);

interface Quadro {
  id: number;
  regiao: string;
  periodo: Anos; // só vale com o período desvinculado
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
  // CVCOs em pontos: os dados só são baixados quando a pessoa escolhe uma visão com eles
  const [visao, setVisao] = useState<Visao>(salvo?.visao ?? 'calor');
  const mostrarCvcos = visao !== 'calor', mostrarCalor = visao !== 'cvco';
  const [gruposCvco, setGruposCvco] = useState<number[]>(salvo?.gruposCvco ?? TODOS_CVCO);
  const [cvcos, setCvcos] = useState<Cvcos | null>(null);
  const [erroCvcos, setErroCvcos] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    if (!mostrarCvcos || cvcos) return;
    setErroCvcos(false);
    carregarCvcos().then(setCvcos).catch(() => setErroCvcos(true));
  }, [mostrarCvcos, cvcos, tentativa]);
  const [vincular, setVincular] = useState<boolean>(salvo?.vincular ?? true); // o mesmo período em todos os mapas
  const [quadros, setQuadros] = useState<Quadro[]>(
    () => (salvo?.quadros as string[] | undefined)?.map((regiao, i) => ({ id: i + 1, regiao, periodo: salvo?.periodos?.[i] ?? filtros.periodo, enquadrar: 0 }))
      ?? [{ id: 1, regiao: CIDADE_TODA, periodo: filtros.periodo, enquadrar: 0 }],
  );
  const [filtrosAbertos, setFiltrosAbertos] = useState(false); // só no celular
  const [recolhido, setRecolhido] = useState(false); // coluna de filtros escondida (computador)
  const [maisAberto, setMaisAberto] = useState(false);

  useEffect(
    () => sessionStorage.setItem(GUARDA, JSON.stringify({ filtros, perimetros, visao, gruposCvco, vincular, quadros: quadros.map((q) => q.regiao), periodos: quadros.map((q) => q.periodo) })),
    [filtros, perimetros, visao, gruposCvco, vincular, quadros],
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
        novos.push({ id: ++id, regiao, periodo: vincular ? filtros.periodo : qs[0].periodo, enquadrar: 0 });
      }
      return novos;
    });
  const mudarQuadro = (id: number, q: Partial<Quadro>) => setQuadros((qs) => qs.map((x) => (x.id === id ? { ...x, ...q } : x)));

  // ---- período: vinculado (o da coluna de filtros, igual em todos) ou um por quadro
  const periodoDe = (q: Quadro): Anos => (vincular ? filtros.periodo : q.periodo);
  const mudarPeriodo = (q: Quadro, v: Anos) => (vincular ? muda('periodo', v) : mudarQuadro(q.id, { periodo: v }));
  const mudarVinculo = (v: boolean) => {
    if (v) muda('periodo', quadros[0].periodo); // ao vincular, todos seguem o primeiro mapa
    else setQuadros((qs) => qs.map((q) => ({ ...q, periodo: filtros.periodo })));
    setVincular(v);
  };
  useEffect(() => {
    if (quadros.length === 1 && !vincular) mudarVinculo(true); // com um mapa só, o período é o da coluna de filtros
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quadros.length]);
  const chaves = [...new Set(quadros.map((q) => chaveAnos(periodoDe(q))))].join(' ');

  // ---- contas (no navegador): uma vez por período aberto, compartilhadas pelos quadros que o usam
  const malhas = useMemo(() => montarMalhas(base), [base]);
  const mascara = useMemo(
    () => mascaraBase(base, filtros),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base, filtros.secoes, filtros.estrategicas, filtros.atividades, filtros.tiposLocal, filtros.tiposNegocio, filtros.soUip],
  );
  const feitas = useRef<{ de: unknown[]; porPeriodo: Map<string, { dados: DadosCalor; contagens: Contagens }> }>({ de: [], porPeriodo: new Map() });
  const contas = useMemo(() => {
    const t0 = performance.now();
    const de = [base, malhas, mascara, filtros.indicador];
    const antes = feitas.current.de.every((x, i) => x === de[i]) ? feitas.current.porPeriodo : new Map(); // mudou um filtro: refaz tudo
    const porPeriodo: typeof antes = new Map();
    for (const q of quadros) {
      const periodo = periodoDe(q), k = chaveAnos(periodo);
      if (porPeriodo.has(k)) continue;
      const f = { ...filtros, periodo };
      porPeriodo.set(k, antes.get(k) ?? { dados: prepararCalor(base, malhas, mascara, f), contagens: contarPorLocal(base, mascara, f) });
    }
    feitas.current = { de, porPeriodo };
    window.__tempos = { ...(window.__tempos || {}), contas_ms: Math.round((performance.now() - t0) * 10) / 10 };
    return porPeriodo;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, malhas, mascara, filtros.indicador, chaves]);

  // CVCOs por local e período
  const cvcosPorLocal = useMemo(() => {
    const r = new Map<string, number[]>();
    if (cvcos && mostrarCvcos)
      for (const q of quadros) for (const local of [CIDADE_TODA, q.regiao]) {
        const p = periodoDe(q);
        r.set(`${local}|${chaveAnos(p)}`, contarCvcos(cvcos, base, local, p));
      }
    return r;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cvcos, mostrarCvcos, quadros, base, chaves]);
  const cvcosDe = (local: string, p: Anos) => cvcosPorLocal.get(`${local}|${chaveAnos(p)}`);
  const cvcosCidade = cvcosDe(CIDADE_TODA, periodoDe(quadros[0]));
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
  // na visão só de CVCOs, os filtros dos alvarás não valem e não são contados
  const ativos = [
    quadros.some((q) => chaveAnos(periodoDe(q)) !== chaveAnos(padrao.periodo)),
    mostrarCvcos && gruposCvco.length < TODOS_CVCO.length,
    ...(mostrarCalor ? [filtros.indicador !== padrao.indicador, filtros.secoes.length > 0, filtros.estrategicas.length > 0] : [mostrarUips]),
  ].filter(Boolean).length + (mostrarCalor ? maisAtivos : 0);
  const limpar = () => {
    setFiltros(padrao);
    setVincular(true);
    setMostrarUips(false);
    setGruposCvco(TODOS_CVCO);
  };

  const opcoesPerimetro = [
    { valor: 'serc', rotulo: 'SERC', cor: COR_SERC, dica: 'Setor Especial da Região Central (perímetro oficial do IPPUC)' },
    ...subsetores.map((s) => ({ valor: `sub:${s.nome}`, rotulo: s.sigla!, cor: CORES_SUBSETOR[s.nome] ?? '#555', dica: `${s.nome} (perímetro oficial do IPPUC)` })),
    { valor: 'regionais', rotulo: 'Regionais', cor: '#5f6d66', dica: 'Divisa das 10 administrações regionais (IPPUC)' },
  ];
  const layout = arranjo(quadros.length);

  return (
    <div className="flex min-h-[calc(100dvh-66px)] flex-col desk:h-screen">
      {/* cabeçalho */}
      <header className="flex flex-none flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-borda bg-white px-3.5 py-2.5 text-escuro desk:h-[54px] desk:flex-nowrap desk:gap-3 desk:px-5 desk:py-0">
        <div className="flex-auto text-base font-bold tracking-tight desk:flex-none desk:text-lg">Mapa interativo</div>
        <div className="order-3 w-full text-xs text-suave desk:order-none desk:hidden desk:w-auto desk:text-[13px] xl:block">
          {{ calor: 'Alvarás comerciais de Curitiba', cvco: 'Obras concluídas (CVCO) em Curitiba', ambos: 'Alvarás comerciais e obras concluídas (CVCO) de Curitiba' }[visao]}
        </div>
        <div className="order-4 flex items-center gap-2 desk:order-none desk:ml-auto">
          <span className="text-xs text-suave">Ver</span>
          <div className="flex gap-1" role="group" aria-label="O que mostrar no mapa">
            {VISOES.map(([v, rotulo, dica]) => (
              <button key={v} type="button" title={dica} aria-pressed={visao === v} onClick={() => setVisao(v)}
                      className={`h-7 whitespace-nowrap border px-2.5 text-[13px] font-semibold transition-colors
                        ${visao === v ? 'border-filete bg-filete text-escuro' : 'border-borda bg-white text-destaque hover:bg-destaque-claro'}`}>
                {rotulo}
              </button>
            ))}
          </div>
        </div>
        <div className="order-5 flex items-center gap-2 desk:order-none desk:ml-2">
          <span className="text-xs text-suave" title="Quantos mapas mostrar lado a lado, para comparar locais">Comparar</span>
          <div className="flex gap-1" role="group" aria-label="Quantidade de mapas">
            {Array.from({ length: MAX_QUADROS }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={quadros.length === n}
                onClick={() => mudarQuantidade(n)}
                className={`h-7 min-w-7 border px-2 text-[13px] font-semibold tabular-nums transition-colors
                  ${quadros.length === n ? 'border-filete bg-filete text-escuro' : 'border-borda bg-white text-destaque hover:bg-destaque-claro'}`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
        <BotaoNota secao="mapa" className="order-2 desk:order-none" />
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

          {vincular ? (
            <FaixaAnos titulo="Período" min={ANO_INI} max={ANO_FIM} valor={filtros.periodo} onChange={(v) => muda('periodo', v)} />
          ) : (
            <Filtro titulo="Período">
              <p className="text-[11px] leading-snug text-slate-600">Cada mapa tem o seu período, escolhido no canto de cima dele.</p>
            </Filtro>
          )}
          {quadros.length > 1 && (
            <div className="border-b border-linha py-2">
              <Marcar marcado={vincular} onChange={mudarVinculo} title="Desmarque para comparar períodos diferentes, um em cada mapa">
                Vincular o período de todos os mapas
              </Marcar>
            </div>
          )}
          {mostrarCvcos && (
            <Filtro titulo="Obras concluídas (CVCO)">
              {erroCvcos ? (
                <p className="text-[11px] text-amber-800">
                  Não foi possível baixar os CVCOs.{' '}
                  <button type="button" onClick={() => setTentativa((n) => n + 1)} className="font-semibold underline">Tentar de novo</button>
                </p>
              ) : !cvcosCidade ? (
                <p className="mt-1 text-[11px] text-slate-500">Carregando os CVCOs…</p>
              ) : (
                <div>
                  {GRUPOS_CVCO.map((g, k) => (
                    <Marcar key={g} marcado={gruposCvco.includes(k)}
                            onChange={(m) => setGruposCvco(TODOS_CVCO.filter((x) => (x === k ? m : gruposCvco.includes(x))))}>
                      <PontoCvco grupo={k} />
                      <span className="min-w-0 flex-1 leading-tight">{g}</span>
                      {vincular && <span className="tabular-nums text-slate-500">{fmt(cvcosCidade[k])}</span>}
                    </Marcar>
                  ))}
                  <p className="mt-1.5 flex items-start gap-1.5 text-[11px] leading-snug text-slate-500">
                    <span className="pt-0.5"><PontoCvco vazado /></span>
                    Vazado, de perto: posição aproximada, pela quadra.
                  </p>
                  <p className="mt-1 text-[11px] leading-snug text-slate-500">
                    Cada ponto é uma obra concluída. {vincular ? 'Números de Curitiba no período (a base começa em 2016).' : 'Os números de cada mapa estão na legenda dele (a base começa em 2016).'}{mostrarCalor && ' Os filtros de alvarás, abaixo, não mudam os CVCOs.'}
                  </p>
                </div>
              )}
            </Filtro>
          )}

          {mostrarCalor ? (
            <>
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
                               busca={false} rotulo={nomeNegocio}
                               onChange={(v) => muda('tiposNegocio', v.length ? v : base.cat.tipoNegocio)} />
                  <Filtro titulo="Patrimônio (UIP)">
                    <Marcar marcado={filtros.soUip} onChange={(v) => muda('soUip', v)}>Somente alvarás em UIP</Marcar>
                    <Marcar marcado={mostrarUips} onChange={setMostrarUips}>Mostrar lotes UIP no mapa</Marcar>
                  </Filtro>
                </>
              )}
            </>
          ) : (
            <Filtro titulo="Patrimônio (UIP)">
              <Marcar marcado={mostrarUips} onChange={setMostrarUips}>Mostrar lotes UIP no mapa</Marcar>
            </Filtro>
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
            const periodo = periodoDe(q), [a, b] = periodo;
            const { dados, contagens } = contas.get(chaveAnos(periodo))!;
            const anos = a === b ? `${a}` : `${a}–${b}`;
            const periodoTxt = filtros.indicador === 'estoque' ? `fim de ${b}` : anos;
            // alvarás do local ou, na visão só de CVCOs, as obras concluídas dos usos marcados
            const soma = (c?: number[]) => c && gruposCvco.reduce((s, k) => s + c[k], 0);
            const valor = mostrarCalor ? valorDoLocal(base, contagens, q.regiao) : soma(cvcosDe(q.regiao, periodo));
            const total = mostrarCalor ? contagens.total : soma(cvcosDe(CIDADE_TODA, periodo));
            const oQue = mostrarCalor ? `${INDICADORES[filtros.indicador]} · ${periodoTxt}` : `Obras concluídas · ${anos}`;
            const unidade = mostrarCalor ? 'alvarás' : 'CVCOs';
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
                    title={valor == null ? undefined : `${oQue}: ${fmt(valor)} ${unidade} neste local, ${pct(total ? valor / total : null)} do total de Curitiba`}
                  >
                    <b className="text-[14px] font-semibold tabular-nums text-texto">{valor == null ? '…' : fmt(valor)}</b>
                    {!mostrarCalor && <span className="ml-1">CVCOs</span>}
                    {q.regiao !== CIDADE_TODA && valor != null && <span className="ml-1.5 font-semibold text-destaque">{pct(total ? valor / total : null)}</span>}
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
                  <Mapa base={base} malha={malha} malhas={malhas} dados={dados} regiao={q.regiao} mostrarCalor={mostrarCalor}
                        perimetros={perimetros} mostrarUips={mostrarUips} enquadrar={q.enquadrar}
                        cvcos={mostrarCvcos ? cvcos : null} gruposCvco={gruposCvco} periodo={periodo}
                        contagemCvco={cvcosDe(q.regiao, periodo) ?? null} />
                  {quadros.length > 1 && (
                    <PeriodoDoMapa valor={periodo} vinculado={vincular} onChange={(v) => mudarPeriodo(q, v)} onVincular={() => mudarVinculo(!vincular)} />
                  )}
                </div>
              </section>
            );
          })}
        </main>
      </div>
    </div>
  );
}

/** Período no canto do mapa, ao comparar: o elo mostra se ele vale para todos (vinculado) ou só para este mapa. */
function PeriodoDoMapa({ valor: [a, b], vinculado, onChange, onVincular }: {
  valor: Anos; vinculado: boolean; onChange: (v: Anos) => void; onVincular: () => void;
}) {
  const ano = (rotulo: string, v: number, mudar: (n: number) => void) => (
    <select value={v} aria-label={rotulo} onChange={(e) => mudar(+e.target.value)}
            className="h-6 border-0 bg-transparent text-[11.5px] font-semibold tabular-nums text-slate-800 outline-none hover:bg-slate-100 focus-visible:ring-1 focus-visible:ring-escuro">
      {TODOS_OS_ANOS.map((x) => <option key={x} value={x}>{x}</option>)}
    </select>
  );
  const dica = vinculado ? 'Período vinculado: vale para todos os mapas. Clique para cada mapa ter o seu' : 'Período só deste mapa. Clique para vincular todos os mapas';
  return (
    <div className="absolute left-2 top-2 z-[5] flex items-center border border-borda bg-white/90 shadow-sm">
      <button type="button" onClick={onVincular} aria-pressed={vinculado} aria-label="Vincular o período de todos os mapas" title={dica}
              className={`grid h-6 w-6 place-items-center border-r border-borda ${vinculado ? 'bg-filete text-escuro' : 'text-slate-500 hover:bg-destaque-claro hover:text-escuro'}`}>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
          <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
          {!vinculado && <path d="M4 4l16 16" />}
        </svg>
      </button>
      {ano('Ano inicial deste mapa', a, (n) => onChange([n, Math.max(n, b)]))}
      <span className="text-[11px] text-suave">a</span>
      {ano('Ano final deste mapa', b, (n) => onChange([Math.min(a, n), n]))}
    </div>
  );
}
