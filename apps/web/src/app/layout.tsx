import type { Metadata } from 'next';
import './globals.css';
import { AppProvider } from '@/components/ThemeAndSessionContext';
import { AppShell } from '@/components/AppShell';

export const metadata: Metadata = {
  title: 'JeevMesh — Local Response. Connected Care. Even Offline.',
  description:
    'Offline-first emergency response, peer-to-peer BLE coordination, and privacy-preserving personal safety platform.',
  icons: {
    icon: '/brand/jeevmesh-icon.svg',
  },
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
