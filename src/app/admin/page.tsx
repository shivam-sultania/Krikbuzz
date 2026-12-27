import type { Metadata } from "next";
import { AdminUsers } from "@/components/admin/admin-users";

export const metadata: Metadata = { title: "Admin · Krikbuzz Live", robots: { index: false } };

export default function AdminPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-4xl sm:text-5xl">Users</h1>
        <p className="mt-1 text-muted-foreground">Everyone who has signed up. Admins can run the simulator and manage roles.</p>
      </div>
      <AdminUsers />
    </div>
  );
}
