import { auth } from "@/auth";
import { portalDb } from "@/lib/portal-db";
import { isAdmin } from "@/lib/engagement";

export const dynamic = "force-dynamic";

/**
 * A CSV of everyone with an account, for the owner to mail from.
 *
 * Downloaded rather than displayed, and never returned to anything but a
 * signed-in admin. This is other people's personal data: it belongs in the
 * owner's hands, not pasted into a chat, a log or a screenshot.
 *
 * `optedOut` is the column that matters for compliance. Anyone who has asked
 * not to be contacted is still listed, flagged, so a count never silently
 * changes under you, and the export will not quietly drop someone you are
 * entitled to email for service reasons such as a receipt or an outage.
 */
export async function GET() {
  const session = await auth();
  const email = session?.user?.email ?? null;
  if (!email || !isAdmin(email)) return new Response("Not found", { status: 404 });

  const db = await portalDb();
  const result = await db.query(
    `SELECT p.email,
            to_char(MIN(p.created_at), 'YYYY-MM-DD')        AS joined,
            COALESCE(e.plan, 'free')                        AS plan,
            COALESCE(MAX(e.amount_cents), 0)                AS paid_cents,
            to_char(MAX(e.expires_at), 'YYYY-MM-DD')        AS expires,
            COALESCE(SUM(d.answered), 0)                    AS answered,
            to_char(MAX(d.day), 'YYYY-MM-DD')               AS last_active,
            COALESCE(p.marketing_opt_out, false)            AS opted_out
       FROM vitalis_profiles p
       LEFT JOIN vitalis_entitlements e ON e.email = p.email
       LEFT JOIN vitalis_days d         ON d.email = p.email
   GROUP BY p.email, e.plan, p.marketing_opt_out
   ORDER BY MIN(p.created_at) DESC NULLS LAST`,
  );

  const header = "email,joined,plan,paid_cents,expires,questions_answered,last_active,opted_out";
  const cell = (value: unknown) => {
    const text = value === null || value === undefined ? "" : String(value);
    // A leading =, +, - or @ is read as a formula by Excel and Sheets.
    const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const body = result.rows.map(row => [
    row.email, row.joined, row.plan, row.paid_cents, row.expires, row.answered, row.last_active, row.opted_out,
  ].map(cell).join(",")).join("\n");

  return new Response(`${header}\n${body}\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="vitalis-students-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
