import type { Metadata } from "next";
import Script from "next/script";
import { Archivo, Atkinson_Hyperlegible } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

// Archivo carries the width axis: Expanded (125) for headlines, Condensed (62) for scores.
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"], axes: ["wdth"] });
const atkinson = Atkinson_Hyperlegible({ variable: "--font-atkinson", subsets: ["latin"], weight: ["400", "700"] });

export const metadata: Metadata = {
  title: "goodfolk",
  description: "Your team shares the company's story from their own LinkedIn and X accounts, in their own words.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${archivo.variable} ${atkinson.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <TooltipProvider>{children}</TooltipProvider>
          <Toaster position="bottom-right" />
        </ThemeProvider>
        {/* TracerKit loads Headstream and Fathom; don't add them separately. */}
        <Script src="https://tracerkit.com/t.js" data-key="tk_qNGqIzSNXjZxR6su" />
      </body>
    </html>
  );
}
