"use client";

import ManagerDashboard from "@/components/ManagerDashboard";

type Profile = { user_id: string; username: string | null; full_name: string; role: "admin" | "manager" | "supervisor" | "project_manager"; site_id: string | null };

export default function AdminReportCreation({ profile }: { profile: Profile }) {
  return <ManagerDashboard profile={profile} showExports />;
}
