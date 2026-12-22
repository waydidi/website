import type { PDFDocument, PDFFont, PDFImage, PDFPage } from "pdf-lib";
import { PDF_IMAGE_MAX_BYTES, PDF_IMAGE_MAX_PER_FILE, PDF_IMAGE_MAX_REDIRECTS, imageHeader, imageWithinLimits, pdfImageUrl, readCapped } from "@/lib/pdf-image-policy";
import type { TripSnapshot } from "@/lib/smart-trips";

const hhmm = (min: number) => { const m = ((Math.round(min) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const longDate = (d: string | null) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "Date to be confirmed");
// Embedded Noto Sans Thai preserves both English and Thai itinerary titles/addresses.
const latin = (v: string | null | undefined) => String(v ?? "").replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\x7E\xA0-\xFF\u0E00-\u0E7F]/g, "").replace(/\s+/g, " ").trim();

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const words = latin(text).split(" "); const lines: string[] = []; let cur = "";
  const parts = words.flatMap((word) => {
    const chunks: string[] = []; let part = "";
    for (const char of word) {
      if (part && font.widthOfTextAtSize(part + char, size) > width) { chunks.push(part); part = ""; }
      part += char;
    }
    if (part) chunks.push(part);
    return chunks;
  });
  for (const w of parts) { const next = cur ? `${cur} ${w}` : w; if (font.widthOfTextAtSize(next, size) > width && cur) { lines.push(cur); cur = w; } else cur = next; }
  if (cur) lines.push(cur);
  return lines;
}

/**
 * Fetches a JPEG or PNG for a place page under the photo policy (approved hosts, each redirect checked, bytes and pixels
 * capped). Anything else, or any failure, leaves the page without a photo.
 */
async function image(pdf: PDFDocument, url: string | null, origin: string): Promise<PDFImage | null> {
  let target = pdfImageUrl(url, origin);
  try {
    const signal = AbortSignal.timeout(5000);
    for (let hop = 0; target && hop <= PDF_IMAGE_MAX_REDIRECTS; hop++) {
      const res = await fetch(target, { redirect: "manual", signal });
      if (res.status >= 300 && res.status < 400) {
        const next = res.headers.get("location");
        await res.body?.cancel().catch(() => undefined);
        target = next ? pdfImageUrl(new URL(next, target).href, origin) : null;
        continue;
      }
      if (!res.ok || Number(res.headers.get("content-length") ?? 0) > PDF_IMAGE_MAX_BYTES) { await res.body?.cancel().catch(() => undefined); return null; }
      const bytes = await readCapped(res.body);
      const header = bytes && imageHeader(bytes);
      if (!bytes || !header || !imageWithinLimits(header)) return null;
      return header.type === "jpg" ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes);
    }
    return null;
  } catch { return null; }
}

export async function createTripPdf(s: TripSnapshot, origin: string, preparedBy: string | null, dayNumber?: number) {
  const [{ PDFDocument, rgb }, fontkitMod, { receiptFontBase64 }, { logoPng }] = await Promise.all([
    import("pdf-lib"),
    import("@pdf-lib/fontkit"),
    import("@/lib/pdf-receipt-font"),
    import("@/lib/pdf-addon-images"),
  ]);
  const orange = rgb(254 / 255, 139 / 255, 5 / 255);
  const ink = rgb(0.122, 0.09, 0.149);
  const muted = rgb(0.45, 0.5, 0.58);
  const line = rgb(0.9, 0.92, 0.94);
  const pale = rgb(1, 0.965, 0.91);

  // No creation time inside: the same version always makes the same file (the customer's and the Admin download match).
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.registerFontkit(fontkitMod.default ?? (fontkitMod as unknown as typeof fontkitMod.default));
  pdf.setTitle(`${latin(s.title)} - ${s.ref}`);
  const thaiFontBytes = Uint8Array.from(atob(receiptFontBase64), (c) => c.charCodeAt(0));
  const regular = await pdf.embedFont(thaiFontBytes, { subset: true });
  const bold = regular;
  const logo = await pdf.embedPng(logoPng);
  const W = 595, H = 842, M = 48;
  let page: PDFPage = pdf.addPage([W, H]);
  let y = H;
  const text = (t: string, x: number, yy: number, size = 10, font = regular, color = ink) => page.drawText(latin(t), { x, y: yy, size, font, color });
  const need = (h: number) => { if (y - h < 60) { page = pdf.addPage([W, H]); y = H - M; } };

  // Size the band to all heading lines so long customer-supplied names are not truncated.
  const titleLines = wrap(s.title.toUpperCase(), bold, 16, W - M * 2);
  const preparedLines = wrap(preparedBy ? `Prepared by ${preparedBy} with Waydidi` : "Private day trip", bold, 11, W - M * 2);
  const titleTop = 108 + Math.max(0, preparedLines.length - 1) * 14;
  const headerHeight = Math.max(180, titleTop + Math.max(0, titleLines.length - 1) * 18 + 36);
  page.drawRectangle({ x: 0, y: H - headerHeight, width: W, height: headerHeight, color: orange });
  const lw = 110, lh = (logo.height / logo.width) * lw;
  page.drawImage(logo, { x: M, y: H - 30 - lh, width: lw, height: lh });
  preparedLines.forEach((l, i) => text(l, M, H - 80 - i * 14, 11, bold, ink));
  titleLines.forEach((l, i) => text(l, M, H - titleTop - i * 18, 16, bold, ink));
  text(`${dayNumber ? `Day ${dayNumber}  ·  ` : ""}${longDate(s.tripDate)}  ·  ${s.ref}  ·  version ${s.version}`, M, H - headerHeight + 14, 10, regular, ink);
  y = H - headerHeight - 30;

  // Trip facts
  const facts: [string, string][] = [["Prepared for", s.customerName || "Guest"], ["Pickup", s.pickupText ? `${s.startTime} · ${s.pickupText}` : s.startTime], ["Passengers", `${s.adults} adult${s.adults > 1 ? "s" : ""}${s.children ? ` + ${s.children} child${s.children > 1 ? "ren" : ""}` : ""}`], ["Vehicle", s.vehicleName], ["Trip length", `About ${s.durationHours} hours, back around ${hhmm(s.returnAt)}`]];
  for (const [k, v] of facts) { text(k.toUpperCase(), M, y, 8, bold, muted); const lines = wrap(v, regular, 11, W - M * 2 - 120); lines.forEach((l, i) => text(l, M + 120, y - i * 14, 11)); y -= Math.max(1, lines.length) * 14 + 8; }
  y -= 8;

  // Plan table: two columns, Time and Attractions, with the header repeated on each new page.
  text("YOUR DAY", M, y, 9, bold, orange); y -= 12;
  const TW = W - M * 2, TC = 110, PAD = 8, textW = TW - TC - PAD * 2;
  const cell = (x: number, top: number, w: number, h: number, fill?: typeof pale) => page.drawRectangle({ x, y: top - h, width: w, height: h, borderColor: line, borderWidth: 0.8, ...(fill ? { color: fill } : {}) });
  const head = () => {
    cell(M, y, TC, 24, pale); cell(M + TC, y, TW - TC, 24, pale);
    text("TIME", M + PAD, y - 16, 9, bold, muted); text("ATTRACTIONS", M + TC + PAD, y - 16, 9, bold, muted);
    y -= 24;
  };
  head();
  const row = (time: string, title: string, sub: string | null) => {
    const titleLines = wrap(title, bold, 11, textW), subLines = sub ? wrap(sub, regular, 9, textW) : [];
    const h = PAD * 2 + titleLines.length * 14 + subLines.length * 12;
    if (y - h < 60) { page = pdf.addPage([W, H]); y = H - M; head(); }
    cell(M, y, TC, h); cell(M + TC, y, TW - TC, h);
    text(time, M + PAD, y - PAD - 10, 10, bold);
    titleLines.forEach((l, i) => text(l, M + TC + PAD, y - PAD - 10 - i * 14, 11, bold));
    subLines.forEach((l, i) => text(l, M + TC + PAD, y - PAD - 8 - titleLines.length * 14 - i * 12, 9, regular, muted));
    y -= h;
  };
  row(s.startTime, "Hotel pickup", s.pickupText || null);
  for (const st of s.stops.filter((x) => !(s.liveSkipped ?? []).includes(x.id))) {
    const sub = [st.travelMin ? `${st.travelMin} min drive` : "", st.program ? `${st.program}${st.sessionTime ? ` at ${st.sessionTime}` : ""}` : "", st.checkIn != null ? `Please be ready to check in by ${hhmm(st.checkIn)}` : "", st.note ?? ""].filter(Boolean).join(" · ");
    row(`${hhmm(st.start)}-${hhmm(st.end)}`, st.name, sub || null);
  }
  row(hhmm(s.returnAt), s.endText === s.pickupText ? "Back at your hotel" : "Drop-off", s.endText || null);
  y -= 18;

  // Summary and price
  need(140);
  page.drawRectangle({ x: M, y: y - 104, width: W - M * 2, height: 114, color: pale });
  text("ESTIMATED DRIVING", M + 14, y - 10, 8, bold, muted); text(`${Math.floor(s.totalDrive / 60)} hr ${s.totalDrive % 60} min`, M + 14, y - 26, 13, bold);
  text("TOTAL PRICE", M + 200, y - 10, 8, bold, muted); text(`THB ${s.total.toLocaleString("en-US")}`, M + 200, y - 26, 13, bold);
  const priceLines = [`Car, driver and fuel: THB ${s.transportPrice.toLocaleString("en-US")}`, s.feesIncluded ? `Tickets included: THB ${s.feesIncluded.toLocaleString("en-US")}` : "", s.discount ? `Discount: -THB ${s.discount.toLocaleString("en-US")}` : "", s.feesOnSite ? `Pay on the day: about THB ${s.feesOnSite.toLocaleString("en-US")} in entrance fees` : ""].filter(Boolean);
  priceLines.forEach((l, i) => text(l, M + 14, y - 44 - i * 11, 8.5, regular, muted));
  y -= 130;

  // Packing list
  if (s.packing.length) {
    need(30 + s.packing.length * 14);
    text("WHAT TO BRING", M, y, 9, bold, orange); y -= 16;
    for (const p of s.packing) { for (const [i, l] of wrap(p, regular, 10, W - M * 2 - 14).entries()) { need(14); text(i ? l : `-  ${l}`, M + (i ? 12 : 0), y, 10); y -= 14; } }
    y -= 8;
  }
  if (s.notes) { need(40); text("NOTES", M, y, 9, bold, orange); y -= 16; for (const l of wrap(s.notes, regular, 10, W - M * 2)) { need(14); text(l, M, y, 10); y -= 14; } y -= 8; }

  need(80);
  text("IMPORTANT", M, y, 9, bold, orange); y -= 15;
  for (const l of ["Travel times are estimates and may change with traffic.", "Opening hours can change; we check them before your trip.", "Please be ready at the check-in time for booked activities.", "Your driver may adjust the route for traffic, weather or local conditions."]) { text(`-  ${l}`, M, y, 9, regular, muted); y -= 13; }

  // One page per place: photo, times, description and highlights
  let n = 0;
  for (const st of s.stops.filter((x) => !(s.liveSkipped ?? []).includes(x.id))) {
    if (st.kind !== "attraction") continue;
    n++;
    // Only places with something to show get their own page.
    if (!st.cover && !st.description && !st.highlights.length) continue;
    page = pdf.addPage([W, H]); y = H - M;
    text(String(n).padStart(2, "0"), M, y - 8, 28, bold, orange);
    for (const [i, l] of wrap(st.name.toUpperCase(), bold, 18, W - M * 2 - 60).entries()) text(l, M + 56, y - 4 - i * 22, 18, bold);
    y -= Math.max(52, wrap(st.name.toUpperCase(), bold, 18, W - M * 2 - 60).length * 22 + 20);
    const img = n <= PDF_IMAGE_MAX_PER_FILE ? await image(pdf, st.cover, origin) : null;
    if (img) { const w = W - M * 2, h = Math.min(300, (img.height / img.width) * w); page.drawImage(img, { x: M, y: y - h, width: w, height: h }); y -= h + 18; }
    for (const l of wrap(`${st.program ? `${st.program} · ` : ""}${hhmm(st.start)}-${hhmm(st.end)}`, bold, 11, W - M * 2)) { need(16); text(l, M, y, 11, bold, orange); y -= 16; }
    y -= 4;
    if (st.description) { for (const l of wrap(st.description, regular, 11, W - M * 2)) { need(15); text(l, M, y, 11); y -= 15; } y -= 6; }
    const paragraph = (value: string, size = 10.5, font = regular) => {
      for (const l of wrap(value, font, size, W - M * 2)) { need(16); text(l, M, y, size, font); y -= 16; }
    };
    if (st.highlights.length) { need(32); text("HIGHLIGHTS", M, y, 9, bold, muted); y -= 15; for (const h of st.highlights) paragraph(`-  ${h}`); y -= 6; }
    if (st.dressCode) paragraph(`Dress code: ${st.dressCode}`, 10, bold);
    if (st.fee) paragraph(st.fee.included ? "Tickets are included in your price." : `Entrance fee paid on the day: THB ${st.fee.adult.toLocaleString("en-US")} adult${st.fee.child ? `, THB ${st.fee.child.toLocaleString("en-US")} child` : ""}.`, 10);
  }
  return pdf.save();
}
