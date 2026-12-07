import type { Metadata } from "next";
import { WaydidiFooter } from "@/components/home/footer";
import { ReviewSubmitForm } from "@/components/reviews/review-submit-form";
import { getVerifiedBookingPreview } from "@/lib/modules/reviews";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ reference: string }>;
}): Promise<Metadata> {
  const { reference } = await params;
  const cleanRef = decodeURIComponent(reference).trim().toUpperCase();
  return {
    title: `Rate Your Waydidi Ride (${cleanRef}) | Waydidi`,
    description:
      "Leave a booking-verified review for your Waydidi private transfer in Thailand and optionally add a 100% driver-destined cashless tip.",
    robots: { index: false, follow: false },
  };
}

export default async function ReviewSubmitPage({
  params,
  searchParams,
}: {
  params: Promise<{ reference: string }>;
  searchParams: Promise<{ token?: string; access_token?: string; tip?: string }>;
}) {
  const { reference } = await params;
  const query = await searchParams;

  const cleanRef = decodeURIComponent(reference).trim().toUpperCase();
  const token = query.token?.trim() || "";
  const accessToken = query.access_token?.trim() || "";
  const tipParam =
    query.tip === "success" || query.tip === "cancelled" ? query.tip : null;

  let initialBooking = null;
  if (token || accessToken) {
    const previewResult = await getVerifiedBookingPreview({
      bookingReference: cleanRef,
      token: token || undefined,
      accessToken: accessToken || undefined,
    }).catch(() => null);
    if (previewResult && previewResult.ok) {
      initialBooking = previewResult.preview;
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF9F7]">
      <ReviewSubmitForm
        bookingReference={cleanRef}
        initialToken={token}
        initialAccessToken={accessToken}
        initialBooking={initialBooking}
        initialTipState={tipParam}
      />
      <WaydidiFooter locale="en" />
    </div>
  );
}
