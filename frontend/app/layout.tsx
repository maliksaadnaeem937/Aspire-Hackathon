import "@fontsource-variable/inter";
import "./style.css";
export const metadata = {
  title: "SpecimenSafe • Lab workspace",
  description: "Patient and specimen tracking demo",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
