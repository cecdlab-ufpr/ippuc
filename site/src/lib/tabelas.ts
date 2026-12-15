// Leitura das tabelas compactas exportadas por scripts/exportar_abas_1_2.py e formatação em português.

import { BASE_PATH } from './dados';

export interface TabelaCompacta {
  colunas: string[];
  categorias: Record<string, string[]>;
  linhas: (number | null)[][];
}

/** Volta a tabela compacta para uma lista de objetos (as colunas de texto voltam a ser texto). */
export function decodificar<T>(t: TabelaCompacta): T[] {
  const idx = t.colunas.map((c) => t.categorias[c]);
  return t.linhas.map((l) => {
    const o: Record<string, unknown> = {};
    t.colunas.forEach((c, i) => {
      const cats = idx[i];
      o[c] = cats ? (l[i] == null || l[i] === -1 ? null : cats[l[i] as number]) : l[i];
    });
    return o as T;
  });
}

export async function baixarJson<T>(arquivo: string): Promise<T> {
  const r = await fetch(`${BASE_PATH}/dados/${arquivo}`);
  if (!r.ok) throw new Error(`Não foi possível baixar ${arquivo} (${r.status})`);
  return r.json();
}

/** 12345.6 -> "12.346"; com casas: "12.345,6". */
export const num = (v: number, casas = 0) =>
  v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });

/** Porcentagem de parte em todo; 0 quando o todo é zero. */
export const pct = (parte: number, todo: number) => (todo ? (100 * parte) / todo : 0);

export const soma = <T>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + (f(x) || 0), 0);

/** Agrupa e soma: chave(x) -> soma de valor(x). */
export function somarPor<T>(xs: T[], chave: (x: T) => string, valor: (x: T) => number): Map<string, number> {
  const m = new Map<string, number>();
  for (const x of xs) {
    const k = chave(x);
    m.set(k, (m.get(k) ?? 0) + (valor(x) || 0));
  }
  return m;
}

/** Tabela para o botão "Dados": cabeçalho e linhas já formatadas. */
export interface TabelaDados {
  colunas: string[];
  linhas: (string | number)[][];
}

/** CSV para o Excel brasileiro: separador ";" e vírgula decimal. */
export function csv(t: TabelaDados): string {
  const cel = (v: string | number) => {
    const s = typeof v === 'number' ? String(v).replace('.', ',') : v;
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [t.colunas, ...t.linhas].map((l) => l.map(cel).join(';')).join('\r\n');
}
