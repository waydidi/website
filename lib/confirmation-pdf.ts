import { parseRouteStopSnapshots, stopTotalMinor } from "@/lib/route-stops";
import { getMessages, translate } from "@/lib/i18n";
import type { PDFFont } from "pdf-lib";
import type { BookingExtras } from "@/lib/booking-extras";
import { offlineConfirmationLabel } from "@/lib/payment-methods";
export { confirmationPdfName } from "@/lib/pdf-names";

type Confirmation = {
  routeStopsJson?: string | null;
  reference: string; customerName: string; customerEmail: string;
  pickup: string; dropoff: string; pickupDate: string; pickupTime: string;
  passengers: number; luggage: number; vehicle: string; total: number;
  customerPhone: string; flightNumber: string | null; pickupSign: string | null;
  pickupInstructions: string | null; childSeats: number; oversizedLuggage: boolean;
  specialRequests: string | null; paymentMethod?: string; paymentStatus?: string | null;
  serviceType?: string; bookedHours?: number | null; pricingArea?: string | null; includedDistanceMeters?: number | null; extraHourRate?: number | null; extraDistanceRate?: number | null;
  returnPickup?: string | null; returnDropoff?: string | null; returnDate?: string | null; returnTime?: string | null;
};

function fitText(value: string, font: PDFFont, size: number, maxWidth: number) {
  if (font.widthOfTextAtSize(value, size) <= maxWidth) return value;
  let result = value;
  while (result.length > 1 && font.widthOfTextAtSize(`${result}...`, size) > maxWidth) result = result.slice(0, -1);
  return `${result.trim()}...`;
}

// Embeds Noto Sans Thai so both English and Thai customer/location names render cleanly.
function latin(value: string) {
  return value.replace(/[^\x20-\x7E\xA0-\xFF\u0E00-\u0E7F]/g, "").replace(/\s+/g, " ").trim();
}

export async function createConfirmationPdf(booking: Confirmation, extras?: BookingExtras) {
  const [{ PDFDocument, StandardFonts, rgb }, { childSeatPng, exchangePng, ferryPng, logoPng }] = await Promise.all([
    import("pdf-lib"),
    import("@/lib/pdf-addon-images"),
  ]);
  const orange = rgb(1, 0.541, 0.02);
  const ink = rgb(0.122, 0.09, 0.149);
  const muted = rgb(0.58, 0.65, 0.75);
  const paleOrange = rgb(1, 0.965, 0.91);

  // No creation/modification time is written: the same booking always makes the same bytes (a download is stable, and a stored copy can be compared).
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const page = pdf.addPage([595, 842]);
  const hasThai = /[\u0E00-\u0E7F]/.test(JSON.stringify(booking) + JSON.stringify(extras ?? null));
  let regular: PDFFont;
  let bold: PDFFont;
  if (hasThai) {
    const [fontkitMod, { receiptFontBase64 }] = await Promise.all([
      import("@pdf-lib/fontkit"),
      import("@/lib/pdf-receipt-font"),
    ]);
    pdf.registerFontkit(fontkitMod.default ?? (fontkitMod as unknown as typeof fontkitMod.default));
    const thaiFontBytes = Uint8Array.from(atob(receiptFontBase64), (c) => c.charCodeAt(0));
    regular = await pdf.embedFont(thaiFontBytes, { subset: true });
    bold = regular;
  } else {
    regular = await pdf.embedFont(StandardFonts.Helvetica);
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  }

  // Header: Waydidi logo above the headline, booking reference on the right.
  page.drawRectangle({ x: 0, y: 714, width: 595, height: 128, color: orange });
  const logo = await pdf.embedPng(Uint8Array.from(atob(logoPng), (c) => c.charCodeAt(0)));
  const logoH = 56;
  page.drawImage(logo, { x: 33, y: 770, width: (logo.width / logo.height) * logoH, height: logoH });
  page.drawText("Your ride is booked", { x: 46, y: 743.5, size: 29, font: bold, color: rgb(1, 1, 1) });
  // Right column: label with the reference under it, bottom-aligned with the headline.
  page.drawText("Booking reference", { x: 549 - bold.widthOfTextAtSize("Booking reference", 14), y: 759.5, size: 14, font: bold, color: rgb(1, 1, 1) });
  page.drawText(booking.reference, { x: 549 - regular.widthOfTextAtSize(booking.reference, 10), y: 743.5, size: 10, font: regular, color: rgb(1, 1, 1) });

  const fields = [
    ["Service", booking.serviceType === "hourly" ? `${booking.bookedHours}-hour private driver${booking.pricingArea ? ` · ${booking.pricingArea}` : ""}` : "Private transfer"],
    ["Lead passenger", booking.customerName],
    ["Date & time", `${booking.pickupDate} at ${booking.pickupTime}`],
    ["WhatsApp", booking.customerPhone],
    ["Email", booking.customerEmail],
    ["From", booking.pickup],
    ["To", booking.dropoff],
    ...(booking.returnDate && booking.returnTime ? [
      ["Return", `${booking.returnPickup ?? booking.dropoff} to ${booking.returnDropoff ?? booking.pickup}`],
      ["Return date & time", `${booking.returnDate} at ${booking.returnTime}`],
    ] : []),
    ["Vehicle", booking.vehicle],
    ["Payment", booking.total === 0 ? "Nothing to pay" : offlineConfirmationLabel(booking.paymentMethod ?? "", booking.paymentStatus, booking.total) ?? "PAID"],
    ["Passengers & luggage", ""],
  ] as string[][];

  page.drawText("Booking details", { x: 46, y: 672, size: 29, font: bold, color: ink });
  // One column: label on the left, value lined up in a second column (values in capitals; email kept as typed).
  fields.forEach(([label, value], index) => {
    const y = 638 - index * 28;
    // Payment status in colour: LINE MAN green when paid, vivid red when cash is due.
    const color = label !== "Payment" ? ink : value === "PAID" ? rgb(0.024, 0.78, 0.333) : value === "Pay in Cash" ? rgb(1, 0.122, 0.176) : ink;
    page.drawText(label.toUpperCase(), { x: 46, y: y + 1.5, size: 8.5, font: bold, color: muted });
    if (label === "Passengers & luggage") {
      // Lucide "users-round" and "luggage" icons (24px grid) followed by the counts.
      const icon = (d: string, x: number) => page.drawSvgPath(d, { x, y: y + 11, scale: 0.6, borderColor: ink, borderWidth: 2, borderLineCap: 1 });
      icon("M18 21a8 8 0 0 0-16 0 M5 8a5 5 0 1 0 10 0a5 5 0 1 0-10 0 M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3", 189);
      page.drawText(String(booking.passengers), { x: 209, y, size: 11.5, font: bold, color: ink });
      icon("M6 20a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2 M8 18V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v14 M10 20h4 M14 20a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M6 20a2 2 0 1 0 4 0a2 2 0 1 0-4 0", 236);
      page.drawText(String(booking.luggage), { x: 256, y, size: 11.5, font: bold, color: ink });
    } else {
      const shown = label === "Email" ? value : latin(value).toUpperCase();
      page.drawText(fitText(shown, bold, 11.5, 360), { x: 189, y, size: 11.5, font: bold, color });
    }
    if (index < fields.length - 1) page.drawLine({ start: { x: 46, y: y - 10 }, end: { x: 549, y: y - 10 }, thickness: 0.5, color: rgb(0.92, 0.93, 0.95) });
  });

  // Discounts go inside the total box; a tax-invoice note sits just above it.
  const discounts: [string, string][] = extras ? [
    ...(extras.discount ? [[/^(exclusive discount|special price)$/i.test(extras.discount.code) ? "Exclusive discount" : `Discount (${extras.discount.code})`, `-THB ${extras.discount.amount.toLocaleString()}`] as [string, string]] : []),
    ...(extras.memberDiscount ? [[extras.memberDiscount.label, `-THB ${extras.memberDiscount.amount.toLocaleString()}`] as [string, string]] : []),
  ] : [];
  const lines: [string, string][] = extras?.taxInvoice ? [["Tax invoice requested", fitText(latin(`${extras.taxInvoice.name} · Tax ID ${extras.taxInvoice.taxId}`) || `Tax ID ${extras.taxInvoice.taxId}`, regular, 9.5, 300)]] : [];
  const boxH = 58 + discounts.length * 18;
  const boxTop = 72 + boxH;
  lines.forEach(([label, value], index) => {
    const y = boxTop + 10 + (lines.length - 1 - index) * 13;
    page.drawText(label, { x: 46, y, size: 9.5, font: regular, color: rgb(0.38, 0.43, 0.52) });
    page.drawText(value, { x: 549 - regular.widthOfTextAtSize(value, 9.5), y, size: 9.5, font: regular, color: ink });
  });

  // Additional services box: picture, name, price on the right.
  const addons = (extras?.addons ?? []).slice(0, 3);
  if (addons.length) {
    const rowH = 36;
    const bottom = boxTop + 12 + lines.length * 13;
    const height = addons.length * rowH;
    const w = 511, r = 10;
    // Rounded box (10pt corners); svg paths are drawn downward from the top-left.
    page.drawSvgPath(`M ${r} 0 H ${w - r} A ${r} ${r} 0 0 1 ${w} ${r} V ${height - r} A ${r} ${r} 0 0 1 ${w - r} ${height} H ${r} A ${r} ${r} 0 0 1 0 ${height - r} V ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`,
      { x: 42, y: bottom + height, color: rgb(1, 1, 1), borderColor: rgb(0.88, 0.89, 0.91), borderWidth: 0.8 });
    page.drawText("ADDITIONAL SERVICES", { x: 46, y: bottom + height + 8, size: 9, font: bold, color: orange });
    const widestAmount = Math.max(0, ...addons.filter((l) => l.amount > 0).map((l) => bold.widthOfTextAtSize(l.amount.toLocaleString(), 10.5)));
    for (const [index, line] of addons.entries()) {
      const top = bottom + height - index * rowH;
      if (index > 0) page.drawLine({ start: { x: 42, y: top }, end: { x: 553, y: top }, thickness: 0.6, color: rgb(0.88, 0.89, 0.91) });
      const png = /child seat/i.test(line.label) ? childSeatPng : /ferry/i.test(line.label) ? ferryPng : exchangePng;
      const image = await pdf.embedPng(Uint8Array.from(atob(png), (c) => c.charCodeAt(0)));
      const scale = 26 / Math.max(image.width, image.height);
      page.drawImage(image, { x: 70 - (image.width * scale) / 2, y: top - rowH / 2 - (image.height * scale) / 2, width: image.width * scale, height: image.height * scale });
      page.drawText(latin(line.label), { x: 94, y: top - rowH / 2 - 3.5, size: 10.5, font: bold, color: ink });
      // "THB" lines up in one column; the amounts stay right-aligned.
      const priceY = top - rowH / 2 - 3.5;
      if (line.amount > 0) {
        const amount = line.amount.toLocaleString();
        page.drawText("THB", { x: 539 - widestAmount - bold.widthOfTextAtSize("THB ", 10.5), y: priceY, size: 10.5, font: bold, color: ink });
        page.drawText(amount, { x: 539 - bold.widthOfTextAtSize(amount, 10.5), y: priceY, size: 10.5, font: bold, color: ink });
      } else page.drawText("Free", { x: 539 - bold.widthOfTextAtSize("Free", 10.5), y: priceY, size: 10.5, font: bold, color: ink });
    }
  }

  page.drawRectangle({ x: 42, y: 69, width: 511, height: boxH, color: paleOrange, borderColor: rgb(1, 0.82, 0.64), borderWidth: 0.7 });
  discounts.forEach(([label, value], index) => {
    const y = boxTop - 25 - index * 18;
    page.drawText(label, { x: 56, y, size: 10, font: regular, color: rgb(0.38, 0.43, 0.52) });
    page.drawText(value, { x: 539 - bold.widthOfTextAtSize(value, 10), y, size: 10, font: bold, color: label === "Exclusive discount" ? rgb(0.86, 0.15, 0.15) : ink });
  });
  page.drawText("Total price", { x: 56, y: 97, size: 18, font: bold, color: ink });
  const total = `THB ${booking.total.toLocaleString()}`;
  page.drawText(total, { x: 539 - bold.widthOfTextAtSize(total, 18), y: 97, size: 18, font: bold, color: ink });
  page.drawText("*All inclusive", { x: 539 - regular.widthOfTextAtSize("*All inclusive", 9), y: 83, size: 9, font: regular, color: rgb(0.38, 0.43, 0.52) });

  if (extras?.cancellationPolicy) {
    const policyPage=pdf.addPage([595,842]);
    policyPage.drawText("Cancellation option",{x:46,y:780,size:20,font:bold,color:ink});
    const words=latin(extras.cancellationPolicy).split(" "); let line="",y=740;
    for(const word of words) {if(regular.widthOfTextAtSize(`${line} ${word}`,11)>500){policyPage.drawText(line,{x:46,y,size:11,font:regular,color:ink});y-=18;line=word;}else line=line?`${line} ${word}`:word;}
    if(line)policyPage.drawText(line,{x:46,y,size:11,font:regular,color:ink});
  }
  const stops = parseRouteStopSnapshots(booking.routeStopsJson);
  if (stops.length) {
    const messages = getMessages("en");
    let stopPage = pdf.addPage([595, 842]), y = 740;
    const heading = () => stopPage.drawText(translate(messages, "routeStops.snapshotHeading"), { x: 46, y: 780, size: 20, font: bold, color: ink });
    heading();
    // Wrap rather than truncate the frozen name, and paginate independently of the existing total.
    const drawLine = (text: string) => {
      if (y < 60) { stopPage = pdf.addPage([595, 842]); y = 740; heading(); }
      stopPage.drawText(text, { x: 46, y, size: 11, font: regular, color: ink }); y -= 18;
    };
    for (const stop of stops) {
      let line = "";
      for (const char of latin(stop.name)) {
        if (regular.widthOfTextAtSize(line + char, 11) > 500) { drawLine(line); line = ""; }
        line += char;
      }
      if (line) drawLine(line);
      drawLine(`${translate(messages, "routeStops.snapshotMinutes", { minutes: stop.durationMinutes })} | THB ${(stop.priceMinor / 100).toFixed(2)}`);
      y -= 12;
    }
    drawLine(`${translate(messages, "routeStops.snapshotTotal")} | THB ${(stopTotalMinor(stops) / 100).toFixed(2)}`);
  }
  return pdf.save();
}
