import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AppNav } from "@/components/app-nav";
import { ServiceWorkerRegister } from "@/components/service-worker-register";
import { getCurrentProfile } from "@/lib/auth";
import { getMyDoctor } from "@/lib/my-doctor";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "WE Bonus Tracker",
  description: "Daily production and bonus progress for Wichita Endodontics.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "WE Bonus Tracker",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const profile = await getCurrentProfile();
  // The "My numbers" link only appears for a login that is linked to a doctor
  // with personal tracking switched on.
  const showMyNumbers = profile
    ? ((await getMyDoctor(profile))?.personalTrackingEnabled ?? false)
    : false;

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <AppNav role={profile?.role ?? null} showMyNumbers={showMyNumbers} />
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
