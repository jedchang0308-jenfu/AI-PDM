import crypto from "node:crypto";
import type { UserRole } from "@/lib/auth-config";
import { getDb } from "@/lib/sqlite-runtime";
import { hashPassword } from "@/lib/password";
import { DEMO_PASSWORD, shouldSeedDemoUsers, upsertLocalPasswordIdentity, upsertUser } from "@/lib/sqlite-user-bootstrap";

export { getAuthMode } from "@/lib/auth-config";
export { seedConfiguredUsers } from "@/lib/sqlite-user-bootstrap";

export type UserAccountStatus = "active" | "suspended" | "expired" | "offboarded";

export type DbUser = {
  id: string;
  display_name: string;
  email: string | null;
  role: UserRole;
  company_id: string;
  account_status?: UserAccountStatus;
  session_invalid_before?: string | null;
  account_lifecycle_version?: number;
  system_role_enabled?: number | boolean;
  account_status_changed_at?: string | null;
  account_status_changed_by?: string | null;
  account_status_reason?: string | null;
};

export type DbUserWithPassword = DbUser & { password_hash: string | null };

export function getUserById(id: string) {
  return getDb()
    .prepare(
      `SELECT id, display_name, email, role, company_id, account_status,
              session_invalid_before, account_lifecycle_version, system_role_enabled,
              account_status_changed_at, account_status_changed_by, account_status_reason
       FROM users
       WHERE id = ?`
    )
    .get(id) as DbUser | undefined;
}

export function getUserByEmail(email: string) {
  return getDb()
    .prepare(
      `SELECT id, display_name, email, role, company_id, account_status,
              session_invalid_before, account_lifecycle_version, system_role_enabled,
              account_status_changed_at, account_status_changed_by, account_status_reason
       FROM users
       WHERE lower(email) = lower(?)`
    )
    .get(email) as DbUser | undefined;
}

export function getUserByEmailWithPassword(email: string) {
  return getDb()
    .prepare(
      `SELECT id, display_name, email, password_hash, role, company_id, account_status,
              session_invalid_before, account_lifecycle_version, system_role_enabled,
              account_status_changed_at, account_status_changed_by, account_status_reason
       FROM users
       WHERE lower(email) = lower(?)`
    )
    .get(email) as DbUserWithPassword | undefined;
}

export function createUser(input: {
  displayName: string;
  email: string;
  passwordHash: string | null;
  role: DbUser["role"];
}) {
  const id = `user-${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  getDb()
    .prepare(
      "INSERT INTO users (id, display_name, email, password_hash, role, company_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    )
    .run(id, input.displayName, input.email, input.passwordHash, input.role, "company-jenfu", now, now);
  getDb()
    .prepare("INSERT OR IGNORE INTO user_company_memberships (user_id, company_id, is_default) VALUES (?, ?, 1)")
    .run(id, "company-jenfu");
  if (input.passwordHash) upsertLocalPasswordIdentity(getDb(), id, input.email, now);
  return id;
}

export function updateUserPassword(userId: string, passwordHash: string) {
  const now = new Date().toISOString();
  getDb()
    .prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?")
    .run(passwordHash, now, userId);
}

export function ensureDemoUser(input: {
  id: string;
  displayName: string;
  email: string;
  role: DbUser["role"];
  password?: string;
  companyCodes?: string[];
}) {
  if (!shouldSeedDemoUsers()) return;

  const now = new Date().toISOString();
  const pwHash = hashPassword(input.password ?? DEMO_PASSWORD);
  upsertUser({
    id: input.id,
    displayName: input.displayName,
    email: input.email,
    passwordHash: pwHash,
    role: input.role,
    companyCodes: input.companyCodes ?? (input.role === "Admin" ? ["JENFU", "MAXIMA"] : ["JENFU"]),
    now,
    database: getDb()
  });
}
