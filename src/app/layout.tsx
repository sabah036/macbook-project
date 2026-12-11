import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'MacIntake — MacBook Intake & Inventory',
  description: 'Mobile-first MacBook intake, vision extraction, and inventory management',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'MacIntake',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: '#0f172a',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
