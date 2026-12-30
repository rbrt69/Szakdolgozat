import DeviceDetails from "../../../components/DeviceDetails";

export default async function DeviceDetailsPage({ params }) {
  const { id } = await params;

  return (
    <main className="workspace-page">
      <DeviceDetails deviceId={id} />
    </main>
  );
}
