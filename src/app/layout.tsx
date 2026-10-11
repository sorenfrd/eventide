import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Eventide — Modern Event Management',
  description: 'The all-in-one platform for conferences, summits, and workshops. Manage sessions, speakers, attendees, and publish beautiful agendas.',
  openGraph: {
    title: 'Eventide — Modern Event Management',
    description: 'The all-in-one platform for conferences, summits, and workshops. Manage sessions, speakers, attendees, and publish beautiful agendas.',
    siteName: 'Eventide',
    type: 'website',
    url: 'https://eventide-amber.vercel.app',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Eventide — Modern Event Management',
    description: 'The all-in-one platform for conferences, summits, and workshops.',
  },
  metadataBase: new URL('https://eventide-amber.vercel.app'),
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
