export const metadata = {
  title: 'Eventide — Modern Event Management',
  description: 'The all-in-one platform for conferences, summits, and workshops. Manage sessions, speakers, attendees, and publish beautiful agendas.',
  openGraph: {
    title: 'Eventide — Modern Event Management',
    description: 'The all-in-one platform for conferences, summits, and workshops. Manage sessions, speakers, attendees, and publish beautiful agendas.',
    siteName: 'Eventide',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Eventide — Modern Event Management',
    description: 'The all-in-one platform for conferences, summits, and workshops.',
  },
  icons: {
    icon: '/favicon.ico',
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
