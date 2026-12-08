import './globals.css';

export const metadata = {
  title: 'TableOrder | Restaurant ordering system',
  description: 'QR menu ordering, live kitchen screen and owner dashboard for restaurants.',
};

export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#ea580c' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Noto+Nastaliq+Urdu:wght@400;700&display=swap" />
      </head>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
