import { NextResponse, type NextRequest } from "next/server";
import { engine } from "@/lib/engine";
import { SESSION_COOKIE } from "@/lib/session";
import { errorMessage } from "@/lib/format";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const eng = await engine();
  const state = request.nextUrl.searchParams.get("state") ?? "";
  const code = request.nextUrl.searchParams.get("code") ?? "";
  try {
    const { token } = await eng.auth.completeOidcLogin(state, code);
    const response = NextResponse.redirect(new URL("/", request.nextUrl.origin));
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: process.env.NODE_ENV === "production",
      maxAge: 12 * 60 * 60,
    });
    return response;
  } catch (error) {
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(errorMessage(error))}`, request.nextUrl.origin),
    );
  }
}
