"use client";

export type PlaceBounds = { south: number; west: number; north: number; east: number };
export type SelectedPlace = { placeId: string; address: string; location: { lat: number; lng: number } | null };
type Place = { id: string; displayName?: string; formattedAddress?: string; location?: { lat(): number; lng(): number }; fetchFields(options: { fields: string[] }): Promise<unknown> };
type Prediction = { placeId: string; text: { toString(): string }; toPlace(): Place };
type Places = {
  AutocompleteSessionToken: new () => object;
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions(request: {
      input: string;
      includedRegionCodes: string[];
      sessionToken?: object;
      locationBias?: PlaceBounds;
      language?: string;
    }): Promise<{ suggestions: { placePrediction?: Prediction }[] }>;
  };
};
const LATIN_SITE_LANGS = ["fr", "de", "es", "vi", "id", "fil"] as const;

/**
 * Infers the Google Places language code from the script the user is typing so
 * autocomplete suggestions stay in the search language rather than the browser locale.
 */
export function detectQueryLanguage(query: string): string | undefined {
  if (/[\u0E00-\u0E7F]/.test(query)) return "th";
  if (/[\u4E00-\u9FFF]/.test(query)) return "zh-CN";
  if (/[\uAC00-\uD7AF\u1100-\u11FF]/.test(query)) return "ko";
  if (/[\u0400-\u04FF]/.test(query)) return "ru";
  if (/[\u0900-\u097F]/.test(query)) return "hi";
  if (/[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]/.test(query)) {
    const docLang = (typeof document !== "undefined" ? document.documentElement?.lang ?? "" : "")
      .trim()
      .toLowerCase();
    const matched = LATIN_SITE_LANGS.find(
      (code) => docLang === code || docLang.startsWith(`${code}-`),
    );
    return matched ?? "en";
  }
  return undefined;
}
let loading: Promise<boolean> | null = null;
const ready = () => Boolean(window.google?.maps?.places?.AutocompleteSuggestion);
const bounded = <T,>(promise: Promise<T>, ms: number): Promise<T> => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("MAPS_TIMEOUT")), ms);
  promise.then(resolve, reject).finally(() => clearTimeout(timer));
});

/** Shares loading across every address input. Errors/timeouts remove the script and permit retry. */
export function loadMaps(): Promise<boolean> {
  if (ready()) return Promise.resolve(true);
  if (loading) return loading;
  loading = (async () => {
    try {
      if (window.google?.maps?.importLibrary) {
        await bounded(window.google.maps.importLibrary("places"), 12000);
        return ready();
      }
      const response = await fetch("/api/maps/config", { cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (!response.ok) return false;
      const { apiKey } = await response.json() as { apiKey?: string };
      if (!apiKey) return false;
      return await new Promise<boolean>((resolve) => {
        const existing = document.querySelector<HTMLScriptElement>("script[data-waydidi-google-maps]");
        const script = existing ?? document.createElement("script");
        const finish = (ok: boolean) => {
          clearTimeout(timer);
          script.removeEventListener("load", loaded);
          script.removeEventListener("error", failed);
          if (!ok) script.remove();
          resolve(ok);
        };
        const loaded = () => finish(ready());
        const failed = () => finish(false);
        const timer = setTimeout(failed, 12000);
        script.addEventListener("load", loaded, { once: true });
        script.addEventListener("error", failed, { once: true });
        if (!existing) {
          script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places,geometry&v=weekly`;
          script.async = true;
          script.dataset.waydidiGoogleMaps = "true";
          document.head.appendChild(script);
        }
      });
    } catch { return false; }
  })().finally(() => { loading = null; });
  return loading;
}

/** New Places API, retaining the site's existing inputs, free typing, keyboard and touch support. */
export function attachPlaceAutocomplete(input: HTMLInputElement, onPick: (place: SelectedPlace) => void) {
  const places = window.google.maps.places as Places;
  const list = document.createElement("div"), id = `wd-places-${crypto.randomUUID()}`;
  list.id = id; list.role = "listbox"; list.dataset.noTranslate = "true"; list.setAttribute("translate", "no");
  list.className = "fixed z-[100] overflow-y-auto rounded-xl border border-slate-200 bg-white text-sm text-slate-900 shadow-xl";
  list.hidden = true; document.body.appendChild(list);
  const attrs = ["role", "aria-autocomplete", "aria-controls", "aria-expanded", "aria-activedescendant"];
  const previous = new Map(attrs.map((attr) => [attr, input.getAttribute(attr)]));
  input.setAttribute("role", "combobox"); input.setAttribute("aria-autocomplete", "list"); input.setAttribute("aria-controls", id); input.setAttribute("aria-expanded", "false");
  let alive = true, version = 0, timer: ReturnType<typeof setTimeout> | undefined, active = -1;
  let predictions: Prediction[] = [], sessionToken: object | undefined, bounds: PlaceBounds | undefined;
  const position = () => {
    const rect = input.getBoundingClientRect();
    list.style.left = `${Math.max(8, rect.left)}px`; list.style.top = `${rect.bottom + 4}px`;
    list.style.width = `${Math.min(Math.max(rect.width, 260), window.innerWidth - 16)}px`;
    list.style.maxHeight = `${Math.max(80, window.innerHeight - rect.bottom - 16)}px`;
  };
  const close = () => { list.hidden = true; active = -1; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); };
  const highlight = () => {
    [...list.querySelectorAll<HTMLElement>("[role=option]")].forEach((el, i) => { el.setAttribute("aria-selected", String(i === active)); el.style.backgroundColor = i === active ? "#fff3e5" : ""; });
    if (active >= 0) input.setAttribute("aria-activedescendant", `${id}-${active}`); else input.removeAttribute("aria-activedescendant");
  };
  const choose = async (prediction: Prediction) => {
    const request = ++version; clearTimeout(timer); close();
    try {
      const predictionText = prediction.text.toString().trim();
      const place = prediction.toPlace();
      sessionToken = undefined; // fetchFields ends this session; new typing must get a fresh token.
      const fields = predictionText ? ["id", "location"] : ["id", "displayName", "formattedAddress", "location"];
      await bounded(place.fetchFields({ fields }), 12000);
      if (!alive || request !== version) return;
      const name = place.displayName ?? "", formatted = place.formattedAddress ?? "";
      const fallbackAddress = name && formatted && !formatted.startsWith(name) ? `${name}, ${formatted}` : formatted || name;
      const address = predictionText || fallbackAddress;
      const placeId = place.id || prediction.placeId;
      if (!placeId || !address) return;
      input.value = address;
      onPick({ placeId, address, location: place.location ? { lat: place.location.lat(), lng: place.location.lng() } : null });
    } catch { /* Free typing remains available when Google rejects a request. */ }

  };
  const changed = () => {
    const request = ++version; clearTimeout(timer); close(); predictions = [];
    const text = input.value.trim(); if (text.length < 2 || input.disabled) return;
    timer = setTimeout(async () => {
      try {
        sessionToken ??= new places.AutocompleteSessionToken();
        const language = detectQueryLanguage(text);
        const result = await bounded(
          places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: text,
            includedRegionCodes: ["th"],
            sessionToken,
            ...(bounds ? { locationBias: bounds } : {}),
            ...(language ? { language } : {}),
          }),
          10000,
        );
        if (!alive || request !== version || document.activeElement !== input) return;
        predictions = result.suggestions.flatMap((s) => s.placePrediction ? [s.placePrediction] : []);
        list.replaceChildren();
        predictions.forEach((prediction, i) => {
          const option = document.createElement("div"); option.role = "option"; option.id = `${id}-${i}`; option.setAttribute("aria-selected", "false");
          option.className = "cursor-pointer px-4 py-3 hover:bg-orange-50"; option.textContent = prediction.text.toString();
          option.addEventListener("pointerdown", (event) => { event.preventDefault(); void choose(prediction); }); list.appendChild(option);
        });
        if (predictions.length) {
          const attribution = document.createElement("img"); attribution.src = "https://maps.gstatic.com/mapfiles/api-3/images/powered-by-google-on-white3.png"; attribution.alt = "Powered by Google"; attribution.className = "ml-auto mr-4 my-2 h-[18px]"; list.appendChild(attribution);
          position(); list.hidden = false; input.setAttribute("aria-expanded", "true");
        }
      } catch { if (alive && request === version) close(); }
    }, 250);
  };
  const keydown = (event: KeyboardEvent) => {
    if (list.hidden) return;
    if (event.key === "Escape") { event.preventDefault(); close(); }
    else if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); active = (active + (event.key === "ArrowDown" ? 1 : -1) + predictions.length) % predictions.length; highlight(); }
    else if (event.key === "Enter" && active >= 0) { event.preventDefault(); void choose(predictions[active]); }
  };
  const blur = () => { ++version; clearTimeout(timer); close(); };
  input.addEventListener("input", changed); input.addEventListener("keydown", keydown); input.addEventListener("blur", blur);
  window.addEventListener("resize", position); window.addEventListener("scroll", position, true);
  return { setBounds: (value?: PlaceBounds) => { bounds = value; }, dispose: () => {
    alive = false; ++version; clearTimeout(timer); list.remove();
    input.removeEventListener("input", changed); input.removeEventListener("keydown", keydown); input.removeEventListener("blur", blur);
    window.removeEventListener("resize", position); window.removeEventListener("scroll", position, true);
    for (const [attr, value] of previous) { if (value === null) input.removeAttribute(attr); else input.setAttribute(attr, value); }
  } };
}

/** Resolve freely typed text without invoking the retired AutocompleteService. */
export async function resolveGooglePlaceId(text: string): Promise<string | null> {
  const trimmed = text.trim();
  if (trimmed.length < 2 || !await loadMaps()) return null;
  try {
    const places = window.google.maps.places as Places;
    const language = detectQueryLanguage(trimmed);
    const result = await bounded(
      places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        includedRegionCodes: ["th"],
        ...(language ? { language } : {}),
      }),
      10000,
    );
    return result.suggestions[0]?.placePrediction?.placeId ?? null;
  } catch { return null; }
}

export type PlaceSuggestionItem = {
  placeId: string;
  mainText: string;
  secondaryText: string;
  fullText: string;
  resolve: () => Promise<SelectedPlace | null>;
};

/** Fetch live Google Places suggestions for custom picker UIs (e.g. mobile bottom sheet). */
export async function fetchPlaceSuggestions(
  text: string,
  bounds?: PlaceBounds | null,
): Promise<PlaceSuggestionItem[]> {
  const trimmed = text.trim();
  if (trimmed.length < 2 || !(await loadMaps())) return [];
  try {
    const places = window.google.maps.places as Places;
    const language = detectQueryLanguage(trimmed);
    const result = await bounded(
      places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        includedRegionCodes: ["th"],
        ...(bounds ? { locationBias: bounds } : {}),
        ...(language ? { language } : {}),
      }),
      10000,
    );
    return result.suggestions.flatMap((s) => {
      const pred = s.placePrediction;
      if (!pred) return [];
      const predictionText = pred.text.toString().trim();
      const fullText = predictionText;
      const comma = fullText.indexOf(",");
      const mainText = comma > 0 ? fullText.slice(0, comma).trim() : fullText;
      const secondaryText = comma > 0 ? fullText.slice(comma + 1).trim() : "Thailand";
      return [{
        placeId: pred.placeId,
        mainText,
        secondaryText,
        fullText,
        resolve: async () => {
          try {
            const place = pred.toPlace();
            const fields = predictionText ? ["id", "location"] : ["id", "displayName", "formattedAddress", "location"];
            await bounded(place.fetchFields({ fields }), 12000);
            const name = place.displayName ?? "", formatted = place.formattedAddress ?? "";
            const fallbackAddress = name && formatted && !formatted.startsWith(name) ? `${name}, ${formatted}` : formatted || name;
            const address = predictionText || fallbackAddress;
            return {
              placeId: place.id || pred.placeId,
              address,
              location: place.location ? { lat: place.location.lat(), lng: place.location.lng() } : null,
            };
          } catch {
            return { placeId: pred.placeId, address: predictionText, location: null };
          }
        },
      }];
    });
  } catch {
    return [];
  }
}

/** Resolve a preset destination name into a full SelectedPlace (placeId + lat/lng). */
export async function resolveQueryPlace(query: string): Promise<SelectedPlace | null> {
  const suggestions = await fetchPlaceSuggestions(query);
  if (!suggestions.length) return null;
  return suggestions[0].resolve();
}
