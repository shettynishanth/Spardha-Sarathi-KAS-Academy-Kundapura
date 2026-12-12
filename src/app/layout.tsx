import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans, Source_Serif_4 } from "next/font/google";
import "./globals.css";
import { INSTITUTE_CONFIG } from "@/config/site";
import { PublicShell } from "@/components/layout/PublicShell";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  display: "swap",
});

const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  variable: "--font-serif",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(INSTITUTE_CONFIG.websiteUrl),
  title: {
    default: `${INSTITUTE_CONFIG.shortName} | Competitive Examination Coaching Institute`,
    template: `%s | ${INSTITUTE_CONFIG.shortName}`,
  },
  description: INSTITUTE_CONFIG.tagline,
  openGraph: {
    type: "website",
    siteName: INSTITUTE_CONFIG.name,
    title: `${INSTITUTE_CONFIG.shortName} | Competitive Examination Coaching Institute`,
    description: INSTITUTE_CONFIG.tagline,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jakarta.variable} ${sourceSerif.variable}`}
    >
      <body className="min-h-screen flex flex-col font-sans bg-white text-navy-900">
        <PublicShell>{children}</PublicShell>
      </body>
    </html>
  );
}
