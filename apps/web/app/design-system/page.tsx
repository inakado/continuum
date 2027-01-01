import { notFound } from 'next/navigation';
import { buildPageMetadata } from '@/app/page-metadata';

export const metadata = {
  ...buildPageMetadata('Дизайн-система', 'Локальные примеры элементов Континуума.'),
  robots: { index: false, follow: false },
};

export default async function DesignSystemPage() {
  if (process.env.NODE_ENV === 'development') {
    const { default: DesignSystem } = await import('./DesignSystem');
    return <DesignSystem />;
  }
  notFound();
}
