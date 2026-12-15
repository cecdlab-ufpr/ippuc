// CVCOs (obras concluídas) como pontos do mapa. Os dados vêm de scripts/exportar_cvcos.py, que acha a
// posição de cada um pela Indicação Fiscal do lote; são baixados só quando a pessoa liga os pontos.

import type { FeatureCollection, Point } from 'geojson';
import { CIDADE_TODA } from './calculo';
import { url, type Base } from './dados';

interface Arquivo {
  total: number; total_serc: number; fora_do_mapa: number;
  grupos: string[]; usos: string[]; grupo_do_uso: number[]; bairros: string[]; subsetores: string[];
  lat: number[]; lon: number[]; ano: number[]; uso: number[]; bairro: number[]; subsetor: number[]; unidades: number[]; area: number[]; aprox: number[];
}

export interface PropCvco { g: number; ano: number; uso: string; un: number; area: number; ap: number; bairro: string }

export interface Cvcos {
  arquivo: Arquivo;
  pontos: FeatureCollection<Point, PropCvco>;
}

/** Cor de cada grupo da legenda (fora da escala amarelo–vermelho do calor; distinguíveis também por daltônicos). */
export const CORES_CVCO = ['#3987e5', '#4a3aa7', '#0b7a4b', '#e0409f'];
export const GRUPOS_CVCO = ['Habitação unifamiliar ou em série', 'Habitação coletiva', 'Comércio e serviço', 'Uso misto e outros'];

export async function carregarCvcos(): Promise<Cvcos> {
  const r = await fetch(url('cvcos.json'));
  if (!r.ok) throw new Error(`Não foi possível baixar os CVCOs (${r.status})`);
  const a: Arquivo = await r.json();
  return {
    arquivo: a,
    pontos: {
      type: 'FeatureCollection',
      features: a.lat.map((lat, i) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [a.lon[i], lat] },
        properties: {
          g: a.grupo_do_uso[a.uso[i]], ano: a.ano[i], uso: a.usos[a.uso[i]], un: a.unidades[i], area: a.area[i], ap: a.aprox[i],
          bairro: a.bairros[a.bairro[i]] ?? '',
        },
      })),
    },
  };
}

/** Quantos CVCOs de cada grupo há no local, no período (mesmos locais dos quadros do mapa). */
export function contarCvcos({ arquivo: a }: Cvcos, base: Base, regiao: string, [ini, fim]: [number, number]): number[] {
  const bairro = regiao.startsWith('Bairro · ') ? regiao.slice(9) : null;
  const regional = regiao.startsWith('Regional · ') ? regiao.slice(11) : null;
  const subsetor = regiao.startsWith('SERC · ') ? regiao.slice(7) : null;
  const doBairro = a.bairros.map((b) => (bairro ? b === bairro : regional ? base.regionalDoBairro[b] === regional : true));
  const doSubsetor = a.subsetores.map((s) => !subsetor || s === subsetor);
  const n = GRUPOS_CVCO.map(() => 0);
  for (let i = 0; i < a.lat.length; i++) {
    if (a.ano[i] < ini || a.ano[i] > fim) continue;
    const s = a.subsetor[i];
    if (regiao !== CIDADE_TODA) {
      if (bairro || regional) { if (a.bairro[i] < 0 || !doBairro[a.bairro[i]]) continue; }
      else if (regiao === 'Restante da cidade') { if (s >= 0) continue; }
      else if (s < 0 || !doSubsetor[s]) continue; // SERC inteiro ou um subsetor
    }
    n[a.grupo_do_uso[a.uso[i]]]++;
  }
  return n;
}
