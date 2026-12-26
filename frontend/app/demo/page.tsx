import type { Metadata } from "next";
import { DemoView } from "@/components/demo";

export const metadata: Metadata = { title: "Demo" };

export default function DemoPage() {
  return <DemoView />;
}
