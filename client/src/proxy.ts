import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";

const PUBLIC_PATHS = new Set(["/", "/signin", "/terms", "/privacy", "/tips", "/support"]);

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const isPublic =
    PUBLIC_PATHS.has(pathname) ||
    // Shows who sent the invite before asking for a sign-in
    pathname.startsWith("/join/") ||
    // Every API route checks its caller itself and answers 401 rather than redirecting
    pathname.startsWith("/api/");

  if (!req.auth && !isPublic) {
    // The iOS app opens this page in a browser sheet that may not be signed in yet
    if (pathname === "/app/connect") {
      const signIn = new URL("/signin", req.url);
      signIn.searchParams.set("next", pathname + req.nextUrl.search);
      return NextResponse.redirect(signIn);
    }
    return NextResponse.redirect(new URL("/", req.url));
  }
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico|icon\\.svg|apple-icon|icons|manifest\\.json|sw\\.js).*)"],
};
