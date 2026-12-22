/** File name for a booking's confirmation PDF, e.g. "Waydidi-B5L3RM.pdf". */
export function confirmationPdfName(reference: string, pickupDate?: string | null) {
  void pickupDate;
  return `Waydidi-${reference.replace(/[^A-Za-z0-9-]/g, "")}.pdf`;
}
