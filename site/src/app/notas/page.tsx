// Nota técnica única do painel. Cada aba tem a sua parte, sempre com as mesmas subdivisões
// (Bases e cobertura, Regras de cálculo, Como usar e ler, Limitações); o que vale para mais de uma aba
// fica só em "Conceitos comuns", e os créditos ficam só no fim. O botão "Nota técnica" de cada aba
// leva à parte dela (#descritiva, #indicadores, #mapa).
// Os textos dos indicadores vêm da configuração do projeto (public/dados/indicadores.json), lida na compilação.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { CabecalhoPagina } from '../../components/Quadro';
import type { Arquivo } from '../../lib/indicadores';
import { REPOSITORIO } from '../../lib/dados';

export const metadata: Metadata = { title: 'Nota técnica' };

const PARTES: { id: string; titulo: string; sub?: [string, string][] }[] = [
  { id: 'comum', titulo: 'Conceitos comuns' },
  { id: 'descritiva', titulo: '1. Estatística descritiva', sub: subs('descritiva') },
  { id: 'indicadores', titulo: '2. Indicadores econômicos', sub: [...subs('indicadores'), ['indicadores-lista', 'Os indicadores'], ['indicadores-comuns', 'Notas comuns']] },
  { id: 'mapa', titulo: '3. Mapa interativo', sub: subs('mapa') },
  { id: 'creditos', titulo: 'Créditos' },
];

function subs(aba: string): [string, string][] {
  return [[`${aba}-bases`, 'Bases e cobertura'], [`${aba}-regras`, 'Regras de cálculo'], [`${aba}-uso`, 'Como usar e ler'], [`${aba}-limites`, 'Limitações']];
}

const Sub = ({ id, children }: { id: string; children: ReactNode }) => {
  const titulo = PARTES.flatMap((p) => p.sub ?? []).find(([i]) => i === id)![1];
  return (
    <section id={id} className="scroll-mt-4">
      <h3>{titulo}</h3>
      {children}
    </section>
  );
};

function Tabela({ cab, linhas, direita = [] }: { cab: string[]; linhas: ReactNode[][]; direita?: number[] }) {
  return (
    <table>
      <thead><tr>{cab.map((c, i) => <th key={i} className={direita.includes(i) ? 'text-right' : ''}>{c}</th>)}</tr></thead>
      <tbody>
        {linhas.map((l, i) => <tr key={i}>{l.map((c, j) => <td key={j} className={direita.includes(j) ? 'text-right tabular-nums' : ''}>{c}</td>)}</tr>)}
      </tbody>
    </table>
  );
}

const C = ({ children }: { children: ReactNode }) => <code>{children}</code>;
const dataBr = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;

const TIPOS: Record<string, string> = {
  contagem: 'Contagem: soma dos meses do período.',
  razao: 'Razão: soma dos numeradores ÷ soma dos denominadores do período (nunca a soma das porcentagens de cada mês).',
  sobrevivencia: 'Sobrevivência: dos alvarás que completam os anos da linha dentro do período, a porcentagem que continuava aberta nessa data.',
  permanencia: 'Permanência: dos alvarás abertos no dia do marco, a porcentagem que continua aberta no último dia do período.',
};

export default function Notas() {
  const cfg = JSON.parse(readFileSync(path.join(process.cwd(), 'public', 'dados', 'indicadores.json'), 'utf-8')) as Arquivo;
  const inds = Object.entries(cfg.indicadores);


  return (
    <div className="flex min-h-[calc(100dvh-128px)] flex-col">
      <CabecalhoPagina titulo="Nota técnica" subtitulo="Fontes, regras de cálculo e limitações das três abas" />

      <div className="mx-auto w-full max-w-[1240px] flex-1 px-4 py-6">
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-6">
          <nav aria-label="Sumário" className="nota-sumario border border-borda bg-white px-4 py-3.5 lg:sticky lg:top-4 lg:max-h-[calc(100vh-32px)] lg:overflow-y-auto">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-slate-500">Nesta página</p>
            <ul className="flex flex-col gap-0.5">
              {PARTES.map((p) => (
                <li key={p.id}>
                  <a href={`#${p.id}`} className="font-semibold">{p.titulo}</a>
                  {p.sub && <ul className="mb-1 ml-3">{p.sub.map(([id, t]) => <li key={id}><a href={`#${id}`}>{t}</a></li>)}</ul>}
                </li>
              ))}
            </ul>
          </nav>

          <article className="nota border border-borda bg-white px-4 py-5 sm:px-8 sm:py-7">
            <h1>Curitiba de Volta ao Centro: nota técnica</h1>
            <p>
              O painel acompanha o <strong>Programa Curitiba de Volta ao Centro</strong> com medidas descritivas e de
              monitoramento, em três abas: estatística descritiva, indicadores econômicos e mapa interativo. Comparações
              antes e depois do programa <strong>não demonstram efeito causal</strong> sem uma estratégia de identificação
              adequada.
            </p>
            <blockquote>Protótipo em desenvolvimento. Números e regras podem mudar à medida que as bases forem revisadas com o IPPUC.</blockquote>

            {/* ------------------------------------------------------------ comum */}
            <section id="comum" className="scroll-mt-4">
              <h2>Conceitos comuns</h2>
              <p>Valem para as três abas e não se repetem nas partes de cada uma.</p>
              <ul>
                <li><strong>Marcos legais:</strong> {cfg.marcos.map((m, i) => <span key={m.id}>{i ? '; ' : ''}{m.nome} ({dataBr(m.data)})</span>)}. A Lei Complementar 150/2025 cria o programa e o SERC; os Decretos 418 a 422/2026 regulamentam os incentivos.</li>
                <li><strong>SERC</strong> (Setor Especial da Região Central): um alvará é do SERC quando está na base de alvarás comerciais do SERC enviada pelo IPPUC (ligação pelo <C>OBJECTID</C>). O polígono do SERC só desenha e enquadra o mapa; não decide quem entra na conta.</li>
                <li><strong>Restante da cidade</strong> = Curitiba menos o SERC. <strong>Curitiba</strong> = a cidade inteira, SERC incluído. Nos indicadores econômicos, o restante da cidade aparece como <strong>Curitiba (sem SERC)</strong>.</li>
                <li><strong>Atividade econômica:</strong> a atividade principal do alvará pelo CNAE revisado (<C>cod_ativ_principal_rev</C>), cruzada com o dicionário CNAE do projeto. Autônomos não têm CNAE.</li>
                <li><strong>Atividades estratégicas:</strong> as listadas no Decreto 420/2026 (apoio e serviço, gastronomia e alimentação, economia criativa, turismo e comércio/serviço de proximidade).</li>
                <li><strong>UIP</strong> (Unidade de Interesse de Preservação): marcação do lote na base de lotes do SERC, ligada ao alvará pela Indicação Fiscal. Só existe para lotes do SERC.</li>
                <li><strong>Funcionamento</strong> do alvará comercial: <C>local</C> = atividade no endereço; <C>apoio</C> = endereço de apoio; <C>remoto</C> = endereço só de cadastro (prioridade local &gt; apoio &gt; remoto).</li>
                <li><strong>Gráficos:</strong> todo gráfico tem o botão <em>Dados</em>, com a tabela usada no desenho e o download em CSV, e o ícone ⓘ com a regra específica daquele gráfico. Esta nota traz as regras que valem para a aba inteira.</li>
              </ul>
            </section>

            {/* ------------------------------------------------------------ aba 1 */}
            <section id="descritiva" className="scroll-mt-4">
              <h2>1. Estatística descritiva</h2>
              <p>Quantitativos do SERC, do restante da cidade e de Curitiba: construção, obras concluídas, alvarás comerciais e lotes.</p>
              <Sub id="descritiva-bases">
                <Tabela
                  cab={['Base', 'Cobertura', 'Uso']}
                  linhas={[
                    ['Alvarás de construção', '2016 a 2025', 'Área liberada e unidades residenciais licenciadas'],
                    ['CVCO (obras concluídas)', '2016 a 2025', 'Área construída e unidades com CVCO'],
                    ['Alvarás comerciais de Curitiba e do SERC', '2015 a 2025', 'Emissões, fechamentos e situação'],
                    ['Lotes do SERC', 'Fotografia cadastral', 'Subsetor, bairro, zoneamento e UIP; não varia com o período'],
                    ['Dicionário CNAE', '—', 'Atividade e grupos do Decreto 420'],
                  ]}
                />
              </Sub>
              <Sub id="descritiva-regras">
                <ul>
                  <li><strong>CVCO:</strong> exclui as regularizações e os casos marcados pelo IPPUC que só existem no SERC.</li>
                  <li><strong>Área:</strong> área liberada, nos alvarás de construção; área construída, nos CVCOs.</li>
                  <li><strong>Filtros:</strong> <em>Funcionamento</em> e <em>Tipo de negócio</em> valem só para os alvarás comerciais; não mudam construção, CVCO nem lotes. Sem nenhuma opção marcada, contam todas.</li>
                  <li><strong>O que não segue o período:</strong> a situação dos alvarás (fotografia cadastral), os lotes e o crescimento por atividade.</li>
                  <li><strong>Crescimento por atividade:</strong> compara 2015–2019 com 2021–2025 e exige pelo menos 30 alvarás no SERC no primeiro período.</li>
                </ul>
              </Sub>
              <Sub id="descritiva-uso">
                <p>
                  Os filtros ficam na coluna da esquerda e valem para todos os gráficos (<em>Recolher</em> esconde a coluna). Os
                  botões embaixo de cada gráfico trocam a visão (área, base ou recorte).
                </p>
              </Sub>
              <Sub id="descritiva-limites">
                <ul>
                  <li>O aumento de registros entre 2020 e 2021 pode vir de uma mudança cadastral; não deve ser lido automaticamente como crescimento econômico.</li>
                  <li>No SERC há poucos casos por ano em algumas medidas, e as porcentagens podem oscilar bastante.</li>
                </ul>
              </Sub>
            </section>

            {/* ------------------------------------------------------------ aba 2 */}
            <section id="indicadores" className="scroll-mt-4">
              <h2>2. Indicadores econômicos</h2>
              <p>Os indicadores ECO-01 a ECO-08 do programa, mês a mês, para Curitiba, o SERC e Curitiba (sem SERC).</p>
              <Sub id="indicadores-bases">
                <p>
                  Os valores vêm da tabela de indicadores calculada pelo projeto a partir dos alvarás comerciais de Curitiba e
                  do SERC, da base de lotes do SERC e do dicionário CNAE. A série começa em janeiro de 2015 e vai até a última
                  data dos dados, mostrada no topo da aba.
                </p>
                <p>
                  Os valores são obtidos das tabelas previamente calculadas: contagens são somadas, razões são recalculadas a
                  partir da soma de numeradores e denominadores, e a permanência usa o último ponto da curva do marco
                  escolhido. As notas abaixo são as da configuração original dos indicadores.
                </p>
              </Sub>
              <Sub id="indicadores-regras">
                <ul>
                  {Object.entries(TIPOS).map(([t, txt]) => <li key={t}>{txt}</li>)}
                  <li><strong>Períodos:</strong> todo o período, antes ou depois do marco escolhido, um ano, os últimos {cfg.painel.meses_ultimos} meses ou os meses de/até. Um período que ainda não terminou nos dados é avisado nas notas do período, embaixo do gráfico.</li>
                </ul>
              </Sub>
              <Sub id="indicadores-uso">
                <ul>
                  <li>Os cartões mostram o valor de cada área no período escolhido.</li>
                  <li>O gráfico traz todas as áreas na mesma escala e, embaixo, só o SERC na escala própria, porque os valores do SERC são muito menores. A linha tracejada marca o marco escolhido.</li>
                  <li><strong>Observações:</strong> as {cfg.painel.quantas} maiores mudanças de patamar de cada área, comparando a média dos {cfg.painel.janela} meses a partir de um mês com a dos {cfg.painel.janela} meses antes. Com menos de {2 * cfg.painel.janela} meses inteiros, a maior mudança de um mês para o seguinte. Meses incompletos ficam de fora.</li>
                  <li>O botão <strong>Dados</strong> mostra os números do gráfico em tabela e baixa o CSV. Embaixo do gráfico, as <strong>notas do período</strong> dizem quantos alvarás ficaram de fora. A fórmula e as notas de cada indicador estão aqui, em <em>Os indicadores</em>.</li>
                  <li><em>Recolher</em>, no alto da coluna de filtros, esconde a coluna e deixa o gráfico maior.</li>
                </ul>
              </Sub>
              <Sub id="indicadores-limites">
                <ul>
                  <li>O último mês dos dados costuma estar incompleto; quando está, as notas do período avisam até que dia ele vai.</li>
                  <li>Em algumas linhas o SERC tem poucos alvarás por mês, e a série oscila bastante; as observações usam médias de vários meses por isso.</li>
                </ul>
              </Sub>
              <section id="indicadores-lista" className="scroll-mt-4">
                <h3>Os indicadores</h3>
                {inds.map(([id, ind]) => (
                  <details key={id} className="my-2 border border-borda px-4 py-2.5">
                    <summary className="cursor-pointer font-bold text-escuro">{id} · {ind.nome}</summary>
                    <p className="mt-2"><strong>Tipo:</strong> {TIPOS[ind.tipo]}</p>
                    <p><strong>Fórmula:</strong> {ind.formula || 'A planilha do IPPUC não traz a fórmula deste indicador.'}</p>
                    {ind.notas.length > 0 && <ul>{ind.notas.map((n) => <li key={n}>{n}</li>)}</ul>}
                  </details>
                ))}
              </section>
              <Sub id="indicadores-comuns">
                <p>Valem para todos os indicadores:</p>
                <ul>{cfg.notas_comuns.map((n) => <li key={n}>{n}</li>)}</ul>
              </Sub>
            </section>

            {/* ------------------------------------------------------------ aba 3 */}
            <section id="mapa" className="scroll-mt-4">
              <h2>3. Mapa interativo</h2>
              <p>Onde estão os alvarás comerciais, com até 6 mapas lado a lado para comparar o SERC, os subsetores, bairros e regionais.</p>
              <Sub id="mapa-bases">
                <Tabela
                  cab={['Base', 'O que contém', 'Registros']}
                  direita={[2]}
                  linhas={[
                    ['Alvarás comerciais de Curitiba (tratados)', 'Alvarás da cidade, com latitude e longitude', '1.144.693'],
                    ['Alvarás comerciais do SERC', 'Define quais alvarás são do SERC', '113.544'],
                    ['CVCO (obras concluídas), 2016 a 2025', 'Pontos do mapa: uso, ano, unidades e área, sem as regularizações marcadas pelo IPPUC', '21.308'],
                    ['Lotes do SERC', 'Coordenadas, bairro, zoneamento, subsetor e UIP', '5.017 lotes'],
                    ['Polígonos do SERC e subsetores (IPPUC, 30/10/2025)', 'Perímetros desenhados no mapa', '1 + 9'],
                    [<>Bairros, regionais e eixo de ruas (<a href="https://ippuc.org.br/geodownloads/geo.htm">IPPUC</a>)</>, 'Fundo do mapa; bairro e regional de cada alvará', '75 + 10; ~40 mil trechos'],
                    ['Dicionário CNAE', 'Seção, denominação e grupos do Decreto 420', '1.332 atividades'],
                  ]}
                />
                <ol>
                  <li><strong>Localização:</strong> entram só alvarás com latitude e longitude (99% da base; 11.411 ficam de fora).</li>
                  <li><strong>Recorte de tempo:</strong> alvarás vigentes em algum momento de 2015 a 2025 (emitidos até 2025 e não fechados antes de 2015): 969.517 alvarás, 90.477 no SERC.</li>
                  <li><strong>Subsetor e UIP:</strong> vêm do lote, pela Indicação Fiscal; 89% dos alvarás do SERC encontram o lote.</li>
                  <li><strong>Bairro e regional:</strong> o bairro é o polígono em que o alvará cai (100%); a regional de cada bairro é a de maior área em comum.</li>
                  <li><strong>CVCOs:</strong> a base não traz coordenadas. Cada CVCO se liga ao alvará de construção e aos alvarás comerciais pela Indicação Fiscal do lote: 15.236 (71,5%), entre eles os 125 do SERC, ficam na posição do próprio lote; 6.025 ficam na do lote de número mais próximo na mesma quadra, marcados como posição aproximada; 47 não puderam ser localizados e só aparecem nos totais da Aba 1.</li>
                  <li><strong>Coordenadas:</strong> lotes e perímetros vêm em UTM 22S (SIRGAS 2000) e são convertidos para latitude e longitude (diferença mediana abaixo de 1 cm frente às coordenadas dos alvarás).</li>
                </ol>
              </Sub>
              <Sub id="mapa-regras">
                <Tabela
                  cab={['Indicador', 'Como é calculado']}
                  linhas={[
                    [<strong key="i">Aberturas</strong>, 'Alvarás com ano de emissão dentro do período'],
                    [<strong key="i">Fechamentos</strong>, 'Alvarás com ano de fechamento (baixa ou cancelamento) dentro do período'],
                    [<strong key="i">Estoque ativo</strong>, 'Alvarás abertos no fim do último ano do período: emitidos até esse ano e fechados depois dele. Sem ano de fechamento, contam só se a situação atual for ativa'],
                    [<strong key="i">Participação (%)</strong>, 'Valor do local ÷ valor de Curitiba inteira, com os mesmos filtros'],
                  ]}
                />
                <ul>
                  <li><strong>CVCOs em pontos:</strong> cada ponto é uma obra concluída, na cor do uso. Seguem o período (o ano é o da vistoria) e os usos marcados na legenda; os outros filtros são só dos alvarás comerciais. Os números da legenda do mapa são os do local do quadro.</li>
                  <li>Os filtros valem para todos os mapas abertos. O período também, a não ser que você o desvincule: aí cada mapa tem o seu. <em>Funcionamento</em> mostra, por padrão, <C>local</C> e <C>apoio</C>.</li>
                  <li><em>Somente alvarás em UIP</em> restringe tudo aos lotes com UIP; <em>Mostrar lotes UIP no mapa</em> só desenha os 356 lotes.</li>
                </ul>
              </Sub>
              <Sub id="mapa-uso">
                <ul>
                  <li><strong>Ver</strong>, no topo, escolhe o que aparece: só o mapa de calor dos alvarás, só os CVCOs em pontos ou os dois. Na visão só de CVCOs, o número de cada mapa é o de obras concluídas dos usos marcados.</li>
                  <li><strong>Comparar</strong>, no topo, abre de 1 a 6 mapas. Cada mapa tem o seu local, escolhido no cabeçalho dele (na lista ou digitando parte do nome, com ou sem acento), com o número de alvarás e a participação no total de Curitiba.</li>
                  <li><strong>Vincular o período:</strong> com mais de um mapa aberto, o elo no canto de cada mapa liga ou desliga o período comum. Desligado, dá para comparar o mesmo local em anos diferentes. Como a cor é relativa a cada mapa, compare os períodos pelos números do cabeçalho.</li>
                  <li>Arraste para mover e use a roda do mouse (ou dois dedos) para aproximar; <em>enquadrar</em> volta ao local escolhido.</li>
                  <li><strong>Mapa de calor:</strong> em faixas de cor, do amarelo ao vermelho-escuro, mais alvarás. A legenda mostra em que valor cada faixa começa; áreas com pouca concentração ficam sem cor. A grade tem cerca de 40 m na escala do SERC, 110 m na de uma regional e 220 m na cidade. A cor é <strong>relativa à vista</strong>: compara lugares dentro do mesmo mapa; para comparar mapas, use os números do cabeçalho ou a escala no canto.</li>
                  <li><strong>Linhas:</strong> roxa = perímetro do SERC; coloridas = subsetores; cinza-escura = regionais; preta = local escolhido. Pontos laranja = lotes UIP.</li>
                  <li><strong>CVCOs:</strong> escolha <em>CVCOs</em> ou <em>Os dois</em> em <em>Ver</em>, no topo; os usos são marcados na coluna de filtros. Passe o mouse (ou toque) num ponto para ver ano, uso, unidades e área; obras no mesmo lote ficam no mesmo ponto. De perto, o ponto vazado indica posição aproximada.</li>
                  <li>O fundo usa só bases do IPPUC: divisa dos bairros e eixo de ruas (as locais aparecem a partir da escala de um bairro).</li>
                </ul>
              </Sub>
              <Sub id="mapa-limites">
                <ul>
                  <li>Na posição aproximada dos CVCOs, o erro típico é de poucas dezenas de metros (mediana de 17 m ao testar o método em lotes com posição conhecida; 5% passam de 160 m).</li>
                  <li>10.215 alvarás do SERC (11%) não encontram o lote e ficam sem subsetor: a soma dos subsetores é menor que o SERC.</li>
                  <li>Cerca de 21% dos alvarás têm código de atividade antigo, sem correspondência na CNAE revisada, e aparecem como <em>Não classificado</em>.</li>
                  <li>Alvarás <em>não ativos</em> sem ano de fechamento não entram no estoque nem nos fechamentos.</li>
                  <li>Um endereço pode concentrar muitos cadastros (sedes virtuais); deixar <C>remoto</C> de fora reduz esse efeito.</li>
                  <li>Os perímetros são os polígonos oficiais do IPPUC (SERC com 5,18 km²). Dos 90.477 alvarás do SERC, 90.472 caem dentro dele e nenhum alvará de fora da base do SERC cai dentro.</li>
                </ul>
              </Sub>
            </section>

            {/* ------------------------------------------------------------ créditos */}
            <section id="creditos" className="scroll-mt-4">
              <h2>Créditos</h2>
              <ul>
                <li><strong>Realização:</strong> CECD-Lab (Coordenadoria de Estatística e Ciência de Dados da UFPR), em parceria com o IPPUC.</li>
                <li><strong>Equipe:</strong> Edicleia, Gabriela, Lineu, Mateus, Vinicius e Vitor.</li>
                <li><strong>Dados:</strong> Instituto de Pesquisa e Planejamento Urbano de Curitiba (<a href="https://www.ippuc.org.br/">IPPUC</a>), com tratamento do CECD-Lab.</li>
                <li><strong>Esta versão:</strong> site estático em Next.js, React, Tailwind e MapLibre GL. <a href={REPOSITORIO}>Código</a>.</li>
              </ul>
            </section>
          </article>
        </div>
      </div>
    </div>
  );
}
