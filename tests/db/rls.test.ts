// Tenant-isolation tests for the SQL migrations.
//
// Runs every migration in an in-memory Postgres (PGlite) with a minimal
// stand-in for Supabase's `auth` schema and roles, then acts as two users in
// two different workspaces. This needs no Docker or network, but it is an
// approximation of Supabase: re-check against a real project before launch.

import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const MIGRATIONS_DIR = join(__dirname, "../../supabase/migrations");
const USER_A = "00000000-0000-0000-0000-00000000000a";
const USER_B = "00000000-0000-0000-0000-00000000000b";

let db: PGlite;
let orgA: string;
let orgB: string;

type Result = { ok: true; rows: Record<string, unknown>[] } | { ok: false; error: string };

async function asUser(userId: string, sql: string): Promise<Result> {
  await db.exec(
    `set role authenticated; select set_config('request.jwt.claim.sub', '${userId}', false);`,
  );
  try {
    return { ok: true, rows: (await db.query<Record<string, unknown>>(sql)).rows };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  } finally {
    await db.exec("reset role");
  }
}

async function rowsAs(userId: string, sql: string) {
  const r = await asUser(userId, sql);
  if (!r.ok) throw new Error(r.error);
  return r.rows;
}

beforeAll(async () => {
  db = new PGlite({ extensions: { pg_trgm, unaccent } });
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema extensions; create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}', created_at timestamptz default now(), email_confirmed_at timestamptz, last_sign_in_at timestamptz);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    -- Supabase Storage's tables, as far as the migrations use them.
    create schema storage;
    create table storage.buckets (id text primary key, name text not null, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text, owner uuid, metadata jsonb, created_at timestamptz default now());
    alter table storage.objects enable row level security;
    grant usage on schema auth, public, extensions to authenticated;
    grant execute on function auth.uid() to authenticated;
    -- Supabase's default grants: everything new in public goes to these
    -- roles directly, so a migration that forgets to revoke is caught here.
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  `);
  for (const file of readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS_DIR, file), "utf8"));
  }
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${USER_A}', 'anna@example.test', '{"full_name": "Teszt Anna"}'),
      ('${USER_B}', 'bela@example.test', '{}');
  `);
  orgA = (await rowsAs(USER_A, "select id from organizations"))[0].id as string;
  orgB = (await rowsAs(USER_B, "select id from organizations"))[0].id as string;
});

async function createClientAsA(name = "Teszt Péter") {
  const rows = await rowsAs(
    USER_A,
    `insert into clients (organization_id, full_name) values ('${orgA}', '${name}') returning id`,
  );
  return rows[0].id as string;
}

describe("sign-up", () => {
  it("creates a profile, a personal workspace and an owner membership", async () => {
    const profile = await rowsAs(USER_A, `select full_name, email, timezone from profiles where id = '${USER_A}'`);
    expect(profile).toEqual([{ full_name: "Teszt Anna", email: "anna@example.test", timezone: "Europe/Budapest" }]);
    const membership = await rowsAs(USER_A, "select role from organization_members");
    expect(membership).toEqual([{ role: "owner" }]);
    expect(orgA).not.toEqual(orgB);
  });
});

describe("tenant isolation", () => {
  it("users see only their own organization", async () => {
    expect(await rowsAs(USER_A, "select id from organizations")).toEqual([{ id: orgA }]);
  });

  it("another organization cannot read, update or delete records", async () => {
    const clientId = await createClientAsA();
    expect(await rowsAs(USER_B, `select id from clients where id = '${clientId}'`)).toEqual([]);
    expect(await rowsAs(USER_B, `update clients set full_name = 'x' where id = '${clientId}' returning id`)).toEqual([]);
    expect(await rowsAs(USER_B, `delete from clients where id = '${clientId}' returning id`)).toEqual([]);
    expect(await rowsAs(USER_A, `select full_name from clients where id = '${clientId}'`)).toEqual([
      { full_name: "Teszt Péter" },
    ]);
  });

  it("cannot insert into another organization", async () => {
    const r = await asUser(USER_B, `insert into clients (organization_id, full_name) values ('${orgA}', 'x')`);
    expect(r.ok).toBe(false);
  });

  it("cannot reference another organization's client by id", async () => {
    const clientId = await createClientAsA();
    const r = await asUser(
      USER_B,
      `insert into interactions (organization_id, client_id, interaction_type) values ('${orgB}', '${clientId}', 'call')`,
    );
    expect(r.ok).toBe(false);
  });

  it("cannot move a record to another organization", async () => {
    const clientId = await createClientAsA();
    const r = await asUser(USER_A, `update clients set organization_id = '${orgB}' where id = '${clientId}'`);
    expect(r.ok).toBe(false);
  });

  it("cannot assign a record to a non-member or spoof created_by", async () => {
    const assign = await asUser(
      USER_A,
      `insert into clients (organization_id, full_name, assigned_to) values ('${orgA}', 'x', '${USER_B}')`,
    );
    expect(assign.ok).toBe(false);
    const spoof = await asUser(
      USER_A,
      `insert into clients (organization_id, full_name, created_by) values ('${orgA}', 'x', '${USER_B}')`,
    );
    expect(spoof.ok).toBe(false);
  });

  it("cannot read another user's profile or change own email", async () => {
    expect(await rowsAs(USER_B, `select id from profiles where id = '${USER_A}'`)).toEqual([]);
    expect((await asUser(USER_A, `update profiles set email = 'x@example.test' where id = '${USER_A}'`)).ok).toBe(false);
  });

  it("anonymous role has no table access", async () => {
    await db.exec("set role anon");
    try {
      await expect(db.query("select * from clients")).rejects.toThrow();
    } finally {
      await db.exec("reset role");
    }
  });
});

describe("workflow", () => {
  it("links an interaction and a follow-up task to a client", async () => {
    const clientId = await createClientAsA();
    const [interaction] = await rowsAs(
      USER_A,
      `insert into interactions (organization_id, client_id, interaction_type, summary)
       values ('${orgA}', '${clientId}', 'call', 'Hívás') returning id`,
    );
    const r = await asUser(
      USER_A,
      `insert into tasks (organization_id, client_id, interaction_id, title, due_at)
       values ('${orgA}', '${clientId}', '${interaction.id}', 'Visszahívni', now())`,
    );
    expect(r.ok).toBe(true);
  });

  it("owner can hard-delete; dependent interactions go with the client", async () => {
    const clientId = await createClientAsA();
    await rowsAs(
      USER_A,
      `insert into interactions (organization_id, client_id, interaction_type) values ('${orgA}', '${clientId}', 'note')`,
    );
    expect(await rowsAs(USER_A, `delete from clients where id = '${clientId}' returning id`)).toHaveLength(1);
    expect(await rowsAs(USER_A, `select id from interactions where client_id = '${clientId}'`)).toEqual([]);
  });

  it("search columns match without accents and by phone digits", async () => {
    await rowsAs(
      USER_A,
      `insert into clients (organization_id, full_name, phone, preferred_locations)
       values ('${orgA}', 'Kereső Péter', '+36 30 123 4567', '{"Budapest XI.", "Budaörs"}')`,
    );
    expect(await rowsAs(USER_A, `select full_name from clients where search_text like '%kereso peter%'`)).toEqual([
      { full_name: "Kereső Péter" },
    ]);
    expect(await rowsAs(USER_A, `select full_name from clients where phone_digits like '%301234567%'`)).toHaveLength(1);
    expect(await rowsAs(USER_A, `select full_name from clients where locations_text like '%budaors%'`)).toHaveLength(1);
  });

  it("property search matches title, address and reference without accents", async () => {
    await rowsAs(
      USER_A,
      `insert into properties (organization_id, title, reference_number, city, district, address)
       values ('${orgA}', 'Napfényes lakás', 'BP11-024', 'Budapest', 'XI. kerület', 'Örs vezér tere 5.')`,
    );
    for (const term of ["napfenyes", "ors vezer", "bp11-024", "xi. kerulet"]) {
      expect(await rowsAs(USER_A, `select title from properties where search_text like '%${term}%'`)).toHaveLength(1);
    }
    expect(await rowsAs(USER_B, `select title from properties where search_text like '%napfenyes%'`)).toEqual([]);
  });

  it("match decisions stay in their workspace and cannot point across workspaces", async () => {
    const clientId = await createClientAsA("Döntés Teszt");
    const [prop] = await rowsAs(USER_A, `insert into properties (organization_id, title) values ('${orgA}', 'Döntés lakás') returning id`);
    expect(
      (await asUser(USER_A, `insert into property_client_matches (organization_id, property_id, client_id, status) values ('${orgA}', '${prop.id}', '${clientId}', 'dismissed')`)).ok,
    ).toBe(true);
    expect(await rowsAs(USER_B, `select id from property_client_matches`)).toEqual([]);
    expect(
      (await asUser(USER_B, `insert into property_client_matches (organization_id, property_id, client_id, status) values ('${orgB}', '${prop.id}', '${clientId}', 'dismissed')`)).ok,
    ).toBe(false);
  });

  it("mailboxes and emails are visible only to the user who connected them", async () => {
    const [mb] = await rowsAs(
      USER_A,
      `insert into mailboxes (organization_id, provider, email_address, refresh_token_enc)
       values ('${orgA}', 'gmail', 'anna@example.test', 'ciphertext') returning id`,
    );
    const [mail] = await rowsAs(
      USER_A,
      `insert into emails (organization_id, mailbox_id, provider_message_id, direction, received_at, subject)
       values ('${orgA}', '${mb.id}', 'm1', 'incoming', now(), 'Érdeklődés') returning id`,
    );
    expect(await rowsAs(USER_B, `select id from mailboxes`)).toEqual([]);
    expect(await rowsAs(USER_B, `select id from emails where id = '${mail.id}'`)).toEqual([]);
    expect(await rowsAs(USER_B, `update emails set status = 'ignored' where id = '${mail.id}' returning id`)).toEqual([]);
    // Another user cannot attach their email to A's mailbox.
    const [mbB] = await rowsAs(
      USER_B,
      `insert into mailboxes (organization_id, provider, email_address, refresh_token_enc)
       values ('${orgB}', 'gmail', 'bela@example.test', 'ciphertext') returning id`,
    );
    expect(
      (await asUser(USER_B, `insert into emails (organization_id, mailbox_id, provider_message_id, direction, received_at) values ('${orgB}', '${mb.id}', 'x', 'incoming', now())`)).ok,
    ).toBe(false);
    expect(mbB.id).toBeDefined();
  });

  it("a shared listing shows only what the page needs, and only while the link is active", async () => {
    const [prop] = await rowsAs(
      USER_A,
      `insert into properties (organization_id, title, address, internal_notes, price) values ('${orgA}', 'Megosztott lakás', 'Titok utca 1.', 'belső megjegyzés', 50000000) returning id`,
    );
    const token = "TesztLinkToken_1234567890";
    const share = (who: string, org: string) =>
      asUser(who, `insert into property_shares (organization_id, property_id, token, contact_name) values ('${org}', '${prop.id}', '${token}', 'Anna') returning id`);
    // Another workspace can't create a link to A's listing.
    expect((await share(USER_B, orgB)).ok).toBe(false);
    expect((await share(USER_A, orgA)).ok).toBe(true);
    // Only one active link per listing.
    expect((await asUser(USER_A, `insert into property_shares (organization_id, property_id, token) values ('${orgA}', '${prop.id}', 'MasikLinkToken_12345678901')`)).ok).toBe(false);
    expect(await rowsAs(USER_B, `select id from property_shares`)).toEqual([]);

    const anon = async (sql: string) => {
      await db.exec("set role anon");
      try {
        return (await db.query<Record<string, unknown>>(sql)).rows;
      } finally {
        await db.exec("reset role");
      }
    };
    const page = (await anon(`select public.shared_listing('${token}') as page`))[0].page as Record<string, unknown>;
    expect(page.title).toBe("Megosztott lakás");
    expect(page.address).toBeNull(); // address hidden unless allowed
    expect(page).not.toHaveProperty("internal_notes");
    expect(page).not.toHaveProperty("owner_client_id");
    expect((await anon(`select public.shared_listing('nincs-ilyen-token-12345678') as page`))[0].page).toBeNull();
    // Anonymous visitors still can't read tables directly.
    await expect(anon(`select id from property_shares`)).rejects.toThrow();
    await expect(anon(`select title from properties`)).rejects.toThrow();
    // Views are counted; revoking ends access.
    expect((await rowsAs(USER_A, `select view_count from property_shares where token = '${token}'`))[0].view_count).toBe(1);
    await rowsAs(USER_A, `update property_shares set revoked_at = now() where token = '${token}' returning id`);
    expect((await anon(`select public.shared_listing('${token}') as page`))[0].page).toBeNull();
  });

  it("viewings stay in their workspace, and feedback is required to close one", async () => {
    const clientId = await createClientAsA("Megtekintő Mária");
    const [prop] = await rowsAs(USER_A, `insert into properties (organization_id, title) values ('${orgA}', 'Megtekintett lakás') returning id`);
    const book = (who: string, org: string) =>
      asUser(who, `insert into viewings (organization_id, client_id, property_id, starts_at) values ('${org}', '${clientId}', '${prop.id}', now() + interval '1 day') returning id`);
    // Another workspace can't book A's client and listing, nor see A's viewings.
    expect((await book(USER_B, orgB)).ok).toBe(false);
    const ok = await book(USER_A, orgA);
    expect(ok.ok).toBe(true);
    const [v] = await rowsAs(USER_A, `select id from viewings`);
    expect(await rowsAs(USER_B, `select id from viewings`)).toEqual([]);
    expect((await rowsAs(USER_B, `update viewings set status = 'cancelled' where id = '${v.id}' returning id`)).length).toBe(0);
    // Completed means feedback was given.
    expect((await asUser(USER_A, `update viewings set status = 'completed' where id = '${v.id}'`)).ok).toBe(false);
    expect((await asUser(USER_A, `update viewings set status = 'completed', interest = 'high', feedback_at = now() where id = '${v.id}'`)).ok).toBe(true);
    // No deleting: cancelled viewings stay on record (an error or zero rows, either way it stays).
    await asUser(USER_A, `delete from viewings where id = '${v.id}'`);
    expect(await rowsAs(USER_A, `select id from viewings where id = '${v.id}'`)).toHaveLength(1);
  });

  it("feedback is private to its author and can't be filed into another workspace", async () => {
    const send = (who: string, org: string, author = who) =>
      asUser(who, `insert into product_feedback (organization_id, user_id, kind, message, page) values ('${org}', '${author}', 'idea', 'Jó lenne…', '/dashboard')`);
    expect((await send(USER_A, orgA)).ok).toBe(true);
    // Not in someone else's workspace, nor in someone else's name.
    expect((await send(USER_B, orgA)).ok).toBe(false);
    expect((await send(USER_B, orgB, USER_A)).ok).toBe(false);
    expect(await rowsAs(USER_A, `select message from product_feedback`)).toHaveLength(1);
    expect(await rowsAs(USER_B, `select message from product_feedback`)).toEqual([]);
    // Sent feedback isn't edited or deleted from the app: whether the statement
    // errors or touches zero rows, the row stays as it was.
    await asUser(USER_A, `update product_feedback set message = 'x'`);
    await asUser(USER_A, `delete from product_feedback`);
    expect(await rowsAs(USER_A, `select message from product_feedback`)).toEqual([{ message: "Jó lenne…" }]);
  });

  it("property photos stay in their workspace and folder", async () => {
    const [prop] = await rowsAs(USER_A, `insert into properties (organization_id, title) values ('${orgA}', 'Fotós lakás') returning id`);
    const path = (org: string, file: string) => `${org}/${prop.id}/${file}`;
    const add = (who: string, org: string, p: string, cover = false) =>
      asUser(who, `insert into property_media (organization_id, property_id, kind, storage_path, mime_type, size_bytes, is_cover) values ('${org}', '${prop.id}', 'photo', '${p}', 'image/jpeg', 1000, ${cover})`);
    expect((await add(USER_A, orgA, path(orgA, "a.jpg"), true)).ok).toBe(true);
    // Only one cover per property.
    expect((await add(USER_A, orgA, path(orgA, "b.jpg"), true)).ok).toBe(false);
    // The file must be in this workspace's folder for this property.
    expect((await add(USER_A, orgA, path(orgB, "c.jpg"))).ok).toBe(false);
    expect((await add(USER_A, orgA, `${orgA}/other/d.jpg`)).ok).toBe(false);
    // Another workspace can't see, attach to or delete A's media.
    expect(await rowsAs(USER_B, `select id from property_media`)).toEqual([]);
    expect((await add(USER_B, orgB, path(orgB, "e.jpg"))).ok).toBe(false);
    expect(await rowsAs(USER_B, `delete from property_media returning id`)).toEqual([]);
    // Folder check used by storage: members of the first folder's workspace only.
    expect((await rowsAs(USER_A, `select private.is_member_of_folder('${path(orgA, "a.jpg")}') as ok`))[0].ok).toBe(true);
    expect((await rowsAs(USER_B, `select private.is_member_of_folder('${path(orgA, "a.jpg")}') as ok`))[0].ok).toBe(false);
    expect((await rowsAs(USER_A, `select private.is_member_of_folder('nem-uuid/x.jpg') as ok`))[0].ok).toBe(false);
  });

  it("a listing URL can be imported once per workspace", async () => {
    const url = "https://ingatlan.com/34567890";
    const insert = (who: string, org: string) => asUser(who, `insert into properties (organization_id, title, source_url) values ('${org}', 'Import', '${url}')`);
    expect((await insert(USER_A, orgA)).ok).toBe(true);
    expect((await insert(USER_A, orgA)).ok).toBe(false);
    // Another workspace may import the same listing; it can't see A's copy.
    expect((await insert(USER_B, orgB)).ok).toBe(true);
    expect(await rowsAs(USER_B, `select id from properties where organization_id = '${orgA}'`)).toEqual([]);
    expect((await asUser(USER_A, `insert into properties (organization_id, title, source_url) values ('${orgA}', 'x', 'javascript:alert(1)')`)).ok).toBe(false);
  });

  it("the Napló stays in its workspace and can't be forged or edited", async () => {
    const line = (org: string, user: string) => `insert into activity_log (organization_id, user_id, actor, summary) values ('${org}', '${user}', 'assistant', 'Feladatot vett fel')`;
    expect((await asUser(USER_A, line(orgA, USER_A))).ok).toBe(true);
    expect((await asUser(USER_B, line(orgA, USER_B))).ok).toBe(false);
    expect((await asUser(USER_B, line(orgB, USER_A))).ok).toBe(false);
    expect(await rowsAs(USER_B, `select id from activity_log`)).toEqual([]);
    expect(await rowsAs(USER_A, `select summary from activity_log`)).toEqual([{ summary: "Feladatot vett fel" }]);
    await asUser(USER_A, `update activity_log set summary = 'x'`);
    await asUser(USER_A, `delete from activity_log`);
    expect(await rowsAs(USER_A, `select summary from activity_log`)).toEqual([{ summary: "Feladatot vett fel" }]);
  });

  it("the Napló takes only same-site links, and automation lines only from the server", async () => {
    const line = (actor: string, href: string | null) =>
      asUser(USER_A, `insert into activity_log (organization_id, user_id, actor, summary, href) values ('${orgA}', '${USER_A}', '${actor}', 'Link teszt', ${href === null ? "null" : `'${href}'`})`);
    expect((await line("dictation", "/clients/1")).ok).toBe(true);
    expect((await line("assistant", "/")).ok).toBe(true);
    expect((await line("assistant", "//evil.example")).ok).toBe(false);
    expect((await line("assistant", "/\\evil.example")).ok).toBe(false);
    expect((await line("assistant", "https://evil.example")).ok).toBe(false);
    // A signed-in user can't pass their own line off as the automation's.
    expect((await line("automation", null)).ok).toBe(false);
  });

  it("visit times are private to their user and workspace", async () => {
    expect((await asUser(USER_A, `insert into user_visits (organization_id) values ('${orgA}')`)).ok).toBe(true);
    expect((await asUser(USER_B, `insert into user_visits (organization_id, user_id) values ('${orgB}', '${USER_A}')`)).ok).toBe(false);
    expect((await asUser(USER_B, `insert into user_visits (organization_id) values ('${orgA}')`)).ok).toBe(false);
    expect(await rowsAs(USER_B, `select user_id from user_visits`)).toEqual([]);
    expect(await rowsAs(USER_B, `update user_visits set last_seen_at = now() where user_id = '${USER_A}' returning user_id`)).toEqual([]);
  });

  it("anonymous visitors have no read access to listing photos in storage", async () => {
    const policies = await db.query<{ policyname: string }>(
      `select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects' and 'anon' = any (roles)`,
    );
    expect(policies.rows).toEqual([]);
  });

  it("rejects an inverted budget range", async () => {
    const r = await asUser(
      USER_A,
      `insert into clients (organization_id, full_name, budget_min, budget_max) values ('${orgA}', 'x', 90000000, 80000000)`,
    );
    expect(r.ok).toBe(false);
  });
});

// A second agent in A's workspace: what a plain member may do to colleagues' things.
describe("colleagues in one workspace", () => {
  const USER_C = "00000000-0000-0000-0000-00000000000c";

  beforeAll(async () => {
    await db.exec(`
      insert into auth.users (id, email) values ('${USER_C}', 'csaba@example.test');
      insert into organization_members (organization_id, user_id, role) values ('${orgA}', '${USER_C}', 'member');
      -- Supabase grants these on storage.objects; RLS then decides.
      grant usage on schema storage to authenticated;
      grant select, delete on storage.objects to authenticated;
    `);
  });

  const outbox = (who: string, sender: string, clientId: string, status = "queued") =>
    asUser(
      who,
      `insert into email_outbox (organization_id, user_id, client_id, event_key, to_email, subject, body, status)
       values ('${orgA}', '${sender}', '${clientId}', 'test:${Math.random()}', 'vevo@example.test', 'Tárgy', 'Szöveg', '${status}') returning id`,
    );

  it("a member can't queue mail from a colleague's mailbox", async () => {
    const clientId = await createClientAsA("Levél Lajos");
    expect((await outbox(USER_C, USER_A, clientId)).ok).toBe(false);
    expect((await outbox(USER_C, USER_C, clientId)).ok).toBe(true);
  });

  it("only the sender edits or approves a message; a manager may only cancel it", async () => {
    const clientId = await createClientAsA("Jóváhagyó Judit");
    const mine = await outbox(USER_A, USER_A, clientId, "awaiting_approval");
    if (!mine.ok) throw new Error(mine.error);
    const aId = mine.rows[0].id;
    // C can't rewrite or approve A's message.
    expect(await rowsAs(USER_C, `update email_outbox set body = 'x', status = 'queued' where id = '${aId}' returning id`)).toEqual([]);
    expect((await rowsAs(USER_A, `select body from email_outbox where id = '${aId}'`))[0].body).toBe("Szöveg");

    const theirs = await outbox(USER_C, USER_C, clientId, "awaiting_approval");
    if (!theirs.ok) throw new Error(theirs.error);
    const cId = theirs.rows[0].id;
    // A (owner) can't approve C's message to go from C's mailbox, but can cancel it.
    expect((await asUser(USER_A, `update email_outbox set status = 'queued' where id = '${cId}'`)).ok).toBe(false);
    expect(await rowsAs(USER_A, `update email_outbox set status = 'cancelled' where id = '${cId}' returning id`)).toHaveLength(1);
  });

  it("a member deletes only their own files in the documents bucket", async () => {
    const path = (f: string) => `${orgA}/office/${f}`;
    await db.exec(`
      insert into storage.objects (bucket_id, name, owner) values
        ('documents', '${path("anna.pdf")}', '${USER_A}'),
        ('documents', '${path("csaba.pdf")}', '${USER_C}');
    `);
    expect(await rowsAs(USER_C, `delete from storage.objects where name = '${path("anna.pdf")}' returning id`)).toEqual([]);
    expect(await rowsAs(USER_C, `delete from storage.objects where name = '${path("csaba.pdf")}' returning id`)).toHaveLength(1);
    // Another workspace can't, a manager can.
    expect(await rowsAs(USER_B, `delete from storage.objects where name = '${path("anna.pdf")}' returning id`)).toEqual([]);
    await db.exec(`insert into storage.objects (bucket_id, name, owner) values ('documents', '${path("c2.pdf")}', '${USER_C}')`);
    expect(await rowsAs(USER_A, `delete from storage.objects where name = '${path("c2.pdf")}' returning id`)).toHaveLength(1);
  });

  it("a booking link stops when its agent leaves, and managers can see it", async () => {
    const token = "FoglalasiLinkToken_12345";
    expect((await asUser(USER_C, `insert into booking_links (organization_id, token) values ('${orgA}', '${token}')`)).ok).toBe(true);
    expect(await rowsAs(USER_A, `select user_id from booking_links where token = '${token}'`)).toEqual([{ user_id: USER_C }]);
    expect(await rowsAs(USER_B, `select id from booking_links where token = '${token}'`)).toEqual([]);

    await db.exec(`delete from organization_members where organization_id = '${orgA}' and user_id = '${USER_C}'`);
    expect(await rowsAs(USER_A, `select active from booking_links where token = '${token}'`)).toEqual([{ active: false }]);
    // The former agent can't switch it back on.
    expect(await rowsAs(USER_C, `update booking_links set active = true where token = '${token}' returning id`)).toEqual([]);
    await db.exec("set role anon");
    try {
      expect((await db.query<{ page: unknown }>(`select public.booking_page('${token}') as page`)).rows[0].page).toBeNull();
    } finally {
      await db.exec("reset role");
    }
  });
});

// Fixes from the December review: deletes, same-workspace references,
// erasure rules, invitations and grants.
describe("review hardening", () => {
  const USER_E = "00000000-0000-0000-0000-00000000000e";
  const errorOf = (r: Result) => (r.ok ? "" : r.error);

  beforeAll(async () => {
    await db.exec(`
      insert into auth.users (id, email) values ('${USER_E}', 'emese@example.test');
      insert into organization_members (organization_id, user_id, role) values ('${orgA}', '${USER_E}', 'member');
    `);
  });

  it("a member removes only what they added inside a record; managers remove anything", async () => {
    const clients = [await createClientAsA("Törlő Teréz"), await createClientAsA("Törlő Tódor"), await createClientAsA("Törlő Tilda")];
    const [prop] = await rowsAs(USER_A, `insert into properties (organization_id, title) values ('${orgA}', 'Törlés lakás') returning id`);
    const [deal] = await rowsAs(
      USER_A,
      `insert into deals (organization_id, property_id, buyer_client_id) values ('${orgA}', '${prop.id}', '${clients[0]}') returning id`,
    );
    const [doc] = await rowsAs(
      USER_A,
      `insert into office_documents (organization_id, title, storage_path, file_name) values ('${orgA}', 'Kapcsolt fájl', '${orgA}/office/link-test.pdf', 'link-test.pdf') returning id`,
    );
    const cases: Record<string, (i: number) => string> = {
      deal_offers: (i) => `insert into deal_offers (organization_id, deal_id, amount, made_by) values ('${orgA}', '${deal.id}', ${1000 + i}, 'buyer')`,
      deal_parties: (i) => `insert into deal_parties (organization_id, deal_id, role, name) values ('${orgA}', '${deal.id}', 'lawyer', 'Ügyvéd ${i}')`,
      contract_drafts: (i) => `insert into contract_drafts (organization_id, kind, title, deal_id) values ('${orgA}', 'adasveteli', 'Szerződés ${i}', '${deal.id}')`,
      property_client_matches: (i) =>
        `insert into property_client_matches (organization_id, property_id, client_id, status) values ('${orgA}', '${prop.id}', '${clients[i]}', 'dismissed')`,
      office_document_links: (i) =>
        `insert into office_document_links (organization_id, document_id, record_kind, record_id) values ('${orgA}', '${doc.id}', 'client', '${clients[i]}')`,
      property_documents: (i) =>
        `insert into property_documents (organization_id, property_id, kind, storage_path, file_name) values ('${orgA}', '${prop.id}', 'other', '${orgA}/del-${i}.pdf', 'del-${i}.pdf')`,
    };
    const add = async (who: string, sql: string) => (await rowsAs(who, `${sql} returning id`))[0].id as string;
    for (const [table, insert] of Object.entries(cases)) {
      const anna = await add(USER_A, insert(0));
      const own = await add(USER_E, insert(1));
      const other = await add(USER_E, insert(2));
      // E can't remove A's row, can remove their own; the owner removes E's.
      expect(await rowsAs(USER_E, `delete from ${table} where id = '${anna}' returning id`), table).toEqual([]);
      expect(await rowsAs(USER_A, `select id from ${table} where id = '${anna}'`), table).toHaveLength(1);
      expect(await rowsAs(USER_E, `delete from ${table} where id = '${own}' returning id`), table).toHaveLength(1);
      expect(await rowsAs(USER_A, `delete from ${table} where id = '${other}' returning id`), table).toHaveLength(1);
    }

    // Checklist marks are shared: any member clears one.
    const [mark] = await rowsAs(
      USER_A,
      `insert into property_documents (organization_id, property_id, kind, mark) values ('${orgA}', '${prop.id}', 'floor_plan', 'requested') returning id`,
    );
    expect(await rowsAs(USER_E, `delete from property_documents where id = '${mark.id}' returning id`)).toHaveLength(1);

    // Seller reports are removed by managers only, even by their author.
    const [report] = await rowsAs(
      USER_E,
      `insert into seller_reports (organization_id, property_id, period_start, period_end, subject, body)
       values ('${orgA}', '${prop.id}', current_date - 7, current_date, 'Heti riport', 'Szöveg') returning id`,
    );
    expect(await rowsAs(USER_E, `delete from seller_reports where id = '${report.id}' returning id`)).toEqual([]);
    expect(await rowsAs(USER_A, `delete from seller_reports where id = '${report.id}' returning id`)).toHaveLength(1);
  });

  it("records can't point at another workspace's rows", async () => {
    const clientId = await createClientAsA("Idegen Ida");
    // B can't draft a contract or queue mail about A's client from B's workspace.
    expect(
      (await asUser(USER_B, `insert into contract_drafts (organization_id, kind, title, client_id) values ('${orgB}', 'megtekintesi', 'x', '${clientId}')`)).ok,
    ).toBe(false);
    expect(
      (
        await asUser(
          USER_B,
          `insert into email_outbox (organization_id, user_id, client_id, event_key, to_email, subject, body)
           values ('${orgB}', '${USER_B}', '${clientId}', 'idegen', 'vevo@example.test', 'Tárgy', 'Szöveg')`,
        )
      ).ok,
    ).toBe(false);
    // Nor link B's own file to A's client, or put it in A's folder.
    const [doc] = await rowsAs(
      USER_B,
      `insert into office_documents (organization_id, title, storage_path, file_name) values ('${orgB}', 'B fájl', '${orgB}/office/b.pdf', 'b.pdf') returning id`,
    );
    const link = (recordId: string) =>
      asUser(USER_B, `insert into office_document_links (organization_id, document_id, record_kind, record_id) values ('${orgB}', '${doc.id}', 'client', '${recordId}')`);
    expect(errorOf(await link(clientId))).toMatch(/record_not_in_workspace/);
    const [folderA] = await rowsAs(USER_A, `select id from office_document_folders limit 1`);
    expect((await asUser(USER_B, `update office_documents set folder_id = '${folderA.id}' where id = '${doc.id}'`)).ok).toBe(false);
    // In B's own workspace the same works.
    const [clientB] = await rowsAs(USER_B, `insert into clients (organization_id, full_name) values ('${orgB}', 'Saját Sára') returning id`);
    expect((await link(clientB.id as string)).ok).toBe(true);
  });

  it("erasing a client needs a manager, an archived client and the AML years to be over", async () => {
    const clientId = await createClientAsA("Törlendő Tamás");
    const erase = (who: string) => asUser(who, `select public.erase_client('${clientId}') as r`);
    expect(errorOf(await erase(USER_E))).toMatch(/client_not_found/);
    expect(errorOf(await erase(USER_A))).toMatch(/client_not_archived/);
    await rowsAs(USER_A, `update clients set archived_at = now() where id = '${clientId}' returning id`);

    // Identified today: kept for 8 years.
    await rowsAs(
      USER_A,
      `insert into client_identifications (organization_id, client_id, kind, data_enc) values ('${orgA}', '${clientId}', 'person', 'titkos') returning id`,
    );
    expect(errorOf(await erase(USER_A))).toMatch(/client_retained_until/);

    // Identified 9 years ago, but a deal since then keeps them too.
    await rowsAs(USER_A, `update client_identifications set verified_on = (current_date - interval '9 years')::date where client_id = '${clientId}' returning id`);
    const [prop] = await rowsAs(USER_A, `insert into properties (organization_id, title) values ('${orgA}', 'Törlendő lakás') returning id`);
    const [deal] = await rowsAs(
      USER_A,
      `insert into deals (organization_id, property_id, seller_client_id) values ('${orgA}', '${prop.id}', '${clientId}') returning id`,
    );
    expect(errorOf(await erase(USER_A))).toMatch(/client_retained_until/);

    await rowsAs(USER_A, `delete from deals where id = '${deal.id}' returning id`);
    expect((await erase(USER_A)).ok).toBe(true);
    expect(await rowsAs(USER_A, `select id from clients where id = '${clientId}'`)).toEqual([]);
  });

  it("an invitation is accepted only from a confirmed address", async () => {
    const USER_D = "00000000-0000-0000-0000-00000000000d";
    await db.exec(`insert into auth.users (id, email) values ('${USER_D}', 'dora@example.test')`);
    const hash = "d".repeat(64);
    await rowsAs(USER_A, `insert into organization_invitations (organization_id, email, token_hash) values ('${orgA}', 'dora@example.test', '${hash}') returning id`);
    const accept = () => asUser(USER_D, `select public.accept_invitation('${hash}') as org`);

    expect(errorOf(await accept())).toMatch(/invite_email_unconfirmed/);
    expect(await rowsAs(USER_A, `select user_id from organization_members where user_id = '${USER_D}'`)).toEqual([]);

    await db.exec(`update auth.users set email_confirmed_at = now() where id = '${USER_D}'`);
    const joined = await accept();
    expect(joined.ok && joined.rows).toEqual([{ org: orgA }]);
  });

  it("tables and functions keep only the grants they need", async () => {
    const holds = async (check: string) => (await db.query<{ ok: boolean }>(`select ${check} as ok`)).rows[0].ok;
    for (const table of ["product_feedback", "activity_log", "organization_invitations", "plans"]) {
      for (const role of ["anon", "authenticated"]) {
        for (const privilege of ["DELETE", "TRUNCATE"]) {
          expect(await holds(`has_table_privilege('${role}', 'public.${table}', '${privilege}')`), `${role} ${privilege} ${table}`).toBe(false);
        }
      }
    }
    expect(await holds(`has_function_privilege('anon', 'public.redeem_signup_code(uuid, text)', 'EXECUTE')`)).toBe(false);
    expect(await holds(`has_function_privilege('anon', 'public.accept_invitation(text)', 'EXECUTE')`)).toBe(false);
  });
});

// Saved assistant conversations (private to their agent) and merging two clients.
describe("assistant history and client merge", () => {
  const OWNER = "00000000-0000-0000-0000-0000000a5a01";
  const MEMBER = "00000000-0000-0000-0000-0000000a5a02";
  const OUTSIDER = "00000000-0000-0000-0000-0000000a5a03";
  let org: string;
  const errorOf = (r: Result) => (r.ok ? "" : r.error);
  const one = async (who: string, sql: string) => (await rowsAs(who, `${sql} returning id`))[0].id as string;

  beforeAll(async () => {
    await db.exec(`
      insert into auth.users (id, email) values
        ('${OWNER}', 'olga@example.test'), ('${MEMBER}', 'mate@example.test'), ('${OUTSIDER}', 'oszkar@example.test');
    `);
    org = (await rowsAs(OWNER, "select id from organizations"))[0].id as string;
    await db.exec(`insert into organization_members (organization_id, user_id, role) values ('${org}', '${MEMBER}', 'member')`);
  });

  it("a conversation and its messages are seen only by the agent who had it", async () => {
    const conv = await one(OWNER, `insert into assistant_conversations (organization_id, title) values ('${org}', 'Kiket hívjak ma?')`);
    await db.exec(`update assistant_conversations set updated_at = now() - interval '1 day' where id = '${conv}'`);
    expect(
      (await asUser(OWNER, `insert into assistant_messages (conversation_id, organization_id, role, content) values ('${conv}', '${org}', 'user', 'Kiket hívjak ma?'), ('${conv}', '${org}', 'assistant', 'Kiss Annát.')`)).ok,
    ).toBe(true);
    expect(await rowsAs(OWNER, `select role from assistant_messages where conversation_id = '${conv}' order by seq`)).toEqual([{ role: "user" }, { role: "assistant" }]);
    // A new message moves the conversation to the top.
    expect(await rowsAs(OWNER, `select updated_at > now() - interval '1 minute' as fresh from assistant_conversations where id = '${conv}'`)).toEqual([{ fresh: true }]);

    // A colleague in the same workspace, or anyone else, sees nothing and can't write into it.
    for (const who of [MEMBER, OUTSIDER]) {
      expect(await rowsAs(who, `select id from assistant_conversations where id = '${conv}'`)).toEqual([]);
      expect(await rowsAs(who, `select id from assistant_messages where conversation_id = '${conv}'`)).toEqual([]);
      expect(await rowsAs(who, `delete from assistant_conversations where id = '${conv}' returning id`)).toEqual([]);
    }
    expect((await asUser(MEMBER, `insert into assistant_messages (conversation_id, organization_id, role, content) values ('${conv}', '${org}', 'user', 'x')`)).ok).toBe(false);
    // Nor start one in someone else's name, or in a workspace they aren't in.
    expect((await asUser(MEMBER, `insert into assistant_conversations (organization_id, user_id, title) values ('${org}', '${OWNER}', 'x')`)).ok).toBe(false);
    expect((await asUser(OUTSIDER, `insert into assistant_conversations (organization_id, title) values ('${org}', 'x')`)).ok).toBe(false);
    // Messages are never edited; deleting the conversation removes them.
    expect((await asUser(OWNER, `update assistant_messages set content = 'más' where conversation_id = '${conv}'`)).ok).toBe(false);
    expect(await rowsAs(OWNER, `delete from assistant_conversations where id = '${conv}' returning id`)).toHaveLength(1);
    expect((await db.query(`select id from assistant_messages where conversation_id = '${conv}'`)).rows).toEqual([]);
  });

  it("history tables can't be truncated or read anonymously", async () => {
    const holds = async (check: string) => (await db.query<{ ok: boolean }>(`select ${check} as ok`)).rows[0].ok;
    for (const table of ["assistant_conversations", "assistant_messages"]) {
      expect(await holds(`has_table_privilege('anon', 'public.${table}', 'SELECT')`), table).toBe(false);
      expect(await holds(`has_table_privilege('authenticated', 'public.${table}', 'TRUNCATE')`), table).toBe(false);
    }
  });

  it("merging moves every reference to the kept client, then deletes the other", async () => {
    const keep = await one(OWNER, `insert into clients (organization_id, full_name, notes, preferred_locations) values ('${org}', 'Kovács Kata', 'Gyorsan dönt.', '{XI.}')`);
    const drop = await one(
      OWNER,
      `insert into clients (organization_id, full_name, email, notes, preferred_locations) values ('${org}', 'Kovács Katalin', 'kata@example.test', 'Kutyája van.', '{XI.,XII.}')`,
    );
    const prop = await one(OWNER, `insert into properties (organization_id, title, owner_client_id) values ('${org}', 'Összevonás lakás', '${drop}')`);
    await one(OWNER, `insert into interactions (organization_id, client_id, interaction_type, summary) values ('${org}', '${drop}', 'call', 'Hívás')`);
    await one(OWNER, `insert into tasks (organization_id, client_id, title) values ('${org}', '${drop}', 'Visszahívni')`);
    // The same listing linked to both: one row stays.
    await one(OWNER, `insert into property_clients (organization_id, property_id, client_id) values ('${org}', '${prop}', '${keep}')`);
    await one(OWNER, `insert into property_clients (organization_id, property_id, client_id) values ('${org}', '${prop}', '${drop}')`);
    const deal = await one(OWNER, `insert into deals (organization_id, property_id, buyer_client_id) values ('${org}', '${prop}', '${drop}')`);
    const doc = await one(OWNER, `insert into office_documents (organization_id, title, storage_path, file_name) values ('${org}', 'Megbízás', '${org}/office/merge.pdf', 'merge.pdf')`);
    for (const c of [keep, drop]) {
      await one(OWNER, `insert into office_document_links (organization_id, document_id, record_kind, record_id) values ('${org}', '${doc}', 'client', '${c}')`);
    }
    await db.exec(`insert into activity_log (organization_id, user_id, actor, summary, href) values ('${org}', '${OWNER}', 'assistant', 'Jegyzet', '/clients/${drop}?tab=x')`);

    const merge = (who: string, a = keep, b = drop) => asUser(who, `select public.merge_clients('${a}', '${b}') as kept`);
    expect(errorOf(await merge(MEMBER))).toMatch(/merge_not_allowed/);
    expect(errorOf(await merge(OUTSIDER))).toMatch(/client_not_found/);
    expect(errorOf(await merge(OWNER, keep, keep))).toMatch(/merge_same_client/);

    const done = await merge(OWNER);
    expect(done.ok && done.rows).toEqual([{ kept: keep }]);
    expect(await rowsAs(OWNER, `select id from clients where id = '${drop}'`)).toEqual([]);
    expect(await rowsAs(OWNER, `select email, notes, preferred_locations from clients where id = '${keep}'`)).toEqual([
      { email: "kata@example.test", notes: "Gyorsan dönt.\n\nKutyája van.", preferred_locations: ["XI.", "XII."] },
    ]);
    expect(await rowsAs(OWNER, `select owner_client_id from properties where id = '${prop}'`)).toEqual([{ owner_client_id: keep }]);
    expect(await rowsAs(OWNER, `select buyer_client_id from deals where id = '${deal}'`)).toEqual([{ buyer_client_id: keep }]);
    expect(await rowsAs(OWNER, `select title from tasks where client_id = '${keep}'`)).toEqual([{ title: "Visszahívni" }]);
    expect(await rowsAs(OWNER, `select interaction_type from interactions where client_id = '${keep}' order by interaction_type`)).toEqual([
      { interaction_type: "call" },
      { interaction_type: "note" },
    ]);
    expect(await rowsAs(OWNER, `select id from property_clients where client_id = '${keep}'`)).toHaveLength(1);
    expect(await rowsAs(OWNER, `select id from office_document_links where record_id = '${keep}'`)).toHaveLength(1);
    expect(await rowsAs(OWNER, `select href from activity_log where summary = 'Jegyzet' and organization_id = '${org}'`)).toEqual([{ href: `/clients/${keep}?tab=x` }]);
  });

  it("refuses a merge that would make one client both buyer and seller", async () => {
    const buyer = await one(OWNER, `insert into clients (organization_id, full_name) values ('${org}', 'Vevő Vilma')`);
    const seller = await one(OWNER, `insert into clients (organization_id, full_name) values ('${org}', 'Eladó Elek')`);
    const prop = await one(OWNER, `insert into properties (organization_id, title) values ('${org}', 'Ütköző lakás')`);
    await one(OWNER, `insert into deals (organization_id, property_id, buyer_client_id, seller_client_id) values ('${org}', '${prop}', '${buyer}', '${seller}')`);
    expect(errorOf(await asUser(OWNER, `select public.merge_clients('${buyer}', '${seller}')`))).toMatch(/merge_same_deal_party/);
    expect(await rowsAs(OWNER, `select id from clients where id in ('${buyer}', '${seller}')`)).toHaveLength(2);
  });

  it("merge_clients is not callable anonymously", async () => {
    const holds = (await db.query<{ ok: boolean }>(`select has_function_privilege('anon', 'public.merge_clients(uuid, uuid)', 'EXECUTE') as ok`)).rows[0].ok;
    expect(holds).toBe(false);
  });
});
