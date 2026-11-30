import type { Metadata } from "next";
import { Manrope, Figtree } from "next/font/google";
import "./globals.css";

const display = Manrope({ subsets: ["latin"], variable: "--font-display", weight: ["500", "600", "700", "800"] });
const body = Figtree({ subsets: ["latin"], variable: "--font-body" });

export const metadata: Metadata = { title: "Glowleaf Creator Desk", description: "Lock creator collaborations in a day." };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" className={`${display.variable} ${body.variable}`} suppressHydrationWarning>
      <head>
        {/* Light by default; dark only if the person picked it */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(localStorage.getItem("glowleaf-theme-v2")==="dark")document.documentElement.dataset.theme="dark"}catch(e){}` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
