import { env } from "cloudflare:workers";
import type { SecurityDatabase } from "@/lib/worker-db";
import { alphardUnavailableMessage, isAlphardRestrictedRoute } from "@/lib/vehicle-routes";

export type AgencyRateRule = {
  routeKey: string;
  vehicleClass: string;
  priceMinor: number;
};

export type AgencyContractRow = {
  id: string;
  agency_id: string;
  name: string;
  effective_from: string;
  effective_to: string | null;
  currency: string;
  rate_card_json: string;
  terms_json: string;
  status: string;
};

export type AgencyPriceResult =
  | { ok: true; contractId: string; contractName: string; priceMinor: number; currency: string }
  | { ok: false; code: "AGENCY_CONTRACT_MISSING" | "AGENCY_ROUTE_NOT_CONTRACTED"; message: string };

const db = () => env.DB as SecurityDatabase;

export async function ensureSupplierContractsTable(database: SecurityDatabase = db()) {
  await database.batch([
    database.prepare(
      `CREATE TABLE IF NOT EXISTS supplier_contracts (
        id TEXT PRIMARY KEY,
        supplier_id TEXT,
        agency_id TEXT,
        contract_type TEXT NOT NULL CHECK(contract_type IN ('supplier_cost','agency_rate')),
        name TEXT NOT NULL,
        effective_from TEXT NOT NULL,
        effective_to TEXT,
        currency TEXT NOT NULL DEFAULT 'THB',
        rate_card_json TEXT NOT NULL,
        terms_json TEXT NOT NULL DEFAULT '{}',
        document_id TEXT,
        status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive','expired')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    ),
  ]);
}

/**
 * Pure fail-closed evaluator: an agency booking MUST match an active contract covering
 * the serviceDate and (routeKey, vehicleClass). Never silently falls back to retail rates.
 */
export function evaluateContractRate(
  contract: AgencyContractRow | null,
  input: { serviceDate: string; routeKey: string; vehicleClass: string },
): AgencyPriceResult {
  const normalizedVehicle = input.vehicleClass.trim().toLowerCase();
  const routeCtx = { areaId: input.routeKey, pickupText: input.routeKey };
  if (normalizedVehicle === "comfort_bmw") {
    return {
      ok: false,
      code: "AGENCY_ROUTE_NOT_CONTRACTED",
      message: "Comfort BMW is retired and no longer available for booking.",
    };
  }
  if (
    (normalizedVehicle === "luxury_minivan" ||
      normalizedVehicle === "comfort van" ||
      normalizedVehicle === "luxury minivan" ||
      normalizedVehicle.includes("alphard")) &&
    isAlphardRestrictedRoute(routeCtx)
  ) {
    return {
      ok: false,
      code: "AGENCY_ROUTE_NOT_CONTRACTED",
      message: alphardUnavailableMessage(routeCtx),
    };
  }
  if (!contract || contract.status !== "active") {
    return {
      ok: false,
      code: "AGENCY_CONTRACT_MISSING",
      message: "No active agency contract applies to this service date. Direct customer rates cannot be used as a fallback.",
    };
  }
  if (input.serviceDate < contract.effective_from || (contract.effective_to && input.serviceDate > contract.effective_to)) {
    return {
      ok: false,
      code: "AGENCY_CONTRACT_MISSING",
      message: "Agency contract is not valid on the requested service date.",
    };
  }
  let rules: AgencyRateRule[] = [];
  try {
    const parsed = JSON.parse(contract.rate_card_json);
    if (Array.isArray(parsed)) rules = parsed as AgencyRateRule[];
  } catch {
    rules = [];
  }
  const routeNorm = input.routeKey.trim().toLowerCase();
  const match = rules.find(
    (r) =>
      typeof r?.routeKey === "string" &&
      typeof r?.vehicleClass === "string" &&
      Number.isSafeInteger(r?.priceMinor) &&
      r.priceMinor > 0 &&
      r.routeKey.trim().toLowerCase() === routeNorm &&
      r.vehicleClass === input.vehicleClass,
  );
  if (!match) {
    return {
      ok: false,
      code: "AGENCY_ROUTE_NOT_CONTRACTED",
      message: "This route and vehicle class are not covered by the agency's active contract.",
    };
  }
  return {
    ok: true,
    contractId: contract.id,
    contractName: contract.name,
    priceMinor: match.priceMinor,
    currency: contract.currency || "THB",
  };
}

export async function quoteAgencyContract(
  input: { agencyId: string; serviceDate: string; routeKey: string; vehicleClass: string },
  database: SecurityDatabase = db(),
): Promise<AgencyPriceResult> {
  await ensureSupplierContractsTable(database);
  const contract = await database
    .prepare(
      `SELECT id, agency_id, name, effective_from, effective_to, currency, rate_card_json, terms_json, status
       FROM supplier_contracts
       WHERE agency_id = ? AND contract_type = 'agency_rate' AND status = 'active'
         AND effective_from <= ? AND (effective_to IS NULL OR effective_to >= ?)
       ORDER BY effective_from DESC
       LIMIT 1`,
    )
    .bind(input.agencyId, input.serviceDate, input.serviceDate)
    .first<AgencyContractRow>();
  return evaluateContractRate(contract, input);
}

export async function createAgencyContract(
  input: {
    agencyId: string;
    name: string;
    effectiveFrom: string;
    effectiveTo?: string | null;
    rateCard: AgencyRateRule[];
    terms?: Record<string, unknown>;
  },
  database: SecurityDatabase = db(),
) {
  await ensureSupplierContractsTable(database);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await database
    .prepare(
      `INSERT INTO supplier_contracts(id,supplier_id,agency_id,contract_type,name,effective_from,effective_to,currency,rate_card_json,terms_json,status,created_at,updated_at)
       VALUES(?,NULL,?,'agency_rate',?,?,?,'THB',?,?,'active',?,?)`,
    )
    .bind(id, input.agencyId, input.name, input.effectiveFrom, input.effectiveTo ?? null, JSON.stringify(input.rateCard), JSON.stringify(input.terms ?? {}), now, now)
    .run();
  return { id, createdAt: now };
}
