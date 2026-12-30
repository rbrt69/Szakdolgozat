import DeviceList from "../../../components/DeviceList";
import { deviceListLabel } from "../../../lib/device-categories";

export default async function DeviceListPage({ searchParams }) {
  // A keresési paraméterekből (például ?status=Raktáron) induló szűrés készül.
  const parameters = await searchParams;
  const initialStatus = typeof parameters.status === "string" ? parameters.status : "";
  const initialQuery = typeof parameters.q === "string" ? parameters.q : "";
  const initialType = deviceListLabel(parameters.type) ? parameters.type : "phone";
  const replacementMode = parameters.mode === "replace";
  return (
    <main className="workspace-page">
      {/* A key miatt URL-paraméter változásakor a lista új, tiszta állapotban indul. */}
      <DeviceList
        key={`${initialStatus}-${initialType}-${initialQuery}-${replacementMode}`}
        initialStatus={initialStatus}
        initialType={initialType}
        initialQuery={initialQuery}
        initialReplacementMode={replacementMode}
      />
    </main>
  );
}
