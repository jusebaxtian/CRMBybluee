import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Space_Grotesk, Manrope } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { CapturarReferido } from "@/components/referidos/capturar-referido";
import { VersionNueva } from "@/components/version/version-nueva";
import { GUARDIAN_DE_VERSION } from "@/lib/version/recarga";

const GTM_ID = "GTM-KNFV6JCN";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// Fuentes del rediseño (dashboard y menu lateral). Se exponen como variables
// CSS y solo se aplican donde se usan font-dash-display / font-dash-ui: el
// resto del panel sigue en Geist.
// Sin "weight" a proposito: al pedir solo 600 y 700, Google devuelve un enlace
// con "&" que Turbopack no sabe leer y la compilacion falla (18 dic 2026).
const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-space-grotesk" });
const manrope = Manrope({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-manrope" });

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Bybluee CRM · Tus agentes de IA atienden. Tú cierras.",
  description: "Gestiona tus conversaciones de WhatsApp Business",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Bybluee",
  },
  // Cara de la mascota (dic 2026). "?v=2" obliga a los navegadores que
  // guardaron el logo anterior a pedir el nuevo; /favicon.ico sale de src/app.
  icons: {
    icon: [
      { url: "/favicon-32.png?v=2", type: "image/png", sizes: "32x32" },
      { url: "/icon-192.png?v=2", type: "image/png", sizes: "192x192" },
    ],
    apple: "/icon-192.png?v=2",
  },
  // Que Google Chrome no ofrezca ni aplique la traduccion automatica (ver <html>).
  other: { google: "notranslate" },
};

export const viewport: Viewport = {
  themeColor: "#16a34a",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // lang="es" y sin traductor (13 dic 2026): con lang="en" Chrome creia que
    // la app estaba en ingles y la traducia sola al español. El traductor
    // cambia el texto por debajo de React y, al actualizarse algo (el contador
    // del formulario de plantillas, un mensaje de error), la pantalla se caia.
    <html
      lang="es"
      translate="no"
      className={`${geistSans.variable} ${geistMono.variable} ${spaceGrotesk.variable} ${manrope.variable} h-full antialiased`}
    >
      <head>
        {/* Guardian de version (1 dic 2026): si quedo abierta una version vieja y
            un archivo ya no existe tras un despliegue, recarga una vez sola. */}
        <script dangerouslySetInnerHTML={{ __html: GUARDIAN_DE_VERSION }} />
        <Script id="gtm-script" strategy="afterInteractive">
          {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${GTM_ID}');`}
        </Script>
        {/* Service worker en todas las paginas: guarda /sin-conexion.html y la
            muestra cuando no hay red (antes solo se registraba al activar push). */}
        <Script id="sw-register" strategy="afterInteractive">
          {`if("serviceWorker" in navigator){var r=function(){navigator.serviceWorker.register("/sw.js").catch(function(){})};document.readyState==="complete"?r():window.addEventListener("load",r)}`}
        </Script>
      </head>
      <body className="min-h-full flex flex-col">
        <noscript>
          <iframe
            src={`https://www.googletagmanager.com/ns.html?id=${GTM_ID}`}
            height="0"
            width="0"
            style={{ display: "none", visibility: "hidden" }}
          />
        </noscript>
        <CapturarReferido />
        {children}
        <VersionNueva />
      </body>
    </html>
  );
}
