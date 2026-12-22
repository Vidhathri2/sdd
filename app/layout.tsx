import './globals.css'

export const metadata = {
  title: '1P Quoting Experience',
  description: 'Configure and manage Salesforce quotes',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
