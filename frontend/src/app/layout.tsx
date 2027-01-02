import type { Metadata } from "next";
import { Hanken_Grotesk } from "next/font/google";
import type { ReactNode } from "react";
import { PenyediaAuth } from "@/components/auth/KonteksAuth";
import { KerangkaAplikasi } from "@/components/KerangkaAplikasi";
import "./globals.css";

const hankenGrotesk = Hanken_Grotesk({
  variable: "--font-hanken-grotesk",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "RacikData",
  description: "Jaga datanya dulu, baru percaya modelnya.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="id" className={hankenGrotesk.variable}>
      <body>
        <PenyediaAuth>
          <KerangkaAplikasi>{children}</KerangkaAplikasi>
        </PenyediaAuth>
      </body>
    </html>
  );
}
