function PhoneFrame({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <div
      className={`rounded-t-[30px] border-[6px] border-b-0 border-[#4B4D55] bg-white text-left text-[#171D21] shadow-xl ${className}`}
      aria-hidden="true"
    >
      <p className="flex justify-between px-4 pt-2.5 text-[10px] font-semibold text-[#171D21]">
        <span>09:41</span>
        <span>●●● ▮</span>
      </p>
      {children}
    </div>
  );
}

/** Layered 3-phone stack for the desktop "Handle every step on your phone" band. */
export function TripLinkStackMockup() {
  return (
    <div className="relative h-[500px] w-full max-w-[480px]" aria-hidden="true">
      {/* Back phone: Schedule & payout overview */}
      <div className="absolute left-0 top-10 w-[220px] rounded-[28px] border-[5px] border-[#DDE1E6] bg-white p-3.5 text-left text-[#171D21] shadow-md">
        <p className="flex justify-between text-[9px] font-semibold text-[#697077]">
          <span>09:41</span>
          <span>Waydidi</span>
        </p>
        <p className="mt-3 text-[11px] font-semibold">Driver menu</p>
        <ul className="mt-2.5 grid gap-2 text-[10px] text-[#4C5258]">
          {["Trip offers", "Upcoming trips", "Pickup guide", "Thai bank payouts", "Operations support"].map((item) => (
            <li key={item} className="rounded-lg bg-[#F2F4F8] px-2.5 py-1.5 font-medium">
              {item}
            </li>
          ))}
        </ul>
      </div>

      {/* Middle phone: Confirmed pickup detail */}
      <div className="absolute left-12 top-5 w-[240px] rounded-[28px] border-[5px] border-[#C1C7CD] bg-white p-3.5 text-left text-[#171D21] shadow-lg">
        <p className="flex justify-between text-[9px] font-semibold">
          <span>09:41</span>
          <span className="rounded-full bg-[#FFF3E6] px-2 py-0.5 text-[8px] font-semibold text-[#B85E00]">
            Upcoming trip
          </span>
        </p>
        <p className="mt-3 text-[13px] font-semibold leading-tight">
          Mon, 16 Nov · 13:45
        </p>
        <p className="mt-1 text-[10px] text-[#697077]">Suvarnabhumi (BKK) → Pattaya</p>
        <div className="mt-3 grid gap-2 rounded-xl bg-[#F2F4F8] p-2.5 text-[10px]">
          <p className="font-semibold text-[#171D21]">● Suvarnabhumi Airport (BKK)</p>
          <p className="border-l border-dashed border-[#C1C7CD] pl-2 text-[9px] text-[#4C5258]">
            Flight TG 921 · Meet at Gate 3
          </p>
          <p className="font-semibold text-[#171D21]">● Central Pattaya Hotel</p>
        </div>
        <div className="mt-3 grid gap-1 text-[9px] text-[#4C5258]">
          <p>Vehicle class: Comfort Sedan</p>
          <p>Passengers: 2 adults · 2 suitcases</p>
        </div>
      </div>

      {/* Front phone: Live offers feed */}
      <div className="absolute right-0 top-0 w-[262px] rounded-[30px] border-[6px] border-[#171D21] bg-white p-4 text-left text-[#171D21] shadow-2xl">
        <div className="flex items-center justify-between text-[10px] font-semibold">
          <span>09:41</span>
          <span>Trip offers</span>
          <span className="text-[#C96100]">Bangkok</span>
        </div>
        <div className="mt-3 flex gap-1.5 rounded-full bg-[#F2F4F8] p-1 text-[9px] font-medium">
          <span className="flex-1 rounded-full bg-white py-1 text-center text-[#171D21] shadow-xs">
            For you
          </span>
          <span className="flex-1 py-1 text-center text-[#697077]">Airport</span>
          <span className="flex-1 py-1 text-center text-[#697077]">Intercity</span>
        </div>
        <div className="mt-3 grid gap-2.5">
          {[
            { date: "Mon 16 Nov · 13:45", route: "Suvarnabhumi (BKK) → Pattaya", tag: "Sedan · Fixed fare" },
            { date: "Tue 17 Nov · 09:30", route: "Don Mueang (DMK) → Hua Hin", tag: "SUV · Return combo" },
            { date: "Wed 18 Nov · 15:00", route: "Phuket Airport (HKT) → Khao Lak", tag: "Minivan · Fixed fare" },
            { date: "Thu 19 Nov · 08:15", route: "Bangkok → Ayutthaya", tag: "Sedan · Pre-booked" },
          ].map((offer) => (
            <div key={offer.route} className="rounded-xl border border-[#DDE1E6] p-2.5">
              <p className="text-[9px] font-semibold text-[#697077]">{offer.date}</p>
              <p className="mt-0.5 text-[11px] font-semibold text-[#171D21]">{offer.route}</p>
              <p className="mt-1 inline-block rounded-full bg-[#F2F4F8] px-2 py-0.5 text-[8.5px] font-medium text-[#4C5258]">
                {offer.tag}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Staggered dual phones rising flush from the bottom of the dark #171D21 driver tool showcase card. */
export function TripLinkMockups() {
  return (
    <div className="relative mx-auto h-[300px] w-full max-w-[440px] sm:h-[360px]">
      <PhoneFrame className="absolute left-0 top-0 w-[58%] max-w-[244px]">
        <div className="border-b border-[#DDE1E6] px-3 py-2 text-[9px]">
          <p className="font-semibold text-[#171D21]">Mon, 16 Nov at 13:45</p>
          <p className="text-[#697077]">Pre-booked transfer</p>
        </div>
        <div className="px-3 py-2.5 text-[9px]">
          <span className="rounded-full bg-[#171D21] px-2 py-0.5 text-[8px] text-white">
            Airport pickup
          </span>
          <p className="mt-2 text-[#697077]">Monday</p>
          <p className="text-[15px] font-bold leading-tight text-[#171D21]">
            16 November
            <br />
            13:45
          </p>
          <p className="mt-2 inline-block rounded-full border border-[#DDE1E6] px-2 py-0.5 text-[8px] text-[#4C5258]">
            Comfort Sedan
          </p>
          <p className="mt-2 font-semibold text-[#171D21]">● Suvarnabhumi Airport (BKK)</p>
          <p className="ml-1 border-l border-dashed border-[#C1C7CD] pl-2 text-[8px] text-[#697077]">
            Flight TG 921 · Meet &amp; Greet
          </p>
          <p className="font-semibold text-[#171D21]">● Central Pattaya</p>
        </div>
      </PhoneFrame>
      <PhoneFrame className="absolute right-0 top-14 w-[58%] max-w-[244px]">
        <div className="border-b border-[#DDE1E6] px-3 py-2 text-center text-[10px] font-semibold text-[#171D21]">
          Live trip status
        </div>
        <div className="grid gap-1.5 px-3 py-2.5 text-[9px]">
          {[
            ["On the way", true],
            ["Waiting at pickup", false],
            ["Passenger verified", false],
            ["On trip", false],
            ["Arrived", false],
          ].map(([label, done]) => (
            <p
              key={String(label)}
              className={`rounded-lg px-2.5 py-2 font-semibold ${done ? "bg-[#D96800] text-white" : "bg-[#F2F4F8] text-[#4C5258]"}`}
            >
              {done ? "✓ " : ""}
              {label}
            </p>
          ))}
        </div>
      </PhoneFrame>
    </div>
  );
}
