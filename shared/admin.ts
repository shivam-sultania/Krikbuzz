// Response types for the admin API.
import type { User } from "./live";

export interface AdminUser extends User {
  createdAt: string;
}

export interface AdminUserList {
  users: AdminUser[];
  total: number;
  admins: number;
  page: number;
  pageSize: number;
}
