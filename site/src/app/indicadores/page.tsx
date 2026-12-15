'use client';

// Aba 2: indicadores econômicos ECO-01 a ECO-08. Os números vêm da tabela de valores do projeto
// (public/dados/indicadores.json); as regras de cada tipo de indicador estão em lib/indicadores.ts.

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Filtro, Opcoes } from '../../components/Controles';
import { Legenda, Linhas } from '../../components/Graficos';
import { BotaoDados, CabecalhoPagina, Info, Quadro } from '../../components/Quadro';
import {
  dataBr, Dados, mesBr, mudancas, numero, porcentagem, tempo, valorTexto, type Arquivo, type Escolha, type Periodo, type Ponto,
} from '../../lib/indicadores';
import { baixarJson, type TabelaDados } from '../../lib/tabelas';

export default function Pagina() {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    baixarJson<Arquivo>('indicadores.json').then((a) => setDados(new Dados(a))).catch((e) => setErro(String(e)));
  }, []);
  if (erro) return <div className="grid h-[60vh] place-items-center text-suave">Erro ao carregar os dados: {erro}</div>;
  if (!dados) return <div className="grid h-[60vh] place-items-center text-suave">Carregando os indicadores…</div>;
  return <Painel dados={dados} />;
}

const Select = ({ valor, onChange, opcoes, rotulo, vazio }: { valor: string | null; onChange: (v: string) => void; opcoes: [string, string][]; rotulo: string; vazio?: string }) => (
  <select value={valor ?? ''} onChange={(e) => onChange(e.target.value)} aria-label={rotulo}
          className="h-8 w-full min-w-0 border border-slate-300 bg-slate-50 px-1.5 text-xs font-semibold text-slate-800 outline-none hover:bg-slate-100 focus:border-escuro">
    {vazio && <option value="" disabled>{vazio}</option>}
    {opcoes.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
  </select>
);

function Painel({ dados }: { dados: Dados }) {
  const ids = Object.keys(dados.indicadores);
  const [indicador, setIndicador] = useState(ids[0]);
  const ind = dados.indicadores[indicador];
  const [linhaSel, setLinha] = useState(ind.linhas[0][0]);
  const linha = ind.linhas.some(([l]) => l === linhaSel) ? linhaSel : ind.linhas[0][0];
  const [marco, setMarco] = useState(dados.marcoPrincipal);
  const [escolha, setEscolha] = useState<Escolha>({ atalho: 'todo_periodo', mesDe: null, mesAte: null });
  const [filtrosAbertos, setFiltrosAbertos] = useState(false); // só no celular
  const [recolhido, setRecolhido] = useState(false); // coluna de filtros escondida (computador)

  const periodo = useMemo(() => dados.resolver(escolha), [dados, escolha]);
  const atalho = periodo.atalho ?? '';
  const ano = atalho.startsWith('ano_') ? atalho.slice(4) : '';
  const mudarMarco = (m: string) => {
    setMarco(m);
    if (atalho.startsWith('antes_') || atalho.startsWith('depois_')) setEscolha({ ...escolha, atalho: `${atalho.split('_')[0]}_${m}` });
  };
  const mudarMes = (qual: 'de' | 'ate', mes: string) => {
    let de = qual === 'de' ? mes : periodo.mesDe ?? dados.meses[0];
    let ate = qual === 'ate' ? mes : periodo.mesAte ?? dados.meses[dados.meses.length - 1];
    if (de > ate) { if (qual === 'de') ate = de; else de = ate; }
    setEscolha({ atalho: null, mesDe: de, mesAte: ate });
  };
  const meses: [string, string][] = dados.meses.map((m) => [m, mesBr(m)]);
  const anos = [...dados.periodos.keys()].filter((k) => k.startsWith('ano_')).map((k) => k.slice(4));
  const periodoTxt = periodo.disponivel ? `${periodo.nome}: de ${dataBr(periodo.p0)} a ${dataBr(periodo.p1!)}` : `${periodo.nome}: ainda sem dados`;

  const botao = (id: string, rotulo: string, ativo: boolean) => (
    <button key={id} type="button" aria-pressed={ativo} onClick={() => setEscolha({ ...escolha, atalho: id })}
            className={`h-7 border px-2 text-left text-[11.5px] font-semibold transition-colors
              ${ativo ? 'border-filete bg-filete text-escuro' : 'border-borda bg-white text-destaque hover:bg-destaque-claro'}`}>
      {rotulo}
    </button>
  );

  return (
    <div className="flex min-h-[calc(100dvh-66px)] flex-col desk:h-screen">
      <CabecalhoPagina titulo="Indicadores econômicos" nota="indicadores" subtitulo={`Alvarás comerciais emitidos até ${dataBr(dados.fim)}`} />
      <div className="flex min-h-0 flex-1 flex-col desk:flex-row">
        <button type="button" onClick={() => setFiltrosAbertos((v) => !v)} aria-expanded={filtrosAbertos}
                className="mx-2.5 mt-2.5 flex items-center gap-2 border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-escuro desk:hidden">
          Indicador e período <span className="ml-auto text-slate-500">{filtrosAbertos ? '▴' : '▾'}</span>
        </button>

        {/* filtros na coluna da esquerda, na ordem do painel original: indicador, linha, marco e período */}
        <aside className={`${filtrosAbertos ? 'block' : 'hidden'} mx-2.5 border border-t-0 border-slate-200 bg-white px-4 pb-3
                           desk:mx-0 desk:w-[288px] desk:flex-none desk:overflow-y-auto desk:border-y-0 desk:border-l-0 ${recolhido ? 'desk:hidden' : 'desk:block'}`}>
          <div className="flex items-center justify-between border-b border-linha py-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Filtros</span>
            <button type="button" onClick={() => setRecolhido(true)} title="Esconder a coluna de filtros"
                    className="hidden items-center gap-1 text-xs text-slate-600 hover:text-escuro desk:flex">
              <span aria-hidden>‹</span> Recolher
            </button>
          </div>
          <Opcoes titulo="Indicador" valor={indicador} onChange={setIndicador}
                  opcoes={ids.map((id) => [id, dados.indicadores[id].nome] as [string, string])} />
          <Opcoes titulo="Linha" valor={linha} onChange={setLinha} opcoes={ind.linhas} />
          <Filtro titulo="Marco">
            <Select rotulo="Marco" valor={marco} onChange={mudarMarco} opcoes={dados.marcos.map((m) => [m.id, `${m.nome} (${dataBr(m.data)})`])} />
          </Filtro>
          <Filtro titulo="Período">
            <div className="grid grid-cols-2 gap-x-2 text-[11px] text-suave">
              <label>De<Select rotulo="Mês inicial" valor={periodo.mesDe} vazio="—" onChange={(v) => mudarMes('de', v)} opcoes={meses} /></label>
              <label>Até<Select rotulo="Mês final" valor={periodo.mesAte} vazio="—" onChange={(v) => mudarMes('ate', v)} opcoes={meses} /></label>
            </div>
            <div className="mb-1 mt-2.5 text-[11px] text-suave">Atalhos</div>
            <div className="grid grid-cols-2 gap-1">
              {botao('todo_periodo', 'Todo o período', atalho === 'todo_periodo')}
              {botao('ultimos_meses', dados.periodos.get('ultimos_meses')!.nome, atalho === 'ultimos_meses')}
              {botao(`antes_${marco}`, 'Antes do marco', atalho.startsWith('antes_'))}
              {botao(`depois_${marco}`, 'Depois do marco', atalho.startsWith('depois_'))}
              <select value={ano} onChange={(e) => setEscolha({ ...escolha, atalho: `ano_${e.target.value}` })} aria-label="Um ano"
                      className={`col-span-2 h-7 border px-1 text-[11.5px] font-semibold outline-none ${ano ? 'border-filete bg-filete text-escuro' : 'border-borda bg-white text-destaque hover:bg-destaque-claro'}`}>
                <option value="" disabled>Um ano</option>
                {anos.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
            <p className={`mt-2 text-[11px] leading-snug ${periodo.disponivel ? 'text-slate-600' : 'text-amber-800'}`}>{periodoTxt}</p>
          </Filtro>
        </aside>
        {recolhido && (
          <button type="button" onClick={() => setRecolhido(false)} title="Mostrar os filtros"
                  className="hidden w-9 flex-none flex-col items-center gap-2 border-r border-slate-200 bg-white pt-3 text-xs font-semibold text-slate-600 hover:text-escuro desk:flex">
            <span aria-hidden>›</span>
            <span style={{ writingMode: 'vertical-rl' }} className="uppercase tracking-[0.12em]">Filtros</span>
          </button>
        )}

        <Corpo dados={dados} indicador={indicador} linha={linha} periodo={periodo} marco={marco} />
      </div>
    </div>
  );
}

function Corpo({ dados, indicador, linha, periodo, marco }: { dados: Dados; indicador: string; linha: string; periodo: Periodo; marco: string }) {
  const ind = dados.indicadores[indicador];
  const tipo = ind.tipo, razao = dados.razao(indicador) || tipo === 'permanencia';
  const resumo = dados.resumo(indicador, linha, periodo, marco);
  const [pontos, aviso] = dados.pontos(indicador, linha, periodo, marco);
  const separada = dados.painel.area_com_grafico_proprio;
  const dois = pontos && ind.areas.length > 1 && pontos.has(separada);
  const m = dados.marco(marco);
  const tabela = tabelaDados(dados, indicador, linha, periodo, marco);
  const fmt = (v: number) => (razao ? v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : numero(v));

  const grafico = (areas: string[], titulo?: string) => {
    const ps = areas.map((a) => pontos!.get(a)!);
    const base = ps[ps.length - 1];
    const x = base.map((p) => tempo(p.x));
    const n = base.length;
    const meses = n ? (+base[n - 1].mes.slice(0, 4) - +base[0].mes.slice(0, 4)) * 12 + (+base[n - 1].mes.slice(5) - +base[0].mes.slice(5)) : 0;
    let ticks: { valor: number; rotulo: string }[] | undefined;
    if (n > dados.painel.meses_com_pontos) {
      const passo = meses > dados.painel.meses_rotulo_por_ano ? 12 : meses > 18 ? 6 : 3;
      ticks = base.filter((p) => (+p.mes.slice(5) - 1) % passo === 0).map((p) => ({ valor: tempo(`${p.mes}-01`), rotulo: passo === 12 ? p.mes.slice(0, 4) : mesBr(p.mes) }));
    }
    const rotulo = (t: number) => {
      const i = x.indexOf(t);
      const p = base[i];
      return p ? (tipo === 'permanencia' ? dataBr(p.x) : `${p.rotulo}${p.aviso}`) : '';
    };
    return (
      <Linhas key={areas.join()} x={x} preencher titulo={titulo}
              series={areas.map((a, k) => ({ nome: a, cor: dados.cor(a), valores: ps[k].map((p) => p.valor) }))}
              valorDica={razao ? (k, i) => `${porcentagem(ps[k][i].valor!)} (${numero(ps[k][i].num)} de ${numero(ps[k][i].den)})` : undefined}
              rotuloX={rotulo} ticksX={ticks} formato={fmt} sufixo={razao ? '%' : ''} desdeZero={tipo !== 'permanencia'}
              marco={tipo !== 'permanencia' && n && x[0] < tempo(m.data) && tempo(m.data) <= x[n - 1] ? { x: tempo(m.data), rotulo: m.nome } : null} />
    );
  };

  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col gap-2.5 p-2.5 desk:overflow-y-auto desk:px-3.5 desk:py-3">
      <div className="flex items-start gap-2">
        <h2 className="text-[15px] font-bold leading-snug text-escuro">{indicador} · {ind.nome}</h2>
        <Info titulo="Como o indicador é calculado">
          <p>{ind.formula || SEM_FORMULA}</p>
          <p className="text-suave">Tipo: {{ contagem: 'contagem (soma dos meses)', razao: 'razão (soma dos numeradores ÷ soma dos denominadores)', sobrevivencia: 'sobrevivência', permanencia: 'permanência a partir do marco' }[tipo]}</p>
        </Info>
      </div>
      <div className={`grid gap-2.5 ${resumo.length > 1 ? 'sm:grid-cols-3' : 'sm:grid-cols-1 sm:max-w-sm'}`}>
        {resumo.map(([area, valor, sub]) => (
          <div key={area} className="border border-slate-200 border-t-[3px] bg-white px-3 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.06)]" style={{ borderTopColor: dados.cor(area) }}>
            <div className="flex items-center gap-1.5 text-[12px] font-semibold text-tinta">
              <span className="inline-block h-2.5 w-2.5" style={{ background: dados.cor(area) }} />{area}
            </div>
            <div className="text-[24px] font-bold leading-tight tabular-nums text-escuro">{valor}</div>
            <div className="text-[11px] leading-snug text-suave">{sub}</div>
          </div>
        ))}
      </div>

      <div className="grid flex-[1_0_auto] gap-2.5 xl:grid-cols-[minmax(0,1fr)_300px]">
        <Quadro titulo={tipo === 'permanencia' ? `Permanência dia a dia desde o marco ${m.nome}` : 'Evolução mês a mês'} className={dois ? 'min-h-[500px]' : 'min-h-[400px]'}
                acoes={tabela && <BotaoDados tabela={tabela} arquivo={`${indicador}_${linha}`} />}>
          <div className="flex h-full flex-col">
          {!pontos ? (
            <div className="grid flex-1 place-items-center px-6 text-center text-sm text-suave">{aviso}</div>
          ) : (
            <>
              {ind.areas.length > 1 && <Legenda itens={ind.areas.map((a) => ({ nome: a, cor: dados.cor(a), linha: true }))} />}
              <div className="min-h-[200px] flex-1">{grafico(ind.areas, dois ? 'Todas as áreas, na mesma escala' : undefined)}</div>
              {dois && <div className="mt-2 min-h-[180px] flex-1 border-t border-linha pt-2">{grafico([separada], `Só o ${separada}, na escala própria`)}</div>}
            </>
          )}
          </div>
        </Quadro>
        <Observacoes dados={dados} pontos={pontos} aviso={aviso} tipo={tipo} />
      </div>

      {/* só o que muda com o período; a fórmula e as notas fixas ficam na nota técnica, e a tabela, no botão "Dados" */}
      <NotasDoPeriodo dados={dados} indicador={indicador} linha={linha} periodo={periodo} marco={marco} />
    </main>
  );
}

const SEM_FORMULA = 'A planilha do IPPUC não traz a fórmula deste indicador.';

function Observacoes({ dados, pontos, aviso, tipo }: { dados: Dados; pontos: Map<string, Ponto[]> | null; aviso: string | null; tipo: string }) {
  const j = dados.painel.janela;
  let como: string | null = null;
  const inteiros = pontos ? [...pontos.values()][0].filter((p) => p.completo).length : 0;
  if (pontos && inteiros >= 2 * j) {
    const valor = tipo === 'contagem' ? 'a média por mês' : tipo === 'permanencia' ? 'a média' : 'a porcentagem';
    como = `As maiores mudanças de patamar: ${valor} dos ${j} meses a partir do mês indicado, comparada com a dos ${j} meses antes.`;
  } else if (pontos && inteiros >= 2) como = `Com menos de ${2 * j} meses inteiros no período: a maior mudança de um mês para o seguinte.`;
  if (como && tipo !== 'permanencia') como += ' Os meses incompletos ficam de fora.';
  return (
    <section className="border border-slate-200 border-t-[3px] border-t-destaque bg-white px-3.5 py-3 text-[12.5px] shadow-[0_1px_2px_rgba(15,23,42,0.06)]">
      <h2 className="mb-1.5 text-[14px] font-bold text-escuro">Observações</h2>
      {!pontos ? <p className="text-suave">{aviso}</p> : !como ? <p className="text-suave">Poucos meses inteiros no período para apontar mudanças.</p> : (
        <>
          <p className="mb-2 text-[11.5px] leading-snug text-suave">{como}</p>
          {[...pontos.entries()].map(([area, ps]) => {
            const itens = mudancas(ps, tipo as never, j, dados.painel.quantas);
            return (
              <div key={area} className="mb-2.5">
                <div className="mb-0.5 flex items-center gap-1.5 font-semibold text-tinta">
                  <span className="inline-block h-2.5 w-2.5" style={{ background: dados.cor(area) }} />{area}
                </div>
                <ul className="list-disc space-y-0.5 pl-5 leading-snug text-texto">
                  {(itens.length ? itens : ['Sem mudanças no período.']).map((t) => <li key={t}>{t}</li>)}
                </ul>
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}

type Props = { dados: Dados; indicador: string; linha: string; periodo: Periodo; marco: string };

/** O que vale só para o período escolhido: aviso do período, alvarás deixados de fora e o último mês incompleto. */
function NotasDoPeriodo({ dados, indicador, linha, periodo, marco }: Props) {
  const ind = dados.indicadores[indicador];
  const itens: ReactNode[] = [];
  const porArea = (m: Map<string, number | null>) => ind.areas.map((a) => `${a} ${numero(m.get(a) ?? 0)}`).join('; ');
  if (periodo.observacao) itens.unshift(<b key="p" className="font-semibold text-amber-800">Período: {periodo.observacao}.</b>);
  if (ind.tipo === 'permanencia') {
    const [c] = dados.curva(indicador, linha, marco, periodo);
    if (c?.length) {
      const fora = new Map<string, number | null>();
      for (const v of c) if (!fora.has(v.area)) fora.set(v.area, v.deixados_de_fora);
      const m = dados.marco(marco);
      itens.unshift(`Dos alvarás emitidos antes do marco ${m.nome} (${dataBr(m.data)}), deixados de fora por um valor anormal numa coluna que o indicador usa: ${porArea(fora)}.`);
    }
  } else if (periodo.disponivel) {
    const s = dados.somar(indicador, linha, periodo);
    itens.unshift([...s.values()].some((v) => v.fora)
      ? `Neste período, alvarás deixados de fora por um valor anormal numa coluna que o indicador usa: ${porArea(new Map([...s].map(([k, v]) => [k, v.fora])))}.`
      : 'Neste período, nenhum alvará ficou de fora por valor anormal.');
  }
  const ultimo = dados.pedacos[dados.pedacos.length - 1];
  if (periodo.disponivel && periodo.p1 === dados.fim && !ultimo.completo_nos_dados)
    itens.push(`O último mês (${mesBr(ultimo.mes)}) vai só até ${dataBr(dados.fim)}, a última data dos dados.`);
  return (
    <section className="flex-none border border-slate-200 bg-white px-3.5 py-2.5 text-[12px] leading-relaxed text-texto">
      <h2 className="text-[13px] font-semibold text-escuro">Notas do período</h2>
      {itens.length > 0 && <ul className="list-disc pl-5">{itens.map((t, i) => <li key={i}>{t}</li>)}</ul>}
      <p className="text-suave">
        A fórmula e as notas completas de cada indicador estão na{' '}
        <Link href="/notas/#indicadores-lista" className="font-semibold text-destaque hover:underline">nota técnica</Link>.
      </p>
    </section>
  );
}

/** A tabela mês a mês (ou dia a dia, na permanência), com os alvarás deixados de fora: botão "Dados" e CSV. */
function tabelaDados(dados: Dados, indicador: string, linha: string, periodo: Periodo, marco: string): TabelaDados | null {
  const ind = dados.indicadores[indicador];
  const areas = ind.areas;
  if (!periodo.disponivel) return null;
  if (ind.tipo === 'permanencia') {
    const [c] = dados.curva(indicador, linha, marco, periodo);
    if (!c) return null;
    const dias = [...new Set(c.map((v) => v.ultimo_dia))].sort();
    return {
      colunas: ['Dia', ...areas.flatMap((a) => [`${a}: abertos no marco`, `${a}: ainda abertos`, `${a}: %`, `${a}: deixados de fora`])],
      linhas: dias.map((dia) => [dataBr(dia), ...areas.flatMap((a) => {
        const v = c.find((x) => x.area === a && x.ultimo_dia === dia);
        return [numero(v?.denominador ?? 0), numero(v?.numerador ?? 0), valorTexto(true, v?.numerador ?? null, v?.denominador ?? null), numero(v?.deixados_de_fora ?? 0)];
      })]),
    };
  }
  const razao = dados.razao(indicador);
  const dentro = dados.noPeriodo(indicador, linha, periodo);
  const chaves = [...new Map(dentro.map((v) => [v.primeiro_dia, v])).values()].sort((a, b) => (a.primeiro_dia < b.primeiro_dia ? -1 : 1));
  const anos = dados.linhasConfig[linha]?.anos;
  const titulos = ind.tipo === 'sobrevivencia' ? (a: string) => [`${a}: ainda abertos`, `${a}: completaram ${anos} anos`, `${a}: %`]
    : razao ? (a: string) => [`${a}: numerador`, `${a}: denominador`, `${a}: %`] : (a: string) => [a];
  return {
    colunas: ['Mês', 'Dias', ...areas.flatMap((a) => [...titulos(a), `${a}: deixados de fora`])],
    linhas: chaves.map((k) => [mesBr(k.mes), k.parte, ...areas.flatMap((a) => {
      const v = dentro.filter((x) => x.area === a && x.primeiro_dia === k.primeiro_dia);
      const n = v.reduce((s, x) => s + (x.numerador ?? 0), 0), dd = v.reduce((s, x) => s + (x.denominador ?? 0), 0);
      const fora = numero(v.reduce((s, x) => s + (x.deixados_de_fora ?? 0), 0));
      return razao ? [numero(n), numero(dd), valorTexto(true, n, dd), fora] : [numero(n), fora];
    })]),
  };
}
