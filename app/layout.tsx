import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PTC Garage Management",
  description: "Vehicle and parts operations portal",
  manifest: "/manifest.json",
  themeColor: "#10243e",
  icons: {
    icon: [{ url: "/app-icon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/apple-touch-icon.png", type: "image/png", sizes: "180x180" }]
  }
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en-GB"><body>{children}</body></html>;
}
