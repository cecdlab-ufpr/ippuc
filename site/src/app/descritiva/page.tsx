'use client';

// Aba 1: estatística descritiva. Mesmas contas do painel original (painel 1/painel/app_dash.py),
// feitas no navegador a partir das tabelas agregadas de public/dados/descritiva.json.

import { nomeNegocio } from '../../lib/calculo';
import { CIANO, CIANO_CLARO, COR_RESTO, COR_SERC, LARANJA, PRETO, ROXO, VERDE } from '../../lib/cores';
import { useEffect, useMemo, useState } from 'react';
import { FaixaAnos, Marcar } from '../../components/Controles';
import { Barras, Colunas, Halteres, Legenda, Linhas } from '../../components/Graficos';
import { Alternar, BotaoDados, CabecalhoPagina, Cartao, Info, Quadro } from '../../components/Quadro';
import { baixarJson, decodificar, num, pct, soma, somarPor, type TabelaCompacta, type TabelaDados } from '../../lib/tabelas';

interface Con { base: string; ano: number; recorte: string; uso: string; documentos: number; area_m2: number; unidades_residenciais: number }
interface Emi { ano: number; recorte: string; tipo: string; tipo_negocio: string; decreto_420: string; atividade: string; alvaras: number }
interface Fec { ano: number; recorte: string; tipo: string; tipo_negocio: string; alvaras: number }
interface Sit { situacao: string; recorte: string; tipo: string; tipo_negocio: string; alvaras: number }
interface Lote { bairro: string; subsetor: string; zoneamento: string; uip: number; com_alvara: number; com_cvco: number; lotes: number }
interface Base { con: Con[]; emi: Emi[]; fec: Fec[]; sit: Sit[]; lotes: Lote[] }

const ANO_MARCO = 2025;
const SERC = 'SERC', RESTO = 'Restante da cidade';
const RECORTES = [SERC, RESTO];
const COR = { [SERC]: COR_SERC, [RESTO]: COR_RESTO } as Record<string, string>;
const COR_RESIDENCIAL = CIANO, COR_COMERCIAL = '#72bf44';
const ALVARAS = 'Alvarás de construção', CVCO = 'CVCO';
const SEM_CNAE = 'Sem CNAE (autônomo)';
const TIPOS = ['local', 'apoio', 'remoto'];
const NEGOCIOS = ['AUTONOMO', 'EMPRESA', 'MEI'];
const RESIDENCIAL = ['Habitação unifamiliar', 'Habitação em série', 'Habitação coletiva', 'Habitação transitória',
  'Habitação institucional', 'Residencial institucional'];
const maiuscula = (t: string) => t.charAt(0) + t.slice(1).toLowerCase();
const anos = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const curto = (t: string, n: number) => (t.length <= n ? t : `${t.slice(0, n - 2)}…`);

export default function Pagina() {
  const [base, setBase] = useState<Base | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    baixarJson<Record<string, TabelaCompacta>>('descritiva.json')
      .then((d) => setBase({
        con: decodificar<Con>(d.construcao), emi: decodificar<Emi>(d.emissoes), fec: decodificar<Fec>(d.fechamentos),
        sit: decodificar<Sit>(d.situacao), lotes: decodificar<Lote>(d.lotes),
      }))
      .catch((e) => setErro(String(e)));
  }, []);
  if (erro) return <div className="grid h-[60vh] place-items-center text-suave">Erro ao carregar os dados: {erro}</div>;
  if (!base) return <div className="grid h-[60vh] place-items-center text-suave">Carregando os dados…</div>;
  return <Painel base={base} />;
}

function Painel({ base }: { base: Base }) {
  const [periodo, setPeriodo] = useState<[number, number]>([2016, 2025]);
  // caixas marcadas de cada grupo (todas, ao abrir)
  const [tiposSel, setTipos] = useState<string[]>(TIPOS);
  const [negociosSel, setNegocios] = useState<string[]>(NEGOCIOS);
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [recolhido, setRecolhido] = useState(false);

  // sem nenhuma caixa marcada num grupo, o painel avisa e considera todas, em vez de mostrar gráficos vazios
  const tipos = tiposSel.length ? tiposSel : TIPOS, negocios = negociosSel.length ? negociosSel : NEGOCIOS;
  const semMarcar = !tiposSel.length || !negociosSel.length;
  const [a, b] = periodo;
  const ativos = [a !== 2016 || b !== 2025, tiposSel.length !== TIPOS.length, negociosSel.length !== NEGOCIOS.length].filter(Boolean).length;

  // bases do período e dos filtros comerciais (mesmos nomes do app original)
  const f = useMemo(() => {
    const noPeriodo = <T extends { ano: number }>(xs: T[]) => xs.filter((x) => x.ano >= a && x.ano <= b);
    const comercial = <T extends { tipo: string; tipo_negocio: string }>(xs: T[]) =>
      xs.filter((x) => tipos.includes(x.tipo) && negocios.includes(x.tipo_negocio));
    const con = noPeriodo(base.con);
    return {
      con, alv: con.filter((x) => x.base === ALVARAS), cvco: con.filter((x) => x.base === CVCO),
      emi: comercial(noPeriodo(base.emi)), fec: comercial(noPeriodo(base.fec)), sit: comercial(base.sit),
      todasEmi: comercial(base.emi),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, a, b, tipos.join(), negocios.join()]);

  const limpar = () => { setPeriodo([2016, 2025]); setTipos(TIPOS); setNegocios(NEGOCIOS); };

  return (
    <div className="flex min-h-[calc(100dvh-128px)] flex-col desk:h-screen">
      <CabecalhoPagina titulo="Estatística descritiva" nota="descritiva" subtitulo={`Alvarás, obras concluídas, atividades econômicas e lotes do SERC · ${a === b ? a : `${a}–${b}`}`} />
      <div className="flex min-h-0 flex-1 flex-col desk:flex-row">
        <button type="button" onClick={() => setFiltrosAbertos((v) => !v)}
                className="mx-2.5 mt-2.5 flex items-center gap-2 border border-borda bg-white px-3.5 py-2.5 text-sm font-semibold text-escuro desk:hidden">
          Filtros
          {ativos > 0 && <span className="bg-destaque px-1.5 text-[10px] font-bold leading-4 text-escuro">{ativos}</span>}
          <span className="ml-auto text-slate-500">{filtrosAbertos ? '▴' : '▾'}</span>
        </button>
        <aside className={`${filtrosAbertos ? 'block' : 'hidden'} mx-2.5 border border-t-0 border-borda bg-white px-4 pb-3
                           desk:mx-0 desk:w-[288px] desk:flex-none desk:overflow-y-auto desk:border-y-0 desk:border-l-0 ${recolhido ? 'desk:hidden' : 'desk:block'}`}>
          <div className="flex items-center justify-between border-b border-linha py-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Filtros</span>
            <div className="flex items-center gap-3">
              {ativos > 0 && <button type="button" onClick={limpar} className="text-[11px] font-semibold text-critico hover:underline">Limpar filtros</button>}
              <button type="button" onClick={() => setRecolhido(true)} className="hidden items-center gap-1 text-xs text-slate-600 hover:text-escuro desk:flex">
                <span aria-hidden>‹</span> Recolher
              </button>
            </div>
          </div>
          <FaixaAnos titulo="Período" min={2015} max={2025} valor={periodo} onChange={setPeriodo} />
          <div className="mt-3 border border-borda px-3 pb-2.5 pt-2">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Alvarás comerciais</div>
            <Caixas titulo="Funcionamento" opcoes={TIPOS} valor={tiposSel} onChange={setTipos} />
            <Caixas titulo="Tipo de negócio" opcoes={NEGOCIOS} valor={negociosSel} onChange={setNegocios} rotulo={nomeNegocio} />
          </div>
          {semMarcar && (
            <p className="mt-2 border-l-4 border-atencao bg-amber-50 px-2 py-1.5 text-[11px] leading-snug text-amber-900">
              Marque ao menos uma opção em cada grupo. Sem nenhuma marcada, o painel considera todas.
            </p>
          )}
          <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
            <b>local</b> = atividade exercida no endereço<br />
            <b>apoio</b> = endereço de apoio à atividade<br />
            <b>remoto</b> = endereço só de cadastro
          </p>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
            Funcionamento e tipo de negócio filtram só os alvarás comerciais. Alvarás de construção, CVCOs e lotes seguem
            apenas o período (essas bases começam em 2016).
          </p>
        </aside>
        {recolhido && (
          <button type="button" onClick={() => setRecolhido(false)} title="Mostrar os filtros"
                  className="hidden w-9 flex-none flex-col items-center gap-2 border-r border-borda bg-white pt-3 text-xs font-semibold text-slate-600 hover:text-escuro desk:flex">
            <span aria-hidden>›</span>
            <span style={{ writingMode: 'vertical-rl' }} className="uppercase tracking-[0.12em]">Filtros</span>
          </button>
        )}

        <main className="min-w-0 flex-1 space-y-2.5 p-2.5 desk:overflow-y-auto desk:px-3.5 desk:py-3">
          <Cartoes f={f} lotes={base.lotes} />
          <div className="grid gap-2.5 lg:grid-cols-2 2xl:grid-cols-3">
            <ResidencialComercial base={base} periodo={periodo} />
            <Participacao f={f} />
            <Distribuicoes f={f} />
            <Atividades f={f} periodo={periodo} />
            <Crescimento todas={f.todasEmi} />
            <Lotes lotes={base.lotes} />
          </div>
        </main>
      </div>
    </div>
  );
}

/** Grupo de caixas de marcar lado a lado (todas marcadas = sem recorte). */
function Caixas({ titulo, opcoes, valor, onChange, rotulo = maiuscula }: { titulo: string; opcoes: string[]; valor: string[]; onChange: (v: string[]) => void; rotulo?: (o: string) => string }) {
  return (
    <div className="mt-2" role="group" aria-label={titulo}>
      <div className="text-xs font-semibold text-tinta">{titulo}</div>
      <div className="flex flex-wrap gap-x-3.5">
        {opcoes.map((o) => (
          <Marcar key={o} marcado={valor.includes(o)} onChange={(m) => onChange(opcoes.filter((x) => (x === o ? m : valor.includes(x))))}>
            {rotulo(o)}
          </Marcar>
        ))}
      </div>
    </div>
  );
}

type F = { con: Con[]; alv: Con[]; cvco: Con[]; emi: Emi[]; fec: Fec[]; sit: Sit[]; todasEmi: Emi[] };

function Cartoes({ f, lotes }: { f: F; lotes: Lote[] }) {
  const itens: [string, { recorte: string }[], (x: never) => number][] = [
    ['Alvarás de construção', f.alv, (x: Con) => x.documentos],
    ['Área liberada (m²)', f.alv, (x: Con) => x.area_m2],
    ['Unidades residenciais licenciadas', f.alv, (x: Con) => x.unidades_residenciais],
    ['CVCOs (sem regularizações)', f.cvco, (x: Con) => x.documentos],
    ['Unidades residenciais com CVCO', f.cvco, (x: Con) => x.unidades_residenciais],
    ['Alvarás comerciais emitidos', f.emi, (x: Emi) => x.alvaras],
  ] as never;
  const nLotes = soma(lotes, (l) => l.lotes), nUip = soma(lotes.filter((l) => l.uip), (l) => l.lotes);
  return (
    <section>
      <div className="barra-titulo"><h2>Números do SERC</h2></div>
      <div className="mt-1 grid grid-cols-2 gap-1 sm:grid-cols-4 xl:grid-cols-7">
      {itens.map(([rotulo, xs, v]) => {
        const serc = soma(xs.filter((x) => x.recorte === SERC), v as never), total = soma(xs, v as never);
        const p = pct(serc, total);
        return <Cartao key={rotulo} rotulo={rotulo} principal={['SERC', num(serc)]} secundario={['Curitiba', num(total)]} barra={p} nota={`SERC = ${num(p, 1)}% de Curitiba`} />;
      })}
      <Cartao rotulo="Lotes no SERC" principal={['Lotes', num(nLotes)]} secundario={['Com UIP', num(nUip)]} barra={pct(nUip, nLotes)}
              nota={`${num(pct(nUip, nLotes), 1)}% dos lotes têm UIP`} />
      </div>
    </section>
  );
}

// ---- 2. Residencial x comercial
function ResidencialComercial({ base, periodo }: { base: Base; periodo: [number, number] }) {
  const OPC_REC = ['Centro', 'Sem centro', 'Total'] as const, OPC_BASE = ['Alvarás', 'CVCOs'] as const;
  const [recorte, setRecorte] = useState<(typeof OPC_REC)[number]>('Centro');
  const [qual, setQual] = useState<(typeof OPC_BASE)[number]>('Alvarás');
  const ini = Math.max(periodo[0], Math.min(2016, periodo[1])), fim = periodo[1];
  const recs = recorte === 'Centro' ? [SERC] : recorte === 'Sem centro' ? [RESTO] : RECORTES;
  const nomeBase = qual === 'Alvarás' ? ALVARAS : CVCO;
  const xs = base.con.filter((x) => x.base === nomeBase && x.ano >= ini && x.ano <= fim && recs.includes(x.recorte));
  const grupo = (u: string) => (RESIDENCIAL.includes(u) ? 'Residencial' : u === 'Comércio e serviço' ? 'Comercial' : null);
  const m = somarPor(xs.filter((x) => grupo(x.uso)), (x) => `${x.ano}|${grupo(x.uso)}`, (x) => x.documentos);
  const lista = anos(ini, fim);
  const res = lista.map((y) => m.get(`${y}|Residencial`) ?? 0), com = lista.map((y) => m.get(`${y}|Comercial`) ?? 0);
  const tabela: TabelaDados = { colunas: ['Ano', 'Residencial', 'Comercial'], linhas: lista.map((y, i) => [String(y), res[i], com[i]]) };
  return (
    <Quadro
      titulo="Residencial x comercial"
      info={<Info titulo="Quanto se constrói para morar e para trabalhar"
                  obs="Uso misto e outros usos ficam de fora. Os anos seguem o período escolhido na barra lateral.">
        <p>Número de construções aprovadas a cada ano, separadas pelo uso: <b>residencial</b> (habitação unifamiliar, em
        série, coletiva, transitória e institucional) em ciano e <b>comercial</b> (comércio e serviço) em verde.</p>
        <p>Use os botões de baixo para escolher a área (<b>Centro</b> = SERC, <b>Sem centro</b> = restante da
        cidade, <b>Total</b> = a cidade inteira) e a base: <b>Alvarás</b> são as licenças para construir; <b>CVCOs</b> são
        as obras concluídas.</p>
        <p>Ajuda a ver se o centro está atraindo mais moradia ou mais comércio ao longo do tempo.</p>
      </Info>}
      acoes={<BotaoDados tabela={tabela} arquivo={`residencial_comercial_${recorte}`} />}
      rodape={<div className="flex flex-wrap items-center justify-between gap-2">
        <Alternar rotulo="Área" opcoes={OPC_REC} valor={recorte} onChange={setRecorte} />
        <Alternar rotulo="Base" opcoes={OPC_BASE} valor={qual} onChange={setQual} />
      </div>}
    >
      <Legenda itens={[{ nome: 'Residencial', cor: COR_RESIDENCIAL }, { nome: 'Comercial', cor: COR_COMERCIAL }]} />
      <Colunas categorias={lista.map(String)} series={[{ nome: 'Residencial', cor: COR_RESIDENCIAL, valores: res }, { nome: 'Comercial', cor: COR_COMERCIAL, valores: com }]}
               altura={250} formato={(v) => num(v)} />
    </Quadro>
  );
}

// ---- 3. Participação do SERC
function Participacao({ f }: { f: F }) {
  const medidas: [string, { ano: number; recorte: string }[], (x: never) => number, string][] = [
    ['Unid. licenciadas', f.alv, (x: Con) => x.unidades_residenciais, ROXO],
    ['Área liberada', f.alv, (x: Con) => x.area_m2, LARANJA],
    ['Unid. com CVCO', f.cvco, (x: Con) => x.unidades_residenciais, CIANO],
    ['Comerciais', f.emi, (x: Emi) => x.alvaras, PRETO],
  ] as never;
  const todosAnos = [...new Set(medidas.flatMap(([, xs]) => xs.map((x) => x.ano)))].sort((p, q) => p - q);
  const series = medidas.map(([nome, xs, v, cor]) => {
    const serc = somarPor(xs.filter((x) => x.recorte === SERC), (x) => String(x.ano), v as never);
    const tot = somarPor(xs, (x) => String(x.ano), v as never);
    return { nome, cor, valores: todosAnos.map((y) => (tot.get(String(y)) ? (100 * (serc.get(String(y)) ?? 0)) / tot.get(String(y))! : null)) };
  });
  const tabela: TabelaDados = { colunas: ['Ano', ...series.map((s) => `${s.nome} (% SERC)`)], linhas: todosAnos.map((y, i) => [String(y), ...series.map((s) => (s.valores[i] == null ? '—' : +s.valores[i]!.toFixed(1)))]) };
  return (
    <Quadro
      titulo="Participação do SERC em Curitiba (%)"
      info={<Info titulo="Que fatia de Curitiba está no centro"
                  obs="No SERC há poucos casos por ano, então a porcentagem pode oscilar bastante de um ano para outro.">
        <p>Para cada ano, a porcentagem do total da cidade que aconteceu dentro do SERC, em quatro medidas: <b>unidades
        residenciais licenciadas</b>, <b>área liberada</b> em alvarás de construção, <b>unidades com CVCO</b> (obras
        concluídas) e <b>alvarás comerciais</b> emitidos.</p>
        <p>Linha subindo quer dizer que o centro está ganhando peso na cidade. A linha tracejada marca 2025, ano da
        LC 150/2025, marco do programa.</p>
      </Info>}
      acoes={<BotaoDados tabela={tabela} arquivo="participacao_serc" />}
    >
      <Legenda itens={series.map((s) => ({ nome: s.nome, cor: s.cor, linha: true }))} />
      <Linhas x={todosAnos} series={series} altura={268} rotuloX={String} sufixo="%" formato={(v) => num(v, v < 10 && v % 1 ? 1 : 0)}
              marco={{ x: ANO_MARCO, rotulo: 'LC 150' }} marcadores />
    </Quadro>
  );
}

// ---- 4. Distribuições
function Distribuicoes({ f }: { f: F }) {
  const OPC = ['Uso: alvarás', 'Uso: CVCO', 'Negócio', 'Situação'] as const;
  const [vista, setVista] = useState<(typeof OPC)[number]>('Uso: alvarás');
  let xs: { recorte: string; cat: string; v: number }[], titulo: string;
  if (vista.startsWith('Uso')) {
    const cv = vista.includes('CVCO');
    xs = f.con.filter((x) => x.base === (cv ? CVCO : ALVARAS)).map((x) => ({ recorte: x.recorte, cat: x.uso, v: x.documentos }));
    titulo = `${cv ? 'CVCOs' : 'Alvarás de construção'} por uso (%)`;
  } else if (vista === 'Negócio') {
    xs = f.emi.map((x) => ({ recorte: x.recorte, cat: nomeNegocio(x.tipo_negocio), v: x.alvaras }));
    titulo = 'Comerciais emitidos por tipo de negócio (%)';
  } else {
    xs = f.sit.map((x) => ({ recorte: x.recorte, cat: x.situacao, v: x.alvaras }));
    titulo = 'Situação atual dos comerciais (%)';
  }
  const m = somarPor(xs, (x) => `${x.cat}|${x.recorte}`, (x) => x.v);
  const tot = somarPor(xs, (x) => x.recorte, (x) => x.v);
  const cats = [...new Set(xs.map((x) => x.cat))];
  const share = (c: string, r: string) => pct(m.get(`${c}|${r}`) ?? 0, tot.get(r) ?? 0);
  const visiveis = cats.filter((c) => RECORTES.some((r) => share(c, r) > 0.5)).sort((p, q) => share(q, SERC) - share(p, SERC));
  const series = RECORTES.map((r) => ({ nome: r, cor: COR[r], valores: visiveis.map((c) => share(c, r)) }));
  const tabela: TabelaDados = {
    colunas: ['Categoria', SERC, RESTO, `${SERC} (%)`, `${RESTO} (%)`],
    linhas: cats.sort().map((c) => [c, m.get(`${c}|${SERC}`) ?? 0, m.get(`${c}|${RESTO}`) ?? 0, +share(c, SERC).toFixed(1), +share(c, RESTO).toFixed(1)]),
  };
  const comparar = <p>Cada área soma 100%, então dá para comparar o perfil do SERC com o do restante da cidade mesmo com tamanhos diferentes.</p>;
  const info = vista.startsWith('Uso') ? (
    <Info key={vista} titulo="Para que se constrói em cada área" obs="Usos com menos de 0,5% aparecem só na tabela (botão Dados).">
      <p>Como os {vista.includes('CVCO') ? 'CVCOs (obras concluídas, sem regularizações)' : 'alvarás de construção (licenças para construir)'} do
      período se dividem pelo uso do imóvel: habitação, comércio e serviço, uso misto e outros.</p>
      {comparar}
    </Info>
  ) : vista === 'Negócio' ? (
    <Info key={vista} titulo="Quem abre negócio em cada área">
      <p>Os alvarás comerciais emitidos no período, separados por quem abriu o negócio: <b>empresa com CNPJ</b>, <b>MEI</b>
      {' '}(microempreendedor individual) ou <b>autônomo</b>.</p>
      {comparar}
      <p>Mostra se o centro atrai mais empresas ou mais pequenos negócios.</p>
    </Info>
  ) : (
    <Info key={vista} titulo="Quantos negócios continuam abertos" obs="Este gráfico considera todos os alvarás da base, sem o filtro de período.">
      <p>A situação atual dos alvarás comerciais: <b>ATIVO+</b> reúne os ativos, os em regularização e os pendentes de
      renovação; <b>NÃO ATIVO</b> são os demais.</p>
      {comparar}
      <p>Uma fatia ativa maior indica negócios que se mantêm abertos.</p>
    </Info>
  );
  return (
    <Quadro
      titulo={titulo}
      info={info}
      acoes={<BotaoDados tabela={tabela} arquivo={`distribuicao_${vista}`} />}
      rodape={<Alternar rotulo="Distribuição" opcoes={OPC} valor={vista} onChange={setVista} />}
    >
      <Legenda itens={series.map((s) => ({ nome: s.nome, cor: s.cor }))} />
      {vista.startsWith('Uso') ? (
        <Colunas categorias={visiveis.map((c) => c.replace(/^(\S+) (.+)$/, '$1\n$2'))} series={series} altura={250} rotulos sufixo="%" formato={(v) => num(v, 1)} />
      ) : (
        <Barras categorias={visiveis} series={series} sufixo="%" formato={(v) => num(v, 1)} altura={250} larguraRotulo={0.3} />
      )}
    </Quadro>
  );
}

// ---- 5a. Atividades
function Atividades({ f, periodo }: { f: F; periodo: [number, number] }) {
  const OPC = ['Mais alvarás no SERC', 'Estratégicas (Decreto 420)'] as const;
  const [vista, setVista] = useState<(typeof OPC)[number]>('Mais alvarás no SERC');
  if (vista === OPC[0]) {
    const m = somarPor(f.emi.filter((x) => x.atividade !== SEM_CNAE && x.recorte === SERC), (x) => x.atividade, (x) => x.alvaras);
    const top = [...m.entries()].sort((p, q) => q[1] - p[1]).slice(0, 8);
    return (
      <Quadro
        titulo={`Mais alvarás emitidos no SERC, ${periodo[0]}–${periodo[1]}`}
        info={<Info titulo="O que mais se abre no centro" obs="Autônomos não têm CNAE e ficam de fora deste ranking.">
          <p>As 8 atividades econômicas (pelo CNAE principal) com mais alvarás comerciais emitidos no SERC no período
          escolhido.</p>
          <p>É o retrato do tipo de negócio que mais procura o centro. Os números exatos estão no botão Dados.</p>
        </Info>}
        acoes={<BotaoDados tabela={{ colunas: ['Atividade', 'Alvarás'], linhas: top.map(([k, v]) => [k, v]) }} arquivo="top_atividades" />}
        rodape={<Alternar rotulo="Atividades" opcoes={OPC} valor={vista} onChange={setVista} />}
      >
        <Barras categorias={top.map(([k]) => curto(k, 46))} series={[{ nome: 'Alvarás no SERC', cor: COR[SERC], valores: top.map(([, v]) => v) }]}
                formato={(v) => num(v)} altura={268} />
      </Quadro>
    );
  }
  const xs = f.emi.filter((x) => x.decreto_420 !== 'Não estratégica');
  const serc = somarPor(xs.filter((x) => x.recorte === SERC), (x) => x.decreto_420, (x) => x.alvaras);
  const tot = somarPor(xs, (x) => x.decreto_420, (x) => x.alvaras);
  const linhas = [...tot.keys()].map((k) => ({ k, serc: serc.get(k) ?? 0, tot: tot.get(k)!, p: pct(serc.get(k) ?? 0, tot.get(k)!) })).sort((p, q) => q.p - p.p);
  const media = pct(soma(f.emi.filter((x) => x.recorte === SERC), (x) => x.alvaras), soma(f.emi, (x) => x.alvaras));
  const nome = (k: string) => k.replace('Atividades de ', '').replace('Atividades relativas a ', '').replace('Atividades ', '');
  return (
    <Quadro
      titulo="Estratégicas: % da cidade no SERC"
      info={<Info titulo="As atividades estratégicas estão vindo para o centro?">
        <p>Para cada grupo de atividades que o Decreto 420/2026 considera estratégico, a porcentagem dos alvarás comerciais
        da cidade que foi emitida no SERC.</p>
        <p>A linha tracejada é a média de todos os alvarás. Barras que passam dela mostram atividades que se concentram
        mais no centro do que o comércio em geral.</p>
      </Info>}
      acoes={<BotaoDados tabela={{ colunas: ['Grupo', SERC, 'Curitiba', '% SERC'], linhas: linhas.map((l) => [l.k, l.serc, l.tot, +l.p.toFixed(1)]) }} arquivo="decreto_420" />}
      rodape={<Alternar rotulo="Atividades" opcoes={OPC} valor={vista} onChange={setVista} />}
    >
      <Barras categorias={linhas.map((l) => nome(l.k))} series={[{ nome: '% da cidade no SERC', cor: COR[SERC], valores: linhas.map((l) => l.p) }]}
              sufixo="%" formato={(v) => num(v, 1)} referencia={{ valor: media, rotulo: `média: ${num(media, 1)}%` }} altura={268}
              extras={(i) => [['SERC', num(linhas[i].serc)], ['Curitiba', num(linhas[i].tot)]]} />
    </Quadro>
  );
}

// ---- 5b. Crescimento por atividade
function Crescimento({ todas }: { todas: Emi[] }) {
  const xs = todas.filter((x) => x.atividade !== SEM_CNAE);
  const somaP = (i: number, j: number) => somarPor(xs.filter((x) => x.ano >= i && x.ano <= j), (x) => `${x.atividade}|${x.recorte}`, (x) => x.alvaras);
  const ini = somaP(2015, 2019), fim = somaP(2021, 2025);
  const ativs = [...new Set(xs.map((x) => x.atividade))];
  const cres = ativs
    .map((k) => {
      const s0 = ini.get(`${k}|${SERC}`) ?? 0, s1 = fim.get(`${k}|${SERC}`) ?? 0, r0 = ini.get(`${k}|${RESTO}`) ?? 0, r1 = fim.get(`${k}|${RESTO}`) ?? 0;
      return { k, s0, s1, cs: 100 * (s1 / s0 - 1), cr: 100 * (r1 / r0 - 1) };
    })
    .filter((c) => c.s0 >= 30 && isFinite(c.cs) && isFinite(c.cr))
    .map((c) => ({ ...c, dif: c.cs - c.cr }))
    .sort((p, q) => q.dif - p.dif);
  const destaque = [...cres.slice(0, 5), ...cres.slice(-5)];
  return (
    <Quadro
      titulo="Crescimento: SERC frente à cidade"
      info={<Info titulo="Quais atividades crescem mais no centro"
                  obs="Só entram atividades com 30 ou mais alvarás no SERC em 2015–2019. Os períodos são fixos e não seguem o período da barra lateral. A base comercial da cidade quase dobra de 2020 para 2021, possivelmente por mudança de cadastro.">
        <p>Compara os alvarás comerciais emitidos em <b>2015–2019</b> com os de <b>2021–2025</b>, por atividade. O ponto
        roxo é o crescimento no SERC, o laranja é o crescimento no restante da cidade, e a linha cinza mostra a distância
        entre os dois.</p>
        <p>No alto ficam as 5 atividades que mais cresceram no SERC em comparação com a cidade; embaixo, as 5 que menos
        cresceram.</p>
      </Info>}
      acoes={<BotaoDados arquivo="crescimento_atividades" tabela={{
        colunas: ['Atividade', 'SERC 2015–19', 'SERC 2021–25', 'Crescimento SERC (%)', 'Crescimento restante (%)', 'Diferença (p.p.)'],
        linhas: cres.map((c) => [c.k, c.s0, c.s1, +c.cs.toFixed(1), +c.cr.toFixed(1), +c.dif.toFixed(1)]),
      }} />}
    >
      <Legenda itens={[{ nome: SERC, cor: COR[SERC] }, { nome: RESTO, cor: COR[RESTO] }]} />
      <Halteres categorias={destaque.map((c) => curto(c.k, 38))} detalhe={(i) => destaque[i].k}
                a={{ nome: SERC, cor: COR[SERC], valores: destaque.map((c) => c.cs) }}
                b={{ nome: RESTO, cor: COR[RESTO], valores: destaque.map((c) => c.cr) }}
                sufixo="%" formato={(v) => num(v)} />
    </Quadro>
  );
}

// ---- 6. Lotes do SERC
function Lotes({ lotes }: { lotes: Lote[] }) {
  const OPC = ['Subsetor', 'Bairro', 'Zoneamento'] as const;
  const [vista, setVista] = useState<(typeof OPC)[number]>('Subsetor');
  const dim = vista.toLowerCase() as 'subsetor' | 'bairro' | 'zoneamento';
  const grupos = new Map<string, { lotes: number; uip: number; alv: number; cvco: number }>();
  for (const l of lotes) {
    const k = l[dim] ?? 'Sem informação';
    const g = grupos.get(k) ?? { lotes: 0, uip: 0, alv: 0, cvco: 0 };
    g.lotes += l.lotes; if (l.uip) g.uip += l.lotes; if (l.com_alvara) g.alv += l.lotes; if (l.com_cvco) g.cvco += l.lotes;
    grupos.set(k, g);
  }
  const todos = [...grupos.entries()].sort((p, q) => q[1].lotes - p[1].lotes);
  const vis = dim === 'subsetor' ? todos : todos.filter(([, g]) => g.lotes >= 10);
  const nomeDim = dim === 'zoneamento' ? 'zona' : dim;
  return (
    <Quadro
      titulo={`Lotes do SERC por ${dim}`}
      info={<Info titulo="Onde estão os lotes do centro"
                  obs="Bairros e zonas contam só a parte dentro do SERC; os com menos de 10 lotes aparecem só na tabela, que também traz os lotes com alvará e com CVCO.">
        <p>Quantos lotes existem no SERC em cada {nomeDim}, e quantos deles têm <b>UIP</b> (Unidade de Interesse de
        Preservação). A barra clara é o total de lotes; a verde, os lotes com UIP.</p>
        <p>Ajuda a ver onde há mais espaço para novos projetos e onde a preservação pesa mais.</p>
      </Info>}
      acoes={<BotaoDados arquivo={`lotes_${dim}`} tabela={{
        colunas: [vista, 'Lotes', 'Com UIP', 'Com alvará', 'Com CVCO'],
        linhas: todos.map(([k, g]) => [k, g.lotes, g.uip, g.alv, g.cvco]),
      }} />}
      rodape={<Alternar rotulo="Território" opcoes={OPC} valor={vista} onChange={setVista} />}
    >
      <Legenda itens={[{ nome: 'Lotes', cor: CIANO_CLARO }, { nome: 'Lotes com UIP', cor: VERDE }]} />
      <Barras categorias={vis.map(([k]) => k)} sobrepor formato={(v) => num(v)} larguraRotulo={0.38}
              series={[{ nome: 'Lotes', cor: CIANO_CLARO, valores: vis.map(([, g]) => g.lotes) }, { nome: 'Lotes com UIP', cor: VERDE, valores: vis.map(([, g]) => g.uip) }]} />
    </Quadro>
  );
}
