// Nota técnica do mapa: mesma organização da página "Sobre os dados" dos painéis do Portal da
// Transparência (sumário fixo à esquerda, texto num cartão, logos no fim), com as cores do site do IPPUC.
// Para corrigir o texto, basta editar as seções abaixo; o sumário sai da lista SECOES.

import type { Metadata } from 'next';
import Link from 'next/link';
import { BASE_PATH } from '../../lib/dados';

export const metadata: Metadata = { title: 'Nota técnica · Curitiba de Volta ao Centro' };

const SECOES: [string, string][] = [
  ['ficha', 'Ficha técnica'],
  ['como-usar', 'Como usar o mapa'],
  ['bases', 'Bases de dados'],
  ['tratamento', 'Tratamento dos dados'],
  ['indicadores', 'Indicadores'],
  ['filtros', 'Filtros'],
  ['leitura', 'Como ler o mapa'],
  ['perimetros', 'Perímetros do SERC'],
  ['limitacoes', 'Limitações e cuidados'],
  ['creditos', 'Créditos e fontes'],
];

function Secao({ id, children }: { id: string; children: React.ReactNode }) {
  const titulo = SECOES.find(([i]) => i === id)![1];
  return (
    <section id={id} className="nota-secao">
      <h2>{titulo}</h2>
      {children}
    </section>
  );
}

function Tabela({ cab, linhas, direita = [] }: { cab: string[]; linhas: React.ReactNode[][]; direita?: number[] }) {
  return (
    <table>
      <thead>
        <tr>{cab.map((c, i) => <th key={i} className={direita.includes(i) ? 'text-right' : ''}>{c}</th>)}</tr>
      </thead>
      <tbody>
        {linhas.map((l, i) => (
          <tr key={i}>{l.map((c, j) => <td key={j} className={direita.includes(j) ? 'text-right tabular-nums' : ''}>{c}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}

const C = ({ children }: { children: React.ReactNode }) => <code>{children}</code>;

export default function NotaTecnica() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 flex flex-none items-center gap-3 border-b-[3px] border-filete bg-escuro px-3.5 py-2.5 text-white desk:h-[54px] desk:px-5 desk:py-0">
        <Link href="/" className="flex flex-none items-center gap-1.5 border border-white/30 bg-white/5 px-2.5 py-1 text-[13px] font-semibold hover:bg-white/15">
          <span aria-hidden>‹</span> Voltar ao mapa
        </Link>
        <div className="min-w-0 flex-auto">
          <div className="truncate text-base font-bold tracking-tight desk:text-lg">Nota técnica</div>
          <div className="hidden truncate text-xs text-white/75 desk:block">Curitiba de Volta ao Centro · Mapa interativo dos alvarás comerciais</div>
        </div>
        <div className="flex-none desk:border-l desk:border-white/25 desk:pl-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${BASE_PATH}/logos/ippuc.svg`} alt="IPPUC" className="h-[22px] brightness-0 invert desk:h-7" />
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1240px] flex-1 px-4 py-7">
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-6">
          <nav aria-label="Sumário" className="nota-sumario border border-slate-200 bg-white px-4 py-3.5 lg:sticky lg:top-[72px] lg:max-h-[calc(100vh-88px)] lg:overflow-y-auto">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-slate-500">Nesta página</p>
            <ul className="flex flex-col gap-0.5">
              {SECOES.map(([id, titulo]) => (
                <li key={id}><a href={`#${id}`}>{titulo}</a></li>
              ))}
            </ul>
          </nav>

          <article className="nota border border-slate-200 bg-white px-4 py-5 sm:px-8 sm:py-7">
            <h1>Curitiba de Volta ao Centro: mapa interativo dos alvarás comerciais</h1>
            <p>
              O mapa mostra onde estão os alvarás comerciais (de funcionamento) de Curitiba e permite comparar o
              Setor Especial da Região Central (<strong>SERC</strong>) com o restante da cidade, com bairros, regionais e
              com cada subsetor do SERC. Faz parte do painel de monitoramento do <strong>Programa Curitiba de Volta ao
              Centro</strong> (Lei Complementar nº 150/2025 e Decretos nº 418 a 422/2025), desenvolvido pelo CECD-Lab/UFPR
              em parceria com o Instituto de Pesquisa e Planejamento Urbano de Curitiba (IPPUC).
            </p>
            <blockquote>
              Protótipo em desenvolvimento. Números e regras podem mudar à medida que as bases forem revisadas com o IPPUC.
            </blockquote>

            <Secao id="ficha">
              <Tabela
                cab={['Campo', 'Valor']}
                linhas={[
                  ['Painel', 'Curitiba de Volta ao Centro: mapa interativo dos alvarás comerciais'],
                  ['Unidade de análise', 'Alvará comercial (de funcionamento)'],
                  ['Cobertura temporal', '2015 a 2025 (alvarás vigentes em algum momento do período)'],
                  ['Cobertura espacial', 'Curitiba: 75 bairros, 10 regionais, o SERC e os seus 7 subsetores'],
                  ['Registros', '969.517 alvarás com localização, dos quais 90.477 no SERC'],
                  ['Fonte dos dados', 'IPPUC: alvarás comerciais, lotes do SERC, perímetros oficiais e malha da cidade'],
                  ['Periodicidade de atualização', 'A cada nova extração das bases enviada pelo IPPUC'],
                  ['Elaboração', 'CECD-Lab (Coordenadoria de Estatística e Ciência de Dados da UFPR), em parceria com o IPPUC'],
                ]}
              />
            </Secao>

            <Secao id="como-usar">
              <ul>
                <li><strong>Filtros</strong> ficam na coluna da esquerda e valem para todos os mapas abertos. <em>Limpar filtros</em> volta tudo ao padrão e <em>Recolher</em> esconde a coluna para o mapa ganhar espaço.</li>
                <li><strong>Comparar</strong>, no topo, abre de 1 a 6 mapas lado a lado. Cada mapa tem o seu <strong>local</strong>, escolhido na lista do cabeçalho do mapa: Curitiba, SERC, restante da cidade, um subsetor do SERC, uma regional ou um bairro.</li>
                <li>Ao lado do local aparecem o <strong>número de alvarás</strong> do indicador escolhido e a <strong>participação</strong> desse local no total de Curitiba.</li>
                <li>Arraste o mapa para mover e use a roda do mouse (ou dois dedos) para aproximar. O botão de <strong>enquadrar</strong> volta a vista para o local escolhido e o <strong>×</strong> fecha o mapa.</li>
                <li>Filtros, perímetros e mapas abertos continuam iguais ao recarregar a página na mesma aba do navegador.</li>
              </ul>
            </Secao>

            <Secao id="bases">
              <p>A chave que liga as bases é a <strong>Indicação Fiscal</strong>, o código de 8 dígitos de cada lote.</p>
              <Tabela
                cab={['Base', 'O que contém', 'Registros', 'Uso no mapa']}
                direita={[2]}
                linhas={[
                  [<C key="a">alvaras_comerciais_curitiba_limpo_20260923.csv</C>, 'Alvarás comerciais de toda a cidade, já tratados, com latitude e longitude', '1.144.693', 'Base principal'],
                  [<C key="a">alvaras_comerciais_serc_limpo_20260923.csv</C>, 'Alvarás localizados no SERC', '113.544', 'Define quais alvarás são do SERC'],
                  [<C key="a">Lotes Serc 260923.xlsx</C>, 'Lotes do SERC com coordenadas, bairro, zoneamento, subsetor e marcação de UIP', '5.017 lotes', 'Subsetor de cada alvará e lotes UIP'],
                  [<><C>05_shapes.zip</C>: <C>serc_limites</C> e <C>serc_subsetores</C></>, 'Polígonos oficiais do SERC e dos 7 subsetores (IPPUC, SIRGAS 2000 / UTM 22S, arquivo de 30/10/2025)', '1 + 9 polígonos', 'Perímetros desenhados no mapa'],
                  ['Divisa de bairros e de regionais (IPPUC)', <>Polígonos oficiais, baixados de <a href="https://ippuc.org.br/geodownloads/geo.htm">ippuc.org.br/geodownloads</a></>, '75 + 10', 'Fundo do mapa, bairro e regional de cada alvará'],
                  ['Eixo de ruas (IPPUC)', 'Eixo das vias de Curitiba com a hierarquia viária, do mesmo site', '~40 mil trechos', 'Ruas no fundo do mapa'],
                  [<C key="a">CNAE_Detalhado_Completo_semvazio.csv</C>, 'Dicionário CNAE com seção, denominação e as atividades estratégicas do Decreto 420', '1.332 atividades', 'Filtros de atividade'],
                ]}
              />
              <p>
                O <C>05_shapes.zip</C> traz também os lotes, as quadras, o eixo de ruas recortado no SERC e os 4 eixos
                prioritários. Os lotes do shape são os mesmos 5.017 da planilha, com o mesmo subsetor; quadras e eixos
                prioritários ainda não aparecem no mapa.
              </p>
            </Secao>

            <Secao id="tratamento">
              <p>
                O script <C>aba3_mapa/preparar_dados.py</C> lê as bases originais e grava os arquivos usados pelo painel.
                Em seguida, <C>aba3_next/scripts/exportar_dados.py</C> empacota os alvarás para o site (4,1 MB compactados,
                baixados uma vez pelo navegador, que faz todas as contas) e <C>aba3_next/scripts/cortar_ruas.py</C> corta
                as ruas em blocos, para o mapa baixar só a área visível. Os três precisam rodar de novo sempre que as bases
                forem atualizadas.
              </p>
              <ol>
                <li><strong>Localização.</strong> Só entram alvarás com latitude e longitude (99% da base; 11.411 ficam de fora).</li>
                <li><strong>Recorte de tempo.</strong> Ficam os alvarás <strong>vigentes em algum momento de 2015 a 2025</strong>: emitidos até 2025 e não fechados antes de 2015. Resultado: 969.517 alvarás, 90.477 no SERC.</li>
                <li><strong>SERC.</strong> Um alvará é do SERC quando aparece na base <C>alvaras_comerciais_serc</C> (ligação pelo campo <C>OBJECTID</C>).</li>
                <li><strong>Atividade econômica.</strong> O código da atividade principal (<C>cod_ativ_principal_rev</C>) é cruzado com o dicionário CNAE. Cerca de 21% dos alvarás têm código antigo, sem correspondência na CNAE revisada, e ficam como <em>Não classificado (código antigo)</em>.</li>
                <li><strong>Lotes do SERC.</strong> Pela Indicação Fiscal, cada alvará recebe a marcação de <strong>UIP</strong> (Unidade de Interesse de Preservação) e o <strong>subsetor</strong>. 89% dos alvarás do SERC encontram o seu lote.</li>
                <li><strong>Coordenadas.</strong> Lotes e perímetros vêm em UTM zona 22S (SIRGAS 2000) e são convertidos para latitude e longitude em WGS 84. A conversão foi conferida contra as coordenadas dos alvarás (diferença mediana abaixo de 1 cm).</li>
                <li><strong>Bairros e regionais.</strong> Cada alvará recebe o bairro em que cai (100% dos alvarás com localização). A regional de cada bairro é a de maior área em comum, e o valor de uma regional é a soma dos seus bairros.</li>
                <li><strong>Ruas.</strong> O eixo de ruas do IPPUC é separado em ruas principais (hierarquias 1 a 3: estruturais, arteriais e coletoras) e ruas locais; as vias oficiais ainda não implantadas ficam de fora.</li>
              </ol>
            </Secao>

            <Secao id="indicadores">
              <p>O indicador é escolhido no filtro <strong>Indicador</strong> e sempre respeita os demais filtros.</p>
              <Tabela
                cab={['Indicador', 'Como é calculado']}
                linhas={[
                  [<strong key="i">Aberturas</strong>, 'Alvarás com ano de emissão dentro do período escolhido'],
                  [<strong key="i">Fechamentos</strong>, 'Alvarás com ano de fechamento (baixa ou cancelamento) dentro do período'],
                  [<strong key="i">Estoque ativo</strong>, 'Alvarás abertos no fim do último ano do período: emitidos até esse ano e fechados depois dele. Alvarás sem ano de fechamento contam só se a situação atual for ativa'],
                  [<strong key="i">Participação (%)</strong>, 'Valor do local ÷ valor de Curitiba inteira, com os mesmos filtros'],
                ]}
              />
            </Secao>

            <Secao id="filtros">
              <ul>
                <li><strong>Período</strong>: intervalo de anos (2015 a 2025), pelos cursores ou digitando o ano. Para o estoque ativo vale o último ano do intervalo.</li>
                <li><strong>Indicador</strong>: aberturas, fechamentos ou estoque ativo.</li>
                <li><strong>Seção CNAE</strong>: grandes grupos de atividade (comércio, serviços, indústria…).</li>
                <li><strong>Atividades estratégicas (Decreto 420)</strong>: grupos de atividades incentivadas pelo programa (apoio e serviço, gastronomia e alimentação, economia criativa, turismo e comércio/serviço de proximidade) e as não estratégicas.</li>
              </ul>
              <p>As listas de seleção funcionam como no Portal da Transparência: busca, <em>Apenas</em> para ficar só com uma opção, <em>Selecionar todos</em> / <em>Desmarcar todos</em> e <em>Restaurar</em> para voltar ao padrão.</p>
              <p>Em <strong>Mais filtros</strong> (o número ao lado diz quantos estão fora do padrão):</p>
              <ul>
                <li><strong>Atividade detalhada (CNAE)</strong>: atividades específicas. A lista se ajusta à seção escolhida.</li>
                <li><strong>Funcionamento</strong>: classificação <C>local</C>, <C>apoio</C> ou <C>remoto</C> da base tratada (prioridade local &gt; apoio &gt; remoto). Por padrão o mapa mostra <C>local</C> e <C>apoio</C> e deixa de fora os cadastros <C>remoto</C>, que tendem a não representar atividade no endereço.</li>
                <li><strong>Tipo de negócio</strong>: empresa, autônomo ou MEI.</li>
                <li><strong>Patrimônio (UIP)</strong>: <em>Somente alvarás em UIP</em> restringe tudo aos lotes com Unidade de Interesse de Preservação; <em>Mostrar lotes UIP no mapa</em> só desenha os 356 lotes UIP do SERC.</li>
              </ul>
              <p><strong>Perímetros no mapa</strong> liga e desliga o contorno do SERC, de cada subsetor (SHBE, SBE, ST-01 a ST-04 e SRF; o nome completo aparece ao parar o mouse) e das regionais.</p>
            </Secao>

            <Secao id="leitura">
              <p>
                O fundo usa só bases do IPPUC, sem mapa da internet: a divisa dos bairros (cinza-claro) e o eixo de ruas
                (branco). As ruas principais aparecem sempre; as locais, a partir da escala de um bairro. O mapa fica
                limitado aos arredores de Curitiba.
              </p>
              <h3>Mapa de calor</h3>
              <p>
                Quanto mais forte a cor (do amarelo ao vermelho), maior a concentração de alvarás. Os alvarás são somados
                numa grade cujo tamanho depende da área visível: cerca de 40 m quando a vista é do tamanho do SERC ou de um
                bairro, 110 m na escala de uma regional e 220 m na cidade inteira.
              </p>
              <p>
                A cor é <strong>relativa à vista</strong>: as áreas mais densas do que aparece na tela chegam ao vermelho. A
                escala no canto do mapa mostra quantos alvarás por km² (aproximadamente) correspondem ao vermelho naquela
                vista. Por isso a cor compara lugares <strong>dentro do mesmo mapa</strong>; para comparar mapas, filtros
                ou zooms diferentes, use os números do cabeçalho ou a escala.
              </p>
              <h3>Linhas e pontos</h3>
              <ul>
                <li><strong>Linha azul e fundo azul-claro</strong>: perímetro oficial do SERC.</li>
                <li><strong>Linhas coloridas</strong>: subsetores do SERC (as cores estão em <em>Perímetros no mapa</em>).</li>
                <li><strong>Linha cinza-escura</strong>: divisa das regionais.</li>
                <li><strong>Contorno preto</strong>: local escolhido no mapa (não aparece para Curitiba e restante da cidade).</li>
                <li><strong>Pontos laranja</strong>: lotes UIP do SERC, quando ligados. Ao parar o mouse aparece o endereço.</li>
              </ul>
            </Secao>

            <Secao id="perimetros">
              <p>
                Desde dezembro de 2026 os perímetros do SERC e dos subsetores são os <strong>polígonos oficiais do IPPUC</strong>
                (<C>serc_limites</C> e <C>serc_subsetores</C>). Antes eram desenhados a partir dos pontos dos lotes, e a
                borda passava por dentro das quadras. O SERC oficial tem 5,18 km² (o aproximado tinha 4,79 km²); a maior
                diferença é o Setor Rodoferroviária, que passou de 0,11 para 0,30 km². Os setores de Transição 01 e 02 têm
                duas partes separadas cada.
              </p>
              <p>
                <strong>O polígono não muda os números.</strong> Ele serve para desenhar e enquadrar o mapa. Quem define se
                um alvará é do SERC é a base de alvarás do SERC, e o subsetor vem do lote, pela Indicação Fiscal. Conferência
                com os polígonos oficiais: dos 90.477 alvarás do SERC, 90.472 caem dentro do perímetro (5 ficam na borda, do
                lado de fora), e nenhum alvará fora da base do SERC cai dentro dele.
              </p>
            </Secao>

            <Secao id="limitacoes">
              <ul>
                <li><strong>Subsetores contam menos do que o SERC.</strong> 10.215 alvarás do SERC (11%) não encontram o seu lote na planilha e ficam sem subsetor. Por isso a soma dos subsetores é menor que o total do SERC.</li>
                <li>Cerca de 21% dos alvarás têm código de atividade antigo e ficam como <em>Não classificado</em> nos filtros de atividade.</li>
                <li>2026 fica fora do recorte (ano incompleto).</li>
                <li>Alvarás com situação <em>não ativo</em> e sem ano de fechamento não entram no estoque, mas também não aparecem como fechamentos.</li>
                <li>Em atividades raras ou locais pequenos, poucos alvarás bastam para mudar muito a participação.</li>
                <li>Um mesmo endereço pode concentrar muitos cadastros (por exemplo, sedes virtuais de empresas). O filtro <em>Funcionamento</em>, que por padrão deixa de fora os cadastros <C>remoto</C>, reduz esse efeito.</li>
              </ul>
            </Secao>

            <Secao id="creditos">
              <ul>
                <li><strong>Realização:</strong> CECD-Lab (Coordenadoria de Estatística e Ciência de Dados da UFPR), em parceria com o IPPUC.</li>
                <li><strong>Equipe:</strong> Edicleia, Gabriela, Lineu, Mateus, Vinicius e Vitor.</li>
                <li><strong>Dados:</strong> alvarás comerciais, lotes e perímetros do SERC fornecidos pelo IPPUC (tratamento CECD-Lab).</li>
                <li><strong>Mapa:</strong> divisa de bairros, divisa de regionais e eixo de ruas do <a href="https://ippuc.org.br/geodownloads/geo.htm">IPPUC</a>.</li>
                <li><strong>Ferramentas:</strong> Python (pandas, shapely), Next.js, React, Tailwind e MapLibre GL.</li>
                <li><strong>Links:</strong> <a href="https://www.ippuc.org.br/">IPPUC</a> · <a href="https://hipervisor.ippuc.org.br/">Hipervisor IPPUC</a></li>
              </ul>
            </Secao>
          </article>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-10 gap-y-4 border-t border-slate-300 pt-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${BASE_PATH}/logos/ippuc.svg`} alt="IPPUC" className="h-9" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${BASE_PATH}/logos/cecd.png`} alt="CECD-Lab / UFPR" className="h-12" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${BASE_PATH}/logos/ufpr.png`} alt="UFPR" className="h-12" />
        </div>
      </div>
    </div>
  );
}
