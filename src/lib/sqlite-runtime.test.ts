import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import type { SqliteDatabase } from "@/lib/db-provider";

it("initializes through a repository and reopens existing data through the public facade", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "aipdm-sqlite-bootstrap-"));
  let db: SqliteDatabase | undefined;
  try {
    vi.stubEnv("PDM_DATA_DIR", dir);
    vi.stubEnv("PDM_REPOSITORY_DIR", path.join(dir, "repository"));
    vi.stubEnv("PDM_DB_PROVIDER", "sqlite");
    vi.stubEnv("PDM_AUTH_MODE", "managed");
    vi.stubEnv("PDM_BOOTSTRAP_USERS", JSON.stringify([{
      id: "fixture-user", displayName: "Fixture User", role: "Engineer",
      email: "fixture@example.invalid", password: "isolated-test-password"
    }]));
    vi.resetModules();
    const users = await import("@/lib/repositories/user-repository");
    expect(users.getUserById("fixture-user")).toMatchObject({id:"fixture-user"});
    const facade = await import("@/lib/db");
    db = facade.getDb();
    expect(db.name).toBe(path.join(dir,"ai-pdm.sqlite"));
    expect(db.prepare("SELECT COUNT(*) AS n FROM users").get()).toEqual({n:1});
    db.exec(`
      INSERT INTO items (id,part_number,part_name,current_revision) VALUES
        ('draft','part-1','Draft','stale'),('released','part-2','Released','stale');
      INSERT INTO submissions
        (id,item_id,drawing_number,revision,material,surface_finish,document_type,change_description,status,submitted_by)
        VALUES ('sub-1','released','drawing-1','A','','','part','fixture','Released','fixture-user');
    `);
    db.close();
    vi.resetModules();
    db = (await import("@/lib/db")).getDb();
    expect(db.prepare("SELECT id,current_revision FROM items ORDER BY id").all()).toEqual([
      {id:"draft",current_revision:null},{id:"released",current_revision:"A"}
    ]);
    expect(db.prepare("SELECT user_id,company_id FROM user_company_memberships").all())
      .toEqual([{user_id:"fixture-user",company_id:"company-jenfu"}]);
    expect(db.prepare("SELECT user_id,provider FROM auth_identities").all())
      .toEqual([{user_id:"fixture-user",provider:"local_password"}]);
    expect(db.pragma("foreign_key_check")).toEqual([]);
    expect(db.pragma("integrity_check",{simple:true})).toBe("ok");
  } finally {
    if (db?.open) db.close();
    vi.resetModules();
    vi.unstubAllEnvs();
    rmSync(dir,{recursive:true,force:true});
  }
}, 30_000);
