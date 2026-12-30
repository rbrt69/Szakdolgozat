import DeviceDetails from "../../../components/DeviceDetails";

export default async function DeviceDetailsPage({ params }) {
  // A dinamikus [id] mappanév az URL-ből veszi át a kiválasztott készülék azonosítóját.
  const { id } = await params;

  return (
    <main className="workspace-page">
      <DeviceDetails deviceId={id} />
    </main>
  );
}
