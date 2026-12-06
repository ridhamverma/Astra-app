import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import ImageGenerationLoaderDemo from "@/components/image-generation-loader-demo";

export const metadata: Metadata = {
  title: "Image generation loader review",
};

export default function LoaderReview() {
  if (process.env.NODE_ENV !== "development") notFound();
  return (
    <main className="tw-scope min-h-screen bg-[var(--a-canvas)] text-[var(--a-text)]"
      style={{ "--ui-radius": "0.454545rem" } as CSSProperties}>
      <ImageGenerationLoaderDemo />
    </main>
  );
}
