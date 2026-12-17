import type { Metadata, Viewport } from 'next';
import './globals.css';
import './career.css';
import './arcade.css';

export const metadata: Metadata = {
  title: "Captain's Call: Beach Blast",
  description: 'A cricket career and life simulation with AI at its core: real T20 rules, an AI coach that learns how you bat, and characters who remember every choice you make.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: '#07090b',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
