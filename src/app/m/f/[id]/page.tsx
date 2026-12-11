import { offeredFabrics } from "@/lib/data/fabrics";
import { MobileFabric } from "@/components/mobile/MobileFabric";

/* every fabric's page, made at build time */
export function generateStaticParams() {
  return offeredFabrics.map((f) => ({ id: f.id }));
}

export default async function MobileFabricPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MobileFabric id={id} />;
}
