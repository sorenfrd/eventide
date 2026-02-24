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
    card: 'summary',
    title: 'Eventide — Modern Event Management',
    description: 'The all-in-one platform for conferences, summits, and workshops.',
  },
  metadataBase: new URL('https://eventide-amber.vercel.app'),
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta property="og:title" content="Eventide — Modern Event Management" />
        <meta property="og:description" content="The all-in-one platform for conferences, summits, and workshops. Manage sessions, speakers, attendees, and publish beautiful agendas." />
        <meta property="og:site_name" content="Eventide" />
        <meta property="og:type" content="website" />
        <meta property="og:url" content="https://eventide-amber.vercel.app" />
        <meta name="twitter:card" content="summary" />
        <meta name="twitter:title" content="Eventide — Modern Event Management" />
        <meta name="twitter:description" content="The all-in-one platform for conferences, summits, and workshops." />
      </head>
      <body>{children}</body>
    </html>
  );
}
