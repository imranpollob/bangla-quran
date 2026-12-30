import type { Metadata } from 'next';
import QuotePage from '@/components/quote-page';
import { defaultOgImage, siteLocale, siteName, siteUrl } from '@/lib/seo';

const title = 'কোরআনের বাণী | বাংলা অনুবাদসহ কোরআনের আয়াত ও ছবি';
const description =
  'কোরআনের একটি করে আয়াত পড়ুন বাংলা অনুবাদসহ। তাফসির দেখুন, আয়াতের ছবি ডাউনলোড করুন ও শেয়ার করুন।';
const url = `${siteUrl}/quotes`;

export const metadata: Metadata = {
  title,
  description,
  keywords: ['কোরআনের বাণী', 'কোরআনের আয়াত ছবি', 'কোরআনের উক্তি', 'Quran quotes Bangla'],
  alternates: {
    canonical: url,
    languages: { 'bn-BD': url, bn: url, 'x-default': url }
  },
  openGraph: {
    type: 'website',
    title,
    description,
    url,
    siteName,
    locale: siteLocale.replace('-', '_'),
    images: [defaultOgImage]
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
    images: [{ url: '/quran.png', alt: defaultOgImage.alt }]
  }
};

export default function Page() {
  return <QuotePage />;
}
