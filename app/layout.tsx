import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "StudyKing",
  description: "Plataforma de Estudos",
};

// MÁGICA: FORÇA O NEXT.JS A IGNORAR OS LIMITES DA TELA NO CELULAR
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#0f171e",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      
    <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var s=localStorage.getItem('reino_system_theme_v1');var l=localStorage.getItem('reino_theme');var t=s||(l==='light'?'light':'dark');var lightSet={light:1,gameshow:1,neopop:1};document.documentElement.setAttribute('data-system-theme',t);document.documentElement.setAttribute('data-theme',lightSet[t]?'light':'dark');}catch(e){}})();`,
          }}
        />
      </head>

      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}