import { getSession } from "@/lib/auth";
import { ClipError, startPosterUpload } from "@/lib/clips.server";

type Context = { params: Promise<{ solveId: string }> };

/** Start saving the clip's still picture: `{ bytes }` gives a URL to PUT the JPEG to. */
export async function POST(request: Request, { params }: Context) {
  const session = await getSession();
  if (!session) return Response.json({ error: "Sign in first" }, { status: 401 });
  const { solveId } = await params;
  try {
    const body = await request.json().catch(() => ({}));
    return Response.json(await startPosterUpload(session.user.id, solveId, body ?? {}));
  } catch (e) {
    if (e instanceof ClipError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
