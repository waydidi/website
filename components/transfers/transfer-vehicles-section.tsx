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
    <section id="vehicles" className="mt-10 scroll-mt-[150px]">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-home text-[22px] font-medium leading-[25.3px] tracking-[-0.25px] text-[#171D21]">
          Vehicles
        </h2>
        <span className="text-[13px] text-[#878D96]">Private vehicle · Never shared</span>
      </div>

      {hasLivePrices && (
        <p className="mt-2 text-[14px] leading-[18.6px] text-[#4C5258]">{estimateFootnote}</p>
      )}

      <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {vehicles.map((vehicle) => (
          <li
            key={vehicle.id}
            className="flex flex-col overflow-hidden rounded-[16px] border border-[#DDE1E6] bg-white p-4 transition hover:border-brand/50"
          >
            <div className="grid h-[126px] place-items-center rounded-[12px] bg-[radial-gradient(ellipse_at_50%_82%,#EFEFEF_0%,#FFFFFF_74%)] px-4">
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
                  <h3 className="text-[16px] font-medium leading-[21.3px] text-[#171D21]">
                    {vehicle.name}
                  </h3>
                  <p className="mt-0.5 text-[13px] text-[#878D96]">{vehicle.models}</p>
                </div>
                {vehicle.priceMinor !== null && (
                  <div className="shrink-0 text-right">
                    <span className="block text-[11px] font-medium text-[#878D96]">From</span>
                    <strong className="text-[16px] font-medium tabular-nums text-[#171D21]">
                      ฿{Math.round(vehicle.priceMinor / 100).toLocaleString("en-US")}
                    </strong>
                  </div>
                )}
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#DDE1E6] pt-3 text-[13px] text-[#4C5258]">
                <span className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1 font-medium text-[#171D21]">
                    <Users size={14} className="text-[#878D96]" aria-hidden="true" />
                    Up to {vehicle.passengers}
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium text-[#171D21]">
                    <Luggage size={14} className="text-[#878D96]" aria-hidden="true" />
                    {vehicle.bags} bags
                  </span>
                </span>

                <button
                  type="button"
                  onClick={scrollToTransferBookingCard}
                  className="cursor-pointer text-[13px] font-medium text-brand-deep hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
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
