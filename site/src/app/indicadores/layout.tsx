import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Indicadores econômicos' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
