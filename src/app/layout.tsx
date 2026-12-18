import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "CotLedger — Private Rental Property Management",
  description: "Every cot. Every tenant. Every payment.",
  robots: { index: false, follow: false },
};

const themeInitScript = `try{var v=localStorage.getItem("cotledger-color-scheme");if(v==="light"||v==="dark"){document.querySelector('meta[name="color-scheme"]').content=v;}}catch(e){}`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="relative min-h-dvh antialiased">
        <div className="ambient-canvas" aria-hidden="true" />
        {children}
        <Toaster
          position="top-right"
          richColors
          closeButton
          toastOptions={{
            classNames: {
              toast:
                "!rounded-xl !border !border-[var(--glass-border)] !bg-[var(--glass-bg-strong)] !backdrop-blur-xl !shadow-xl !text-[var(--text-primary)]",
            },
          }}
        />
      </body>
    </html>
  );
}
