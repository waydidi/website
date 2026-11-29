import type { ReactNode } from "react";
import AdminShell from "@/components/admin-shell";
import { getWaydidiAdmin } from "@/lib/admin";

export default async function AdminLayout({children}:{children:ReactNode}){
  const admin=await getWaydidiAdmin();
  if(!admin)return children;
  return <AdminShell email={admin.email} role={admin.role as import("@/lib/staff-security").StaffRole}>{children}</AdminShell>;
}
