import "./globals.css";
import AppShell from "../components/AppShell";

export const metadata = {
  title: "Eszköznyilvántartó rendszer",
  description: "Webalapú SQL adatbázis-kezelő rendszer",
};

export default function RootLayout({ children }) {
  return (
    <html lang="hu">
      <body><AppShell>{children}</AppShell></body>
    </html>
  );
}
