import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@trusplex/ui/styles.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Trusplex",
  description:
    "One contract over every provider. One dashboard for the operator. One surface the agent can actually see.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
