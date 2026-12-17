import { NextResponse } from "next/server";
import { getCurrentUser, handleRouteError } from "@/lib/auth/session";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }
    return NextResponse.json({ user });
  } catch (error) {
    return handleRouteError(error, "auth/me");
  }
}
