import { NextResponse, type NextRequest } from "next/server";
import { engine } from "@/lib/engine";
import { errorMessage } from "@/lib/format";

/**
 * `providerId` is the identity provider's Provider Account id: providers
 * are Connections now (ADR-0010). The path shape is unchanged so redirect
 * URIs already configured at a vendor keep working.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ providerId: string }> },
): Promise<NextResponse> {
  const { providerId } = await params;
  const eng = await engine();
  const redirectUri = new URL(
    `/api/auth/oidc/${providerId}/callback`,
    request.nextUrl.origin,
  ).toString();
  try {
    const { authorizationUrl } = await eng.auth.federated.beginLogin(
      providerId,
      redirectUri,
    );
    return NextResponse.redirect(authorizationUrl);
  } catch (error) {
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(errorMessage(error))}`, request.nextUrl.origin),
    );
  }
}
