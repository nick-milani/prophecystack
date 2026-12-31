import type { Metadata } from "next";
import "./globals.css";
import { AppShell } from "@/components/organisms";
import { Toaster } from "react-hot-toast";
import { SessionProviderWrapper } from "@/components/providers/SessionProviderWrapper";

export const metadata: Metadata = {
  title: "prophecystack - The Integration Fabric for Your Apps",
  description: "Connect your apps and automate operations with Prophecies - powered by The Prophet AI",
  manifest: '/manifest.json',
  themeColor: '#00ff41',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: '>ps',
  },
  icons: {
    icon: [
      { url: '/icon.png', sizes: '512x512', type: 'image/png' },
      { url: '/favicon.png', sizes: '32x32', type: 'image/png' },
    ],
    apple: [
      { url: '/apple-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <SessionProviderWrapper>
          <AppShell>{children}</AppShell>
          <Toaster
            position="top-right"
            toastOptions={{
              style: {
                background: 'rgba(31, 41, 55, 0.95)',
                color: '#f2f2ff',
                border: '1px solid rgba(0, 255, 65, 0.3)',
                borderRadius: '8px',
                padding: '12px 16px',
                fontSize: '0.875rem',
                boxShadow: '0 0 20px rgba(0, 255, 65, 0.12)',
              },
              success: {
                iconTheme: {
                  primary: '#00ff41',
                  secondary: '#f2f2ff',
                },
                style: {
                  background: 'rgba(31, 41, 55, 0.95)',
                  color: '#f2f2ff',
                  border: '1px solid rgba(0, 255, 65, 0.5)',
                },
              },
              error: {
                iconTheme: {
                  primary: '#ff6b6b',
                  secondary: '#f2f2ff',
                },
                style: {
                  background: 'rgba(31, 41, 55, 0.95)',
                  color: '#f2f2ff',
                  border: '1px solid rgba(255, 107, 107, 0.5)',
                },
              },
            }}
          />
        </SessionProviderWrapper>
      </body>
    </html>
  );
}
