'use client';

// Um mapa (um quadro da comparação), em MapLibre direto.
// Fundo: malha de bairros (GeoJSON) e ruas do IPPUC em pedaços vetoriais pré-cortados
// (scripts/cortar_ruas.py). Calor: camada própria na placa de vídeo (lib/calorGL.ts) com os 3 níveis de
// detalhe da cidade inteira já carregados; arrastar e dar zoom só troca o nível e recalibra a cor.
// Por cima: perímetros, contorno do local escolhido, lotes UIP, CVCOs (pontos) e a escala do calor.

import maplibregl, { type GeoJSONSource, type LngLatBoundsLike, type Map as MapaML } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { FeatureCollection, Geometry, Point } from 'geojson';
import { useEffect, useRef, useState } from 'react';
import { calibrar, nivelDaVista, raioAtual, type Calibracao, type DadosCalor, type Malhas } from '../lib/calor';
import { CamadaCalor, type Faixas } from '../lib/calorGL';
import { PontoCvco } from './Controles';
import { BASE_PATH, type Base, type Malha } from '../lib/dados';
import { CORES_CVCO, GRUPOS_CVCO, type Cvcos, type PropCvco } from '../lib/cvco';
import { CORES_SUBSETOR, COR_SERC, COR_TITULO, COR_UIP, rgba } from '../lib/cores';

const ZOOM_MAX = 17;
const TRANSICAO_MS = 250;

// faixas do calor: a densidade em que cada uma começa (fração do valor que chega ao vermelho) e a cor.
// Abaixo da primeira, o mapa fica sem cor.
const FAIXAS: Faixas = [
  [0.1, [255, 237, 160, 0.7]], [0.25, [254, 204, 92, 0.8]], [0.4, [253, 157, 67, 0.88]],
  [0.6, [244, 104, 50, 0.93]], [0.8, [220, 40, 32, 0.96]], [1, [150, 0, 38, 1]],
];

const LARGURA_PRINCIPAIS: maplibregl.ExpressionSpecification = [
  'interpolate', ['exponential', 1.5], ['zoom'],
  10, ['match', ['get', 'h'], 1, 1.3, 2, 0.8, 0.45],
  13, ['match', ['get', 'h'], 1, 3.2, 2, 2.2, 1.4],
  16, ['match', ['get', 'h'], 1, 10, 2, 7.5, 5],
];
const LARGURA_LOCAIS: maplibregl.ExpressionSpecification = [
  'interpolate', ['exponential', 1.5], ['zoom'], 12.5, 0.5, 14, 1.2, 16, 3.5,
];
const VAZIO: FeatureCollection = { type: 'FeatureCollection', features: [] };

// CVCO: um ponto por obra concluída, na cor do uso. De perto, a posição aproximada fica vazada (só o contorno).
const COR_CVCO: maplibregl.ExpressionSpecification = ['match', ['get', 'g'], 0, CORES_CVCO[0], 1, CORES_CVCO[1], 2, CORES_CVCO[2], CORES_CVCO[3]];
const ZOOM_VAZADO = 13.5;
const PINTURA_CVCO: maplibregl.CircleLayerSpecification['paint'] = {
  'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 1.7, 12, 2.6, 14, 4.5, 17, 7],
  'circle-color': ['step', ['zoom'], COR_CVCO, ZOOM_VAZADO, ['case', ['==', ['get', 'ap'], 1], '#ffffff', COR_CVCO]],
  'circle-stroke-color': ['step', ['zoom'], '#ffffff', ZOOM_VAZADO, ['case', ['==', ['get', 'ap'], 1], COR_CVCO, '#ffffff']],
  'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 10, 0.3, 12, 0.6, 14, 1.4, 17, 2],
};
const inteiro = (n: number) => n.toLocaleString('pt-BR');

/** Dica de um ponto: os CVCOs que estão ali (um lote pode ter vários). */
function dicaCvco(ps: PropCvco[]): HTMLElement {
  const caixa = document.createElement('div');
  const linha = (texto: string, negrito = false) => {
    const d = caixa.appendChild(document.createElement('div'));
    d.textContent = texto;
    if (negrito) d.style.fontWeight = '600';
  };
  if (ps.length > 1) linha(`${ps.length} CVCOs neste ponto`, true);
  ps.slice(0, 3).forEach((p) => {
    linha(`CVCO ${p.ano} · ${p.uso}`, ps.length === 1);
    linha([p.un ? `${inteiro(p.un)} ${p.un === 1 ? 'unidade residencial' : 'unidades residenciais'}` : '', `${inteiro(p.area)} m² construídos`].filter(Boolean).join(' · '));
  });
  if (ps.length > 3) linha(`e mais ${ps.length - 3}`);
  linha(`${ps[0].bairro}${ps[0].ap ? ' · posição aproximada (mesma quadra)' : ''}`);
  return caixa;
}

type Caixa = [number, number, number, number]; // oeste, sul, leste, norte

export function caixaDe(geoms: Geometry[]): Caixa | null {
  let o = Infinity, s = Infinity, l = -Infinity, n = -Infinity;
  const visitar = (c: unknown): void => {
    if (Array.isArray(c) && typeof c[0] === 'number') {
      const [x, y] = c as number[];
      if (x < o) o = x;
      if (x > l) l = x;
      if (y < s) s = y;
      if (y > n) n = y;
    } else if (Array.isArray(c)) c.forEach(visitar);
  };
  geoms.forEach((g) => 'coordinates' in g && visitar(g.coordinates));
  return isFinite(o) ? [o, s, l, n] : null;
}

/** Geometrias do local escolhido (vazio para a cidade toda e o restante da cidade). */
export function geometriaRegiao(malha: Malha, regiao: string): Geometry[] {
  const por = (geo: Malha['bairros'], nome: string) =>
    geo.features.filter((f) => f.properties.nome === nome).map((f) => f.geometry);
  if (regiao === 'SERC') return malha.serc.features.map((f) => f.geometry);
  if (regiao.startsWith('SERC · ')) return por(malha.subsetores, regiao.slice(7));
  if (regiao.startsWith('Regional · ')) return por(malha.regionais, regiao.slice(11));
  if (regiao.startsWith('Bairro · ')) return por(malha.bairros, regiao.slice(9));
  return [];
}

/** Número "redondo" para a escala (2 algarismos). */
function redondo(v: number) {
  if (!isFinite(v) || v <= 0) return '0';
  const mag = Math.pow(10, Math.floor(Math.log10(v)) - 1);
  return (Math.round(v / mag) * mag).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
}

declare global {
  interface Window {
    __tempos?: Record<string, number>;
    __mapas?: MapaML[];
  }
}

interface Props {
  base: Base;
  malha: Malha;
  malhas: Malhas;
  dados: DadosCalor;
  regiao: string;
  perimetros: string[];
  mostrarUips: boolean;
  mostrarCalor: boolean; // falso = só os pontos de CVCO
  cvcos: Cvcos | null; // null = pontos desligados
  gruposCvco: number[]; // usos marcados na legenda
  periodo: [number, number];
  contagemCvco: number[] | null; // CVCOs do local, por grupo de uso
  enquadrar: number; // muda a cada pedido de enquadrar o local
}

export default function Mapa({ base, malha, malhas, dados, regiao, perimetros, mostrarUips, mostrarCalor, cvcos, gruposCvco, periodo, contagemCvco, enquadrar }: Props) {
  const div = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaML | null>(null);
  const camada = useRef<CamadaCalor | null>(null);
  const pronto = useRef(false);
  const mexido = useRef(false); // a pessoa arrastou ou deu zoom desde o último enquadramento
  const [escala, setEscala] = useState<number | null>(null);

  // estado lido a cada quadro pelo desenho do calor (fora do React, sem re-renderizar)
  const est = useRef({
    dados,
    cal: new Map<number, Calibracao & { versao: number }>(),
    intens: { de: 1, alvo: 1, t0: 0 },
  });
  est.current.dados = dados;
  const atual = useRef({ perimetros, mostrarUips, mostrarCalor, regiao, cvcos, gruposCvco, periodo });
  atual.current = { perimetros, mostrarUips, mostrarCalor, regiao, cvcos, gruposCvco, periodo };
  const cvcosNoMapa = useRef<Cvcos | null>(null);

  const cidade = caixaDe(malha.regionais.features.map((f) => f.geometry))!;

  function recalibrar(map: MapaML, nivel = nivelDaVista(map)) {
    const e = est.current;
    const c = calibrar(base, malhas, e.dados, nivel, map);
    e.cal.set(nivel, { ...c, versao: e.dados.versao });
    const agora = performance.now();
    const f = Math.min((agora - e.intens.t0) / TRANSICAO_MS, 1);
    e.intens = { de: e.intens.de + (e.intens.alvo - e.intens.de) * f, alvo: c.intensidade, t0: agora };
    setEscala(c.saturacao);
    map.triggerRepaint();
  }

  // chamado pela camada a cada quadro: nível pela vista, raio pelo zoom, cor já calibrada
  function parametros(map: MapaML) {
    const e = est.current;
    const nivel = nivelDaVista(map);
    let c = e.cal.get(nivel);
    if (!c || c.versao !== e.dados.versao) {
      recalibrar(map, nivel);
      c = e.cal.get(nivel)!;
    }
    const f = Math.min((performance.now() - e.intens.t0) / TRANSICAO_MS, 1);
    if (f < 1) map.triggerRepaint();
    return {
      nivel, raio: raioAtual(nivel, map.getZoom()), zmax: c.zmax,
      intensidade: e.intens.de + (e.intens.alvo - e.intens.de) * f,
    };
  }

  function aplicarVisibilidade() {
    const map = mapa.current;
    if (!map || !pronto.current) return;
    const ligados = new Set(atual.current.perimetros);
    const vis = (id: string, on: boolean) => map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    vis('serc-fundo', ligados.has('serc'));
    vis('serc-linha', ligados.has('serc'));
    vis('regionais', ligados.has('regionais'));
    malha.subsetores.features.forEach((f, i) => vis(`sub${i}`, ligados.has(`sub:${f.properties.nome}`)));
    vis('uips', atual.current.mostrarUips);
    vis('calor', atual.current.mostrarCalor);
  }

  function aplicarCvcos() {
    const map = mapa.current;
    if (!map || !pronto.current) return;
    const { cvcos: c, gruposCvco: grupos, periodo: [ini, fim] } = atual.current;
    if (c && cvcosNoMapa.current !== c) {
      (map.getSource('cvcos') as GeoJSONSource).setData(c.pontos as FeatureCollection);
      cvcosNoMapa.current = c;
    }
    map.setFilter('cvcos', ['all', ['>=', ['get', 'ano'], ini], ['<=', ['get', 'ano'], fim], ['in', ['get', 'g'], ['literal', grupos]]]);
    map.setLayoutProperty('cvcos', 'visibility', c ? 'visible' : 'none');
  }

  function aplicarRegiao() {
    const map = mapa.current;
    if (!map || !pronto.current) return;
    const geoms = geometriaRegiao(malha, atual.current.regiao);
    (map.getSource('regiao') as GeoJSONSource).setData({
      type: 'FeatureCollection', features: geoms.map((g) => ({ type: 'Feature', properties: {}, geometry: g })),
    });
  }

  function irParaRegiao(animar = true) {
    const map = mapa.current;
    if (!map) return;
    mexido.current = false;
    const c = caixaDe(geometriaRegiao(malha, atual.current.regiao)) ?? cidade;
    map.fitBounds([[c[0], c[1]], [c[2], c[3]]], { padding: 28, maxZoom: 16.5, duration: animar ? 600 : 0 });
  }

  function enviarDados() {
    const t0 = performance.now();
    est.current.dados.niveis.forEach((nv, i) => camada.current?.definirNivel(i, nv.celulas));
    if (mapa.current && pronto.current) recalibrar(mapa.current);
    window.__tempos = { ...(window.__tempos || {}), enviar_calor_ms: Math.round((performance.now() - t0) * 10) / 10 };
  }

  // ---- criação do mapa (uma vez por quadro)
  useEffect(() => {
    if (!div.current) return;
    const [o, s, l, n] = cidade;
    const caixa = caixaDe(geometriaRegiao(malha, regiao)) ?? cidade;
    const map = new maplibregl.Map({
      container: div.current,
      style: { version: 8, sources: {}, layers: [{ id: 'fundo', type: 'background', paint: { 'background-color': '#cfdad6' } }] },
      bounds: [[caixa[0], caixa[1]], [caixa[2], caixa[3]]],
      fitBoundsOptions: { padding: 28, maxZoom: 16.5 },
      // folga larga dos lados: com menos, um quadro largo não consegue mostrar a cidade inteira
      maxBounds: [[o - 0.6, s - 0.08], [l + 0.6, n + 0.08]] as LngLatBoundsLike,
      maxZoom: ZOOM_MAX,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      attributionControl: false,
    });
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    mapa.current = map;
    window.__mapas = [...(window.__mapas || []).filter((m) => m !== map), map]; // para medir no console

    map.on('load', () => {
      const geo = (id: string, data: FeatureCollection) => map.addSource(id, { type: 'geojson', data, tolerance: 0.5 });
      geo('bairros', malha.bairros as FeatureCollection);
      geo('regionais', malha.regionais as FeatureCollection);
      geo('serc', malha.serc as FeatureCollection);
      geo('regiao', VAZIO);
      geo('cvcos', VAZIO);
      geo('uips', {
        type: 'FeatureCollection',
        features: malha.uips.map(([la, lo, end]) => ({
          type: 'Feature', properties: { end }, geometry: { type: 'Point', coordinates: [lo, la] },
        })),
      });
      malha.subsetores.features.forEach((f, i) => geo(`sub${i}`, { type: 'FeatureCollection', features: [f] }));
      // ruas: pedaços vetoriais prontos (só os da área visível são baixados)
      map.addSource('ruas', {
        type: 'vector', minzoom: 9, maxzoom: 14, bounds: [o - 0.02, s - 0.02, l + 0.02, n + 0.02],
        tiles: [`${window.location.origin}${BASE_PATH}/tiles/ruas/{z}/{x}/{y}.pbf`],
      });

      const linha = (id: string, source: string, cor: string, largura: number | maplibregl.ExpressionSpecification, extra = {}) =>
        map.addLayer({ id, type: 'line', source, paint: { 'line-color': cor, 'line-width': largura },
                       layout: { 'line-join': 'round', 'line-cap': 'round' }, ...extra });

      // embaixo do calor
      map.addLayer({ id: 'bairros-fundo', type: 'fill', source: 'bairros', paint: { 'fill-color': '#f3f6f5' } });
      linha('ruas-locais', 'ruas', '#ffffff', LARGURA_LOCAIS, { 'source-layer': 'locais', minzoom: 12.5 });
      linha('ruas-principais', 'ruas', '#ffffff', LARGURA_PRINCIPAIS, { 'source-layer': 'principais' });
      map.addLayer({ id: 'serc-fundo', type: 'fill', source: 'serc', paint: { 'fill-color': rgba(COR_SERC, 0.07) } });
      linha('bairros-linha', 'bairros', '#bdbfc1', 0.7);
      // calor
      const calor = new CamadaCalor('calor', malhas.origem, FAIXAS, parametros);
      camada.current = calor;
      map.addLayer(calor);
      // por cima do calor
      linha('destaque', 'regiao', rgba(COR_TITULO, 0.85), 4.5);
      linha('regionais', 'regionais', '#727376', 2);
      linha('serc-linha', 'serc', COR_SERC, 3);
      malha.subsetores.features.forEach((f, i) => linha(`sub${i}`, `sub${i}`, CORES_SUBSETOR[f.properties.nome] ?? '#555555', 2.5));
      map.addLayer({ id: 'cvcos', type: 'circle', source: 'cvcos', paint: PINTURA_CVCO, layout: { visibility: 'none' } });
      map.addLayer({ id: 'uips', type: 'circle', source: 'uips',
                     paint: { 'circle-radius': 3.5, 'circle-color': COR_UIP, 'circle-opacity': 0.9 } });

      const dica = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8, maxWidth: '320px' });
      map.on('mousemove', 'uips', (e) => {
        const f = e.features?.[0];
        if (!f) return;
        dica.setLngLat((f.geometry as Point).coordinates as [number, number]).setText(`UIP · ${f.properties.end}`).addTo(map);
      });
      map.on('mouseleave', 'uips', () => dica.remove());
      const mostrarCvco = (e: maplibregl.MapLayerMouseEvent) => {
        const f = e.features?.[0];
        if (!f) return;
        const [lo, la] = (f.geometry as Point).coordinates;
        // só os que estão no mesmo lugar do ponto de cima (os vizinhos ficam para quando o mouse chegar neles)
        const juntos = e.features!.filter((x) => {
          const [o2, a2] = (x.geometry as Point).coordinates;
          return Math.abs(o2 - lo) < 2e-5 && Math.abs(a2 - la) < 2e-5;
        });
        map.getCanvas().style.cursor = 'pointer';
        dica.setLngLat([lo, la]).setDOMContent(dicaCvco(juntos.map((x) => x.properties as PropCvco))).addTo(map);
      };
      map.on('mousemove', 'cvcos', mostrarCvco);
      map.on('click', 'cvcos', mostrarCvco); // no celular, o toque
      map.on('mouseleave', 'cvcos', () => {
        map.getCanvas().style.cursor = '';
        dica.remove();
      });

      pronto.current = true;
      aplicarVisibilidade();
      aplicarRegiao();
      aplicarCvcos();
      enviarDados();
    });
    // fim do arraste ou do zoom: só recalibra a cor (os dados já estão todos na placa de vídeo)
    map.on('moveend', () => pronto.current && recalibrar(map));
    map.on('movestart', (e) => {
      if ((e as { originalEvent?: Event }).originalEvent) mexido.current = true;
    });

    // o quadro mudou de tamanho (ao abrir ou fechar outros mapas, ou girar o celular): se a pessoa ainda
    // não mexeu neste mapa, ele volta a enquadrar o local
    const obs = new ResizeObserver(() => {
      map.resize();
      if (!mexido.current) irParaRegiao(false);
    });
    obs.observe(div.current);
    return () => {
      obs.disconnect();
      window.__mapas = (window.__mapas || []).filter((m) => m !== map);
      map.remove();
      mapa.current = null;
      camada.current = null;
      pronto.current = false;
      cvcosNoMapa.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (pronto.current) enviarDados();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados]);
  useEffect(aplicarVisibilidade, [perimetros, mostrarUips, mostrarCalor]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(aplicarCvcos, [cvcos, gruposCvco, periodo]); // eslint-disable-line react-hooks/exhaustive-deps
  const primeiro = useRef(true);
  useEffect(() => {
    aplicarRegiao();
    if (primeiro.current) primeiro.current = false; // na criação o mapa já nasce enquadrado
    else irParaRegiao();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regiao, enquadrar]);

  return (
    // o MapLibre põe "position: relative" no próprio container: por isso ele fica dentro de uma caixa absoluta
    <div className="quadro-mapa absolute inset-0">
      <div ref={div} className="h-full w-full" />
      {mostrarCalor && escala != null && (
        <div
          className="escala-calor absolute bottom-2 left-2 z-[5] cursor-help border border-borda bg-white/90 px-2 py-1 text-[10px] text-suave shadow-sm"
          title={`Cada cor vale do número embaixo dela até o da seguinte. Sem cor: menos de ${redondo(escala * FAIXAS[0][0])} alvarás por km². As faixas são relativas à área visível e mudam com o zoom.`}
        >
          <div className="mb-0.5 font-medium text-texto">
            Alvarás por km² <span className="font-normal text-suave">(aprox.)</span>
          </div>
          <div className="grid grid-cols-6">
            {FAIXAS.map(([lim, [r, g, b, a]], i) => (
              <div key={lim}>
                <div className="h-2.5" style={{ background: `rgba(${r},${g},${b},${a})` }} />
                <span className={`whitespace-nowrap tabular-nums ${i % 2 ? 'so-largo' : ''}`}>{i === FAIXAS.length - 1 && '≥ '}{redondo(escala * lim)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {cvcos && contagemCvco && (
        <div className={`absolute bottom-2 right-2 z-[5] ${mostrarCalor ? 'legenda-cvco' : 'max-w-[calc(100%-16px)]'} border border-borda bg-white/90 px-2 py-1 text-[10px] leading-[1.45] text-texto shadow-sm`}
             aria-label="Legenda dos CVCOs" title="CVCOs (obras concluídas) neste local, no período escolhido">
          <div className="font-medium">CVCO <span className="font-normal text-suave">(obras concluídas)</span></div>
          {GRUPOS_CVCO.map((g, k) => gruposCvco.includes(k) && (
            <div key={g} className="flex items-center gap-1.5">
              <PontoCvco grupo={k} />
              <span className="min-w-0 flex-1 truncate">{g}</span>
              <b className="pl-1.5 font-semibold tabular-nums">{inteiro(contagemCvco[k])}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
