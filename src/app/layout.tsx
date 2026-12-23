import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import "./glacier.css";

const urbanist = localFont({ src: "../../public/fonts/Urbanist-Variable.ttf", variable: "--font-urbanist", weight: "100 900", display: "swap", adjustFontFallback: false });
const inter = localFont({ src: "../../public/fonts/InterVariable.woff2", variable: "--font-inter", weight: "100 900", display: "swap", adjustFontFallback: false });

export const metadata: Metadata = {
  title: "Peak and Panic",
  description: "Global economics, Indian markets and fundamental research.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${urbanist.variable} ${inter.variable}`}>
      <body>{children}</body>
    </html>
  );
}
