import { listLogsInRange } from "@/lib/queries/work-logs";
import { reportCsv, reportFilename, reportMarkdown, reportRequestSchema } from "@/lib/reports";
import { getSession } from "@/lib/session";

const CONTENT_TYPES = { md: "text/markdown; charset=utf-8", csv: "text/csv; charset=utf-8" } as const;

/** Downloads the signed-in user's entries for a range of days as Markdown or CSV. */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return Response.json({ error: "Sign in to download a report." }, { status: 401 });

  const parsed = reportRequestSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Pick the days to download." }, { status: 400 });
  }

  const { from, to, format } = parsed.data;
  const entries = await listLogsInRange(session.user.id, from, to);
  return new Response(format === "csv" ? reportCsv(entries) : reportMarkdown(from, to, entries), {
    headers: {
      "content-type": CONTENT_TYPES[format],
      "content-disposition": `attachment; filename="${reportFilename(parsed.data)}"`,
      "cache-control": "no-store",
    },
  });
}
