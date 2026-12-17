import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getEnv } from "@/lib/env";
import { destroyLocalSession, getCurrentUser, handleRouteError } from "@/lib/auth/session";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const allSessions = Boolean(body?.allSessions);
    const env = getEnv();

    if (env.AUTH_PROVIDER === "supabase") {
      const cookieStore = await cookies();
      const response = NextResponse.json({ ok: true });
      const supabase = createServerClient(
        env.NEXT_PUBLIC_SUPABASE_URL!,
        env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
          cookies: {
            getAll: () => cookieStore.getAll(),
            setAll: (cookiesToSet) => {
              cookiesToSet.forEach(({ name, value, options }) =>
                response.cookies.set(name, value, options)
              );
            },
          },
        }
      );
      await supabase.auth.signOut({ scope: allSessions ? "global" : "local" });
      response.headers.set("Clear-Site-Data", '"cookies", "storage"');
      return response;
    }

    await destroyLocalSession(allSessions);
    const res = NextResponse.json({ ok: true });
    res.headers.set("Clear-Site-Data", '"cookies", "storage"');
    return res;
  } catch (error) {
    return handleRouteError(error, "auth/logout");
  }
}

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ authenticated: false }, { status: 401 });
    }
    return NextResponse.json({ authenticated: true, user });
  } catch (error) {
    return handleRouteError(error, "auth/me");
  }
}
