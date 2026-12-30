import DeviceImport from "../../../components/DeviceImport";
import AssetImport from "../../../components/AssetImport";

export default function DeviceImportPage() {
  return (
    <main className="workspace-page">
      <header className="page-heading">
        <p className="page-kicker">ADATBETÖLTÉS</p>
        <h1>Eszközök importálása</h1>
        <p>Válaszd ki az Excel típusának megfelelő feltöltőt.</p>
      </header>
      <AssetImport />
      <DeviceImport />
    </main>
  );
}
