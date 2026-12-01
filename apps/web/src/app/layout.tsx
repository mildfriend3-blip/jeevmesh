import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AppProvider } from '@/components/ThemeAndSessionContext';
import { AppShell } from '@/components/AppShell';

const SITE_URL =
  process.env.NEXT_PUBLIC_WEB_URL?.replace(/\/+$/, '') ||
  'https://jeevmesh-web.mildfriend3-actionproof.workers.dev';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'JeevMesh — Local Response. Connected Care. Even Offline.',
    template: '%s · JeevMesh',
  },
  description:
    'Offline-first emergency response, peer-to-peer BLE coordination, ERSS-112 dispatch and privacy-preserving personal safety across 28 states and 8 union territories.',
  applicationName: 'JeevMesh',
  keywords: [
    'emergency response',
    'ERSS 112',
    'offline first',
    'BLE mesh',
    'public safety',
    'health analytics',
  ],
  authors: [{ name: 'JeevMesh', url: 'https://github.com/mildfriend3-blip/jeevmesh' }],
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    url: SITE_URL,
    siteName: 'JeevMesh',
    title: 'JeevMesh — Local Response. Connected Care. Even Offline.',
    description:
      'Offline-first emergency response with BLE mesh relay, 112 dispatch and encrypted local vaults.',
    images: [{ url: '/brand/jeevmesh-logo.svg', width: 512, height: 512, alt: 'JeevMesh' }],
  },
  twitter: {
    card: 'summary',
    title: 'JeevMesh — Local Response. Connected Care. Even Offline.',
    description: 'Offline-first emergency response with BLE mesh relay and 112 dispatch.',
  },
  icons: {
    icon: '/brand/jeevmesh-icon.svg',
    apple: '/brand/jeevmesh-icon.svg',
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0b1220' },
    { media: '(prefers-color-scheme: light)', color: '#f8fafc' },
  ],
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="font-sans antialiased">
        <AppProvider>
          <AppShell>{children}</AppShell>
        </AppProvider>
      </body>
    </html>
  );
}
