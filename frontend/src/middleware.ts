import { NextRequest, NextResponse } from "next/server";

const AUTH_COOKIE_NAME = "mitra_token";
const GUEST_ONLY_PATHS = ["/login", "/register"];
const BACKEND_URL = (process.env.BACKEND_URL || "http://localhost:8000").replace(/\/+$/, "");

function hasPlausibleJwtShape(token: string): boolean {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const payload = JSON.parse(atob(padded)) as { exp?: number };
    if (typeof payload.exp === "number" && payload.exp * 1000 <= Date.now()) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function verifySessionWithBackend(token: string): Promise<boolean> {
  if (!hasPlausibleJwtShape(token)) {
    return false;
  }
  try {
    const res = await fetch(`${BACKEND_URL}/api/v1/auth/me`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function middleware(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const rawToken = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const token = rawToken ? decodeURIComponent(rawToken) : null;
  const hasValidSession = token ? await verifySessionWithBackend(token) : false;

  if (pathname === "/") {
    if (hasValidSession) {
      return NextResponse.redirect(new URL("/pos", request.url));
    }
    const response = NextResponse.next();
    if (rawToken) {
      response.cookies.delete(AUTH_COOKIE_NAME);
    }
    return response;
  }

  if (pathname.startsWith("/pos") || pathname.startsWith("/admin")) {
    if (!hasValidSession) {
      const response = NextResponse.redirect(new URL("/login", request.url));
      if (rawToken) {
        response.cookies.delete(AUTH_COOKIE_NAME);
      }
      return response;
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/kds/") && pathname !== "/kds") {
    const kdsToken = searchParams.get("kds_token")?.trim();
    if (!hasValidSession && !kdsToken) {
      const response = NextResponse.redirect(new URL("/login", request.url));
      if (rawToken) {
        response.cookies.delete(AUTH_COOKIE_NAME);
      }
      return response;
    }
    return NextResponse.next();
  }

  const isGuestOnly = GUEST_ONLY_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );

  if (!isGuestOnly || !rawToken) {
    return NextResponse.next();
  }

  if (hasValidSession) {
    return NextResponse.redirect(new URL("/pos", request.url));
  }

  const response = NextResponse.next();
  response.cookies.delete(AUTH_COOKIE_NAME);
  return response;
}

export const config = {
  matcher: ["/", "/login", "/register", "/pos/:path*", "/admin/:path*", "/kds/:path*"],
};
