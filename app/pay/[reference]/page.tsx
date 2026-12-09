import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function PayPage({
  params,
  searchParams,
}: {
  params: Promise<{ reference: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const [{ reference }, q] = await Promise.all([params, searchParams]);
  const ref = encodeURIComponent(reference.toUpperCase());
  const tokenQuery = q.token ? `?token=${encodeURIComponent(q.token)}` : "";
  redirect(`/booking/confirmation/${ref}${tokenQuery}`);
}
