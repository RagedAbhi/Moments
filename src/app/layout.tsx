import type { Metadata, Viewport } from "next";
import { Inter, Lora } from "next/font/google";
import { InstallProvider } from "@/components/install/install-provider";
import { Analytics } from "@/components/ui/analytics";
import { KeyboardInset } from "@/components/ui/keyboard-inset";
import { ThemeSync } from "@/components/ui/theme-sync";
import { ToastProvider } from "@/components/ui/toast";
import { ViewTransitionGuard } from "@/components/ui/view-transition-guard";
import { APP_DESCRIPTION, APP_NAME } from "@/lib/app-info";
import { themeScript } from "@/lib/theme";
import "./globals.css";

// Body and interface text (spec 0018 AC-3).
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

// Headlines, Moment titles and the wordmark.
const lora = Lora({
  variable: "--font-lora",
  subsets: ["latin"],
  weight: ["500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: APP_DESCRIPTION,
  // iPhone home screen app (spec 0008 AC-3): own title, full screen, with the system status bar above the page (not drawn over it, which blurred the top bar).
  appleWebApp: {
    capable: true,
    title: APP_NAME,
    statusBarStyle: "default",
  },
  // Next only writes the newer `mobile-web-app-capable`; older iOS versions look for this one.
  other: { "apple-mobile-web-app-capable": "yes" },
};

// `themeColor` is set by the inline theme script instead, so it follows the saved theme.
export const viewport: Viewport = {
  colorScheme: "dark light",
  viewportFit: "cover",
};

// `modal` is the sheet slot: New Moment and Search opened from inside the app draw over the current page. It lives at
// the root so its catch all no longer claims URLs for the pages outside `(app)`.
export default function RootLayout({ children, modal }: LayoutProps<"/">) {
  return (
    // The inline script changes `data-theme` before React starts, so React must not warn about it.
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${lora.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        <InstallProvider>
          <ToastProvider>
            {children}
            {modal}
          </ToastProvider>
          <ViewTransitionGuard />
          <ThemeSync />
          <KeyboardInset />
        </InstallProvider>
        <Analytics />
      </body>
    </html>
  );
}
