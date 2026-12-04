import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PTC Garage Management",
  description: "Vehicle and parts operations portal",
  manifest: "/manifest.json",
  themeColor: "#10243e",
  icons: {
    icon: [
      { url: "/app-icon-180.png", sizes: "180x180", type: "image/png" },
      { url: "/app-icon.svg", type: "image/svg+xml" }
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }]
  }
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en-GB"><head><link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180" /></head><body>{children}</body></html>;
}