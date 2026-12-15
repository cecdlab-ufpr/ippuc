import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Estatística descritiva' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
