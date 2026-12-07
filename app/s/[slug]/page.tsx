import Link from "next/link";
import type { Metadata } from "next";
import Image from "next/image";
import { HomePage } from "@/components/home/home-page";
import { StorefrontSessionActivator } from "@/components/storefront-cobrand-lockup";
import { storefrontBySlug, toPublicStorefrontBranding } from "@/lib/storefront";

export const metadata: Metadata = {
  title: "Book your ride | Waydidi",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

// Co-branded partner QR storefront: renders the full Waydidi homepage with
// `Waydidi | Store logo` co-branding and automatic 30-day attribution.
export default async function StorefrontPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const store = await storefrontBySlug(slug);
  if (!store) {
    return (
      <main className="grid min-h-dvh place-items-center bg-brand px-6 text-center text-white">
        <div>
          <Image
            src="/waydidi-logo.png"
            alt="Waydidi"
            width={180}
            height={68}
            className="mx-auto mb-8 h-auto w-40"
          />
          <h1 className="text-[28px] font-bold">This QR code isn&apos;t active</h1>
          <p className="mt-3 text-[17px] text-white/90">
            You can still{" "}
            <Link href="/" className="underline">
              book on Waydidi
            </Link>
            .
          </p>
        </div>
      </main>
    );
  }

  const branding = toPublicStorefrontBranding(store);

  return (
    <>
      <StorefrontSessionActivator slug={store.slug} />
      <HomePage locale="en" storefront={branding} />
    </>
  );
}
