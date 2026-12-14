'use client';

// Um mapa (um quadro da comparação), em MapLibre direto.
// Fundo: malha de bairros (GeoJSON) e ruas do IPPUC em pedaços vetoriais pré-cortados
// (scripts/cortar_ruas.py). Calor: camada própria na placa de vídeo (lib/calorGL.ts) com os 3 níveis de
// detalhe da cidade inteira já carregados; arrastar e dar zoom só troca o nível e recalibra a cor.
// Por cima: perímetros, contorno do local escolhido, lotes UIP e a escala do calor.

import maplibregl, { type GeoJSONSource, type LngLatBoundsLike, type Map as MapaML } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { FeatureCollection, Geometry, Point } from 'geojson';
import { useEffect, useRef, useState } from 'react';
import { calibrar, nivelDaVista, raioAtual, type Calibracao, type DadosCalor, type Malhas } from '../lib/calor';
import { CamadaCalor, type Rampa } from '../lib/calorGL';
import { BASE_PATH, type Base, type Malha } from '../lib/dados';
import { CORES_SUBSETOR, COR_SERC, COR_TITULO, COR_UIP, rgba } from '../lib/cores';

const ZOOM_MAX = 17;
const TRANSICAO_MS = 250;

// mesma escala de cores do painel em Dash (densidade 0–1)
const RAMPA: Rampa = [
  [0, [254, 224, 139, 0]], [0.3, [254, 224, 139, 0.35]], [0.55, [253, 174, 97, 0.8]],
  [0.8, [244, 109, 67, 1]], [1, [178, 24, 43, 1]],
];
const GRADIENTE = 'linear-gradient(to right, rgba(254,224,139,0) 0%, rgba(254,224,139,0.35) 30%, rgba(253,174,97,0.8) 55%, #f46d43 80%, #b2182b 100%)';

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
  enquadrar: number; // muda a cada pedido de enquadrar o local
}

export default function Mapa({ base, malha, malhas, dados, regiao, perimetros, mostrarUips, enquadrar }: Props) {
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
  const atual = useRef({ perimetros, mostrarUips, regiao });
  atual.current = { perimetros, mostrarUips, regiao };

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
      style: { version: 8, sources: {}, layers: [{ id: 'fundo', type: 'background', paint: { 'background-color': '#ffffff' } }] },
      bounds: [[caixa[0], caixa[1]], [caixa[2], caixa[3]]],
      fitBoundsOptions: { padding: 28, maxZoom: 16.5 },
      maxBounds: [[o - 0.12, s - 0.08], [l + 0.12, n + 0.08]] as LngLatBoundsLike,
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
      map.addLayer({ id: 'bairros-fundo', type: 'fill', source: 'bairros', paint: { 'fill-color': '#eceeed' } });
      linha('ruas-locais', 'ruas', '#ffffff', LARGURA_LOCAIS, { 'source-layer': 'locais', minzoom: 12.5 });
      linha('ruas-principais', 'ruas', '#ffffff', LARGURA_PRINCIPAIS, { 'source-layer': 'principais' });
      map.addLayer({ id: 'serc-fundo', type: 'fill', source: 'serc', paint: { 'fill-color': rgba(COR_SERC, 0.07) } });
      linha('bairros-linha', 'bairros', '#a9b3ae', 0.7);
      // calor
      const calor = new CamadaCalor('calor', malhas.origem, RAMPA, parametros);
      camada.current = calor;
      map.addLayer(calor);
      // por cima do calor
      linha('destaque', 'regiao', rgba(COR_TITULO, 0.85), 4.5);
      linha('regionais', 'regionais', '#5f6d66', 2);
      linha('serc-linha', 'serc', COR_SERC, 3);
      malha.subsetores.features.forEach((f, i) => linha(`sub${i}`, `sub${i}`, CORES_SUBSETOR[f.properties.nome] ?? '#555555', 2.5));
      map.addLayer({ id: 'uips', type: 'circle', source: 'uips',
                     paint: { 'circle-radius': 3.5, 'circle-color': COR_UIP, 'circle-opacity': 0.9 } });

      const dica = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
      map.on('mousemove', 'uips', (e) => {
        const f = e.features?.[0];
        if (!f) return;
        dica.setLngLat((f.geometry as Point).coordinates as [number, number]).setText(`UIP · ${f.properties.end}`).addTo(map);
      });
      map.on('mouseleave', 'uips', () => dica.remove());

      pronto.current = true;
      aplicarVisibilidade();
      aplicarRegiao();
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
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (pronto.current) enviarDados();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados]);
  useEffect(aplicarVisibilidade, [perimetros, mostrarUips]); // eslint-disable-line react-hooks/exhaustive-deps
  const primeiro = useRef(true);
  useEffect(() => {
    aplicarRegiao();
    if (primeiro.current) primeiro.current = false; // na criação o mapa já nasce enquadrado
    else irParaRegiao();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regiao, enquadrar]);

  return (
    // o MapLibre põe "position: relative" no próprio container: por isso ele fica dentro de uma caixa absoluta
    <div className="absolute inset-0">
      <div ref={div} className="h-full w-full" />
      {escala != null && (
        <div
          className="absolute bottom-2 left-2 z-[5] w-[168px] cursor-help rounded-md border border-borda bg-white/90 px-2 py-1 text-[10px] text-suave shadow-sm"
          title="A cor é relativa à área visível: o vermelho marca as áreas mais densas do que está na tela. Os valores mudam com o zoom."
        >
          <div className="mb-0.5 font-medium text-texto">
            Alvarás por km² <span className="font-normal text-suave">(aprox.)</span>
          </div>
          <div className="h-2 rounded-sm border border-borda" style={{ background: GRADIENTE }} />
          <div className="mt-0.5 flex justify-between tabular-nums">
            <span>0</span>
            <span>{redondo(escala * 0.55)}</span>
            <span>≥ {redondo(escala)}</span>
          </div>
        </div>
      )}
    </div>
  );
}
