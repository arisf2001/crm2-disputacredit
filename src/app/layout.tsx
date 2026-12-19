import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Disputa Credit — CRM Automatizado",
  description: "Sistema automatizado de reparación de crédito",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
