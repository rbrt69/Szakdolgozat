import DeviceManager from "../../components/DeviceManager";
import { getDeviceCategory } from "../../lib/device-categories";

export default async function DevicesPage({ searchParams }) {
  const parameters = await searchParams;
  const validTypes = ["phone", "laptop"];
  const initialAssetType = validTypes.includes(parameters.type) ? parameters.type : "phone";
  const category = getDeviceCategory(parameters.category);
  const initialCategory = category?.assetType === initialAssetType ? category.type : "";
  // Ez a közvetlen /devices útvonalon elérhető önálló rögzítőoldal.
  return (
    <main className="workspace-page">
      <header className="page-heading">
        <p className="page-kicker">RÖGZÍTÉS</p>
        <h1>Új készülék</h1>
        <p>Új telefon vagy laptop rögzítése a nyilvántartásban.</p>
      </header>
      <DeviceManager initialAssetType={initialAssetType} initialCategory={initialCategory} />
    </main>
  );
}
