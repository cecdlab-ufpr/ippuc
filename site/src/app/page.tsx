// Página inicial: apresentação do programa, as três abas e o contexto.
// O desenho de Curitiba com o SERC é montado na compilação, a partir da malha oficial em public/dados.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import Link from 'next/link';
import { COR_SERC } from '../lib/cores';

type Anel = number[][];
type Geo = { features: { geometry: { type: string; coordinates: unknown } }[] };

function aneis(g: { type: string; coordinates: unknown }): Anel[] {
  if (g.type === 'Polygon') return g.coordinates as Anel[];
  if (g.type === 'MultiPolygon') return (g.coordinates as Anel[][]).flat();
  return [];
}

function desenho() {
  const ler = (n: string) => JSON.parse(readFileSync(path.join(process.cwd(), 'public', 'dados', n), 'utf-8')) as Geo;
  const bairros = ler('bairros.geojson').features.flatMap((f) => aneis(f.geometry));
  const serc = ler('serc_perimetro.geojson').features.flatMap((f) => aneis(f.geometry));
  const pts = bairros.flat();
  const x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0]));
  const y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
  const k = Math.min(370 / (x1 - x0), 250 / (y1 - y0));
  const ox = (400 - (x1 - x0) * k) / 2, oy = (280 - (y1 - y0) * k) / 2;
  const d = (r: Anel) => {
    const passo = Math.max(1, Math.floor(r.length / 180));
    return 'M' + r.filter((_, i) => i % passo === 0).map((p) => `${(ox + (p[0] - x0) * k).toFixed(1)},${(oy + (y1 - p[1]) * k).toFixed(1)}`).join(' L') + ' Z';
  };
  return { fundo: bairros.map(d), serc: serc.map(d) };
}

const ABAS = [
  { href: '/descritiva/', num: '01 · QUANTITATIVOS', titulo: 'Estatística descritiva', texto: 'Alvarás de construção e comerciais, CVCOs, área, unidades residenciais e perfil dos lotes.', link: 'Explorar dados' },
  { href: '/indicadores/', num: '02 · MONITORAMENTO', titulo: 'Indicadores econômicos', texto: 'Indicadores ECO, evolução temporal, recortes territoriais e comparação por marcos do programa.', link: 'Explorar indicadores' },
  { href: '/mapa/', num: '03 · TERRITÓRIO', titulo: 'Mapa interativo', texto: 'Concentração de alvarás comerciais, aberturas, fechamentos e estoque ativo por região, com até 6 mapas lado a lado.', link: 'Explorar mapa' },
];

export default function Inicio() {
  const { fundo, serc } = desenho();
  return (
    <>
      <main className="portal-main">
        <section className="portal-hero">
          <div className="portal-hero-text">
            <div className="portal-kicker">Monitoramento urbano · transparência pública</div>
            <h1>Curitiba de<br />Volta ao Centro</h1>
            <p>
              Acompanhe a evolução urbana e econômica da região central e sua participação no conjunto da cidade. Explore
              os dados, os indicadores e a distribuição territorial dos alvarás.
            </p>
            <p className="portal-law">Lei Complementar nº 150/2025 · Decretos nº 418 a 422/2026</p>
          </div>
          <div className="portal-art">
            <svg viewBox="0 0 400 280" role="img" aria-label="Município de Curitiba, com o perímetro do SERC em roxo">
              {fundo.map((p, i) => <path key={`b${i}`} d={p} fill="#ffffff" stroke="#bdbfc1" strokeWidth={0.55} />)}
              {serc.map((p, i) => <path key={`s${i}`} d={p} fill={COR_SERC} />)}
              <rect x="18" y="250" width="9" height="9" fill={COR_SERC} />
              <text x="33" y="259" fontSize="10" fill="#231f20">SERC · Setor Especial da Região Central</text>
            </svg>
          </div>
        </section>

        <h2 className="portal-section-title">Explore os dados</h2>
        <section className="portal-grid" aria-label="Abas do painel">
          {ABAS.map((a) => (
            <Link key={a.href} className="portal-card" href={a.href}>
              <div className="barra-titulo"><h2>{a.titulo}</h2></div>
              <span className="num">{a.num}</span>
              <p>{a.texto}</p>
              <span className="link botao">{a.link} →</span>
            </Link>
          ))}
        </section>

        <section className="portal-context">
          <article>
            <div className="barra-titulo"><h2>Sobre o recorte territorial</h2></div>
            <p>
              O Setor Especial da Região Central (SERC) é analisado em comparação com o restante do município. As abas
              podem ter períodos, critérios e filtros distintos.
            </p>
          </article>
          <article>
            <div className="barra-titulo"><h2>Metodologia e fontes</h2></div>
            <p>
              Consulte as regras de tratamento, definições, fórmulas, limites de interpretação e fontes de dados de cada
              aba.
            </p>
            <Link className="botao" href="/notas/">Acessar notas técnicas →</Link>
          </article>
        </section>
      </main>
    </>
  );
}
