// Dados do mapa de calor, montados uma vez por filtro e compartilhados por todos os quadros:
// contagem por célula nos 3 níveis de grade da cidade inteira + as células não vazias prontas para a
// placa de vídeo. Arrastar e dar zoom não recalcula nada disso; só a calibração da cor (abaixo).

import type { Map as MapaML } from 'maplibre-gl';
import { contarNiveis, type Filtros } from './calculo';
import { NIVEIS, type Base } from './dados';

const mercX = (lon: number) => (lon + 180) / 360;
const mercY = (lat: number) => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2;

export interface Malhas {
  origem: [number, number]; // canto noroeste da cidade em Mercator (0–1): as posições são relativas a ele
  mx: Float64Array[]; // Mercator x de cada coluna, por nível
  my: Float64Array[]; // Mercator y de cada linha, por nível
}

export function montarMalhas(base: Base): Malhas {
  const mx = base.grades.map((g) => Float64Array.from({ length: g.nx }, (_, i) => mercX((i + g.ix0) * g.passo)));
  const my = base.grades.map((g) => Float64Array.from({ length: g.ny }, (_, j) => mercY((j + g.iy0) * g.passo)));
  const origem: [number, number] = [Math.min(...mx.map((v) => v[0])), Math.min(...my.map((v) => v[v.length - 1]))];
  return { origem, mx, my };
}

export interface DadosCalor {
  versao: number;
  niveis: { cont: Uint32Array; celulas: Float32Array }[];
}

let versao = 0;

export function prepararCalor(base: Base, malhas: Malhas, m: Uint8Array, f: Filtros): DadosCalor {
  const conts = contarNiveis(base, m, f);
  const [ox, oy] = malhas.origem;
  const niveis = conts.map((cont, nivel) => {
    const g = base.grades[nivel], mx = malhas.mx[nivel], my = malhas.my[nivel];
    let n = 0;
    for (let k = 0; k < cont.length; k++) if (cont[k]) n++;
    const celulas = new Float32Array(n * 3);
    let p = 0;
    for (let iy = 0; iy < g.ny; iy++) {
      const y = my[iy] - oy, linha = iy * g.nx;
      for (let ix = 0; ix < g.nx; ix++) {
        const c = cont[linha + ix];
        if (!c) continue;
        celulas[p++] = mx[ix] - ox;
        celulas[p++] = y;
        celulas[p++] = c;
      }
    }
    return { cont, celulas };
  });
  return { versao: ++versao, niveis };
}

/** Nível de detalhe pela área visível (maior lado em graus), como no painel em Dash. */
export function nivelDaVista(map: MapaML) {
  const b = map.getBounds();
  const lado = Math.max(b.getEast() - b.getWest(), b.getNorth() - b.getSouth());
  return NIVEIS.findIndex((nv) => lado <= nv.ate);
}

const RAIO_MAX = 130;
/** Raio do núcleo em px: cresce com o tamanho da célula na tela, até RAIO_MAX. */
export function raioAtual(nivel: number, zoom: number) {
  const { passo, raio } = NIVEIS[nivel];
  const c0 = (1.6 * passo * 512) / 360; // 1,6 célula em px no zoom 0
  return Math.min(Math.max(raio * Math.pow(2, zoom - Math.log2(raio / c0)), raio), RAIO_MAX);
}

export interface Calibracao {
  zmax: number; // contagem que já vale peso 1 (percentil 98 das células da área em volta)
  intensidade: number; // faz o percentil 98,5 das áreas densas da vista chegar ao vermelho
  saturacao: number; // alvarás por km² que já aparecem no vermelho (aprox.), para a escala
}

const PERCENTIL = 0.985;
const FATOR_NUCLEO = 0.28; // densidade num campo uniforme ≈ 0,28 × soma dos pesos numa área raio × raio

function percentil(v: number[], p: number) {
  if (!v.length) return 0;
  const o = Float64Array.from(v).sort();
  return o[Math.min(o.length - 1, Math.floor((o.length - 1) * p))];
}

/**
 * Calibra a cor para a vista atual (mesma regra do painel em Dash): só as áreas mais densas *da vista*
 * chegam ao vermelho. Sem isso, ao afastar o zoom a cidade inteira ficaria vermelha.
 */
export function calibrar(base: Base, malhas: Malhas, dados: DadosCalor, nivel: number, map: MapaML): Calibracao {
  const g = base.grades[nivel], cont = dados.niveis[nivel].cont, mx = malhas.mx[nivel], my = malhas.my[nivel];
  const b = map.getBounds();
  const o = b.getWest(), s = b.getSouth(), l = b.getEast(), n = b.getNorth();
  const lado = Math.max(l - o, n - s);
  const faixa = (a0: number, a1: number, i0: number, tam: number, passo: number) =>
    [Math.max(Math.floor(a0 / passo) - i0, 0), Math.min(Math.ceil(a1 / passo) - i0, tam - 1)];

  // peso máximo: percentil 98 das células da vista com folga do tamanho dela em volta
  const ultimo = nivel === NIVEIS.length - 1;
  const [x0, x1] = ultimo ? [0, g.nx - 1] : faixa(o - lado, l + lado, g.ix0, g.nx, g.passo);
  const [y0, y1] = ultimo ? [0, g.ny - 1] : faixa(s - lado, n + lado, g.iy0, g.ny, g.passo);
  const valores: number[] = [];
  for (let iy = y0; iy <= y1; iy++) for (let ix = x0; ix <= x1; ix++) {
    const c = cont[iy * g.nx + ix];
    if (c) valores.push(c);
  }
  const zmax = Math.max(percentil(valores, 0.98), 1);

  // soma dos pesos por quadradinho de tela do tamanho do raio, só na vista (+5%)
  const zoom = map.getZoom(), raio = raioAtual(nivel, zoom), mundo = 512 * Math.pow(2, zoom);
  const folga = (n - s) * 0.05;
  const [vx0, vx1] = faixa(o - folga, l + folga, g.ix0, g.nx, g.passo);
  const [vy0, vy1] = faixa(s - folga, n + folga, g.iy0, g.ny, g.passo);
  const somas = new Map<number, number>();
  for (let iy = vy0; iy <= vy1; iy++) {
    const ky = Math.floor((my[iy] * mundo) / raio);
    for (let ix = vx0; ix <= vx1; ix++) {
      const c = cont[iy * g.nx + ix];
      if (!c) continue;
      const k = Math.floor((mx[ix] * mundo) / raio) * 1e7 + ky;
      somas.set(k, (somas.get(k) || 0) + Math.min(c / zmax, 1));
    }
  }
  const ref = somas.size >= 3 ? percentil([...somas.values()], PERCENTIL) : 1;
  const intensidade = Math.min(Math.max(1 / (FATOR_NUCLEO * ref), 0.01), 5);

  // escala: densidade 1 (vermelho) ≈ zmax / (0,28 × intensidade) alvarás numa área raio × raio
  const lat = map.getCenter().lat;
  const metrosPorPx = (40075016.686 * Math.cos((lat * Math.PI) / 180)) / mundo;
  const km2 = Math.pow(raio * metrosPorPx, 2) / 1e6;
  return { zmax, intensidade, saturacao: zmax / (FATOR_NUCLEO * intensidade) / km2 };
}
