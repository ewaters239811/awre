import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AccountSync } from "@/components/account-sync";
import { Navigation } from "@/components/navigation";
import { PasswordRecoveryRedirect } from "@/components/password-recovery-redirect";
import { ThemeSync } from "@/components/theme-controls";
import { THEME_INIT_SCRIPT } from "@/lib/theme";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });
const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
});

export const metadata: Metadata = {
  title: "ClearPth | Close The Gap",
  appleWebApp: { capable: true, title: "ClearPth", statusBarStyle: "black" },
  icons: { apple: "/icons/clearpth-192.png" },
  description:
    "A self-reflection app for aligning your current state with the life you want.",
};

export const viewport: Viewport = { themeColor: "#0a0b09", colorScheme: "dark light" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script id="clearpth-theme-init" dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className={`${geist.variable} ${geistMono.variable}`}>
        <ThemeSync />
        <div className="aura-animated-backdrop" aria-hidden />
        <Navigation />
        {children}
        <AccountSync />
        <PasswordRecoveryRedirect />
      </body>
    </html>
  );
}
