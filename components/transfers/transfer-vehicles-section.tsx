"use client";

import Image from "next/image";
import { Luggage, Users } from "lucide-react";
import { scrollToTransferBookingCard } from "./transfer-sticky-bar";

export type TransferVehicleCardItem = {
  id: string;
  name: string;
  models: string;
  passengers: number;
  bags: number;
  priceMinor: number | null;
};

export function TransferVehiclesSection({
  vehicles,
  estimateFootnote,
  hasLivePrices,
}: {
  vehicles: TransferVehicleCardItem[];
  estimateFootnote: string;
  hasLivePrices: boolean;
}) {
  return (
    <section id="vehicles" className="scroll-mt-[150px] border-t border-[#EAECEF] pt-10">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-home text-[22px] font-semibold tracking-[-.02em] text-ink sm:text-[24px]">
          Vehicles
        </h2>
        <span className="text-[13px] text-slate-500">Private vehicle · Never shared</span>
      </div>

      {hasLivePrices && (
        <p className="mt-2 text-[13.5px] text-slate-600">{estimateFootnote}</p>
      )}

      <ul className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {vehicles.map((vehicle) => (
          <li
            key={vehicle.id}
            className="flex flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white p-4 transition hover:border-brand/50 hover:shadow-sm"
          >
            <div className="grid h-[126px] place-items-center rounded-xl bg-[radial-gradient(ellipse_at_50%_82%,#EFEFEF_0%,#FFFFFF_74%)] px-4">
              <Image
                src={`/vehicle-${vehicle.id.replace(/_/g, "-")}.webp`}
                alt={vehicle.name}
                width={240}
                height={135}
                unoptimized
                className={`max-h-[108px] w-auto object-contain ${
                  vehicle.id === "comfort_suv" ? "scale-110" : ""
                }`}
              />
            </div>

            <div className="mt-3.5 flex flex-1 flex-col">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-[16px] font-bold leading-snug text-ink">{vehicle.name}</h3>
                  <p className="mt-0.5 text-[12.5px] text-slate-500">{vehicle.models}</p>
                </div>
                {vehicle.priceMinor !== null && (
                  <div className="shrink-0 text-right">
                    <span className="block text-[11px] font-medium text-slate-500">From</span>
                    <strong className="text-[16px] font-bold tabular-nums text-ink">
                      ฿{Math.round(vehicle.priceMinor / 100).toLocaleString("en-US")}
                    </strong>
                  </div>
                )}
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#F0F1F4] pt-3 text-[13px] text-slate-600">
                <span className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1 font-medium text-ink">
                    <Users size={14} className="text-slate-500" aria-hidden="true" />
                    Up to {vehicle.passengers}
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium text-ink">
                    <Luggage size={14} className="text-slate-500" aria-hidden="true" />
                    {vehicle.bags} bags
                  </span>
                </span>

                <button
                  type="button"
                  onClick={scrollToTransferBookingCard}
                  className="cursor-pointer text-[13px] font-semibold text-brand-deep hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                >
                  {vehicle.priceMinor !== null ? "View options" : "Check live price"}
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
