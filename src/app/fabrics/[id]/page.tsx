import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fabricById, offeredFabrics } from "@/lib/data/fabrics";
import { MobileFabric } from "@/components/mobile/MobileFabric";

/* every fabric's page, made at build time */
export function generateStaticParams() {
  return offeredFabrics.map((f) => ({ id: f.id }));
}
export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const f = fabricById(id);
  return f ? { title: `${f.name.ar} | ${f.name.en}` } : {};
}

export default async function FabricPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!fabricById(id)) notFound();
  return <MobileFabric id={id} />;
}
