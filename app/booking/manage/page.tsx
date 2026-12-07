import type { Metadata } from "next";
import { ManageBookingHub } from "@/components/booking/instant-safe-edit-panel";

export const metadata: Metadata = {
  title: "Manage your booking · Waydidi",
  robots: { index: false, follow: false },
};

export default function ManageBookingPage() {
  return <ManageBookingHub />;
}
