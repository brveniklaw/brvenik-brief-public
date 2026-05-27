import './globals.css'

export const metadata = {
  title: 'The Brvenik Brief',
  description: 'Weaving AI and Humanity Into the Future You Author.',
  openGraph: {
    title: 'The Brvenik Brief',
    description: 'Weaving AI and Humanity Into the Future You Author.',
    siteName: 'The Brvenik Brief',
  },
}

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
