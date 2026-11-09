import type { Metadata, Viewport } from "next";
import { Fraunces, Geist, Geist_Mono } from "next/font/google";
import { InstallProvider } from "@/components/install/install-provider";
import { ToastProvider } from "@/components/ui/toast";
import { APP_DESCRIPTION, APP_NAME } from "@/lib/app-info";
import { themeScript } from "@/lib/theme";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Headings and Moment titles. A variable font with the optical size axis.
const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  axes: ["opsz"],
});

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: APP_DESCRIPTION,
  // iPhone home screen app (spec 0008 AC-3): own title, full screen, status bar drawn over the page.
  appleWebApp: {
    capable: true,
    title: APP_NAME,
    statusBarStyle: "black-translucent",
  },
  // Next only writes the newer `mobile-web-app-capable`; older iOS versions look for this one.
  other: { "apple-mobile-web-app-capable": "yes" },
};

// `themeColor` is set by the inline theme script instead, so it follows the saved theme.
export const viewport: Viewport = {
  colorScheme: "dark light",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The inline script changes `data-theme` before React starts, so React must not warn about it.
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${fraunces.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        <InstallProvider>
          <ToastProvider>{children}</ToastProvider>
        </InstallProvider>
      </body>
    </html>
  );
}
