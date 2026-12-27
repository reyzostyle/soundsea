import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import "./globals.css";
import { DESCRIPTION, SITE_URL, TITLE } from "@/lib/front";
import { ThemeProvider } from "@/contexts/ThemeContext";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  applicationName: "SOUNDSEA",
  alternates: { canonical: "/" },
  openGraph: { type: "website", url: "/", siteName: "SOUNDSEA", title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
  appleWebApp: { capable: true, title: "SOUNDSEA", statusBarStyle: "black-translucent" },
  icons: { icon: "/logo.svg", apple: "/logo.png" },
  // set in Vercel once the site is added to Google Search Console
  verification: { google: process.env.GOOGLE_SITE_VERIFICATION },
};

export const viewport: Viewport = { themeColor: "#000000", viewportFit: "cover", width: "device-width", initialScale: 1 };

// Before the first paint: the theme, and which page to show. Anyone with tracks, a saved
// session or a sign-in on its way back from Google goes to the app; "?front" always
// shows the front page.
const startScript = `(function(d,l){try{d.setAttribute('data-theme',l.getItem('soundsea-theme')||'dark');var q=location.search,h=location.hash,t=l.getItem('mp.tracks');if(/[?&]front/.test(q))return;if(l.getItem('mp.open')||(t&&t.length>2)||Object.keys(l).some(function(k){return/^sb-.*-auth-token$/.test(k)})||/access_token|error=/.test(h)||/[?&](code|error)=/.test(q)||matchMedia('(display-mode: standalone)').matches)d.setAttribute('data-start','app')}catch(e){d.setAttribute('data-theme','dark')}})(document.documentElement,localStorage)`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={GeistSans.variable}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: startScript }} />
      </head>
      <body className="font-sans antialiased">
        <ThemeProvider>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
