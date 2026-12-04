"use client";

import ManagerDashboard from "@/components/ManagerDashboard";

type Profile = { user_id: string; username: string | null; full_name: string; role: "admin" | "manager" | "supervisor" | "storekeeper"; site_id: string | null };

export default function AdminReportCreation({ profile }: { profile: Profile }) {
  return <ManagerDashboard profile={profile} showExports />;
}
