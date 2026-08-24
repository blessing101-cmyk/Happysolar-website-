// HAPPYSOLAR CRM API — backed by Netlify Blobs (real, persistent, cross-visitor storage).
//
// This only runs when Netlify builds the site from a linked Git repository
// (Netlify Drop / drag-and-drop deploy does NOT bundle Functions).
//
// Routes (all under /api/leads):
//   POST   /api/leads            create a lead (public — called by the site's Quick Check wizard)
//   GET    /api/leads            list all leads (requires x-admin-key header)
//   PATCH  /api/leads?id=L0001   update status/notes/cost fields on one lead (requires x-admin-key header)
//
// Auth model: a single shared admin key stored server-side as the ADMIN_KEY
// environment variable (Site settings -> Environment variables in Netlify) —
// never shipped in client JS. This is NOT full role-based access control
// (Super Admin/Sales/Engineer/Accounting) — that needs real user accounts,
// which is a larger project once this basic backend is confirmed working.

import type { Context, Config } from "@netlify/functions";
import { getStore } from "@netlify/blobs";

const STORE_NAME = "happysolar-leads";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function isAdmin(req: Request): boolean {
  const key = req.headers.get("x-admin-key") || "";
  const expected = Netlify.env.get("ADMIN_KEY") || "";
  return expected.length > 0 && key === expected;
}

export default async (req: Request, context: Context) => {
  const store = getStore({ name: STORE_NAME, consistency: "strong" });
  const url = new URL(req.url);

  try {
    if (req.method === "POST") {
      const body = await req.json();
      const now = new Date();
      const year = now.getFullYear();
      const { blobs } = await store.list();
      const seq = (blobs?.length || 0) + 1;
      const id = `HS-${year}-${String(seq).padStart(6, "0")}`;

      const lead = {
        id,
        status: "NEW",
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        name: body.name || "",
        phone: body.phone || "",
        email: body.email || "",
        lineId: body.lineId || "",
        message: body.message || "",
        province: body.province || "",
        district: body.district || "",
        placeType: body.placeType || "",
        monthlyBill: body.monthlyBill ?? null,
        recommendedKw: body.recommendedKw ?? null,
        packageTier: body.packageTier || "",
        estimatedPrice: body.estimatedPrice ?? null,
        monthlySaving: body.monthlySaving ?? null,
        score: body.score ?? null,
        leadTemperature: body.leadTemperature || "",
        source: body.source || "website",
        language: body.language || "th",
        notes: "",
        costs: { equipment: 0, labor: 0, transport: 0, installation: 0, commission: 0, marketing: 0, other: 0 },
        sellingPrice: body.estimatedPrice ?? 0,
      };

      await store.setJSON(id, lead);
      return json({ ok: true, lead: { id: lead.id, status: lead.status } }, 201);
    }

    if (req.method === "GET") {
      if (!isAdmin(req)) return json({ error: "unauthorized" }, 401);
      const { blobs } = await store.list();
      const leads = await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })));
      leads.sort((a: any, b: any) => (a?.createdAt < b?.createdAt ? 1 : -1));
      return json({ ok: true, leads });
    }

    if (req.method === "PATCH") {
      if (!isAdmin(req)) return json({ error: "unauthorized" }, 401);
      const id = url.searchParams.get("id");
      if (!id) return json({ error: "missing id" }, 400);
      const existing = await store.get(id, { type: "json" });
      if (!existing) return json({ error: "not found" }, 404);

      const patch = await req.json();
      const allowed = ["status", "notes", "costs", "sellingPrice"];
      const updated = { ...existing };
      for (const k of allowed) {
        if (patch[k] !== undefined) updated[k] = patch[k];
      }
      updated.updatedAt = new Date().toISOString();
      await store.setJSON(id, updated);
      return json({ ok: true, lead: updated });
    }

    return json({ error: "method not allowed" }, 405);
  } catch (err) {
    console.error("leads function error", err);
    return json({ error: "server error" }, 500);
  }
};

export const config: Config = {
  path: "/api/leads",
};
