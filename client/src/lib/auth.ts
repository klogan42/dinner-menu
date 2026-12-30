import NextAuth, { CredentialsSignin } from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { MongoDBAdapter } from "@auth/mongodb-adapter";
import { clientPromise } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import bcrypt from "bcryptjs";
import { seedNewUser } from "@/lib/seed-user";
import { clientIp, isRateLimited } from "@/lib/rate-limit";

const SIGN_IN_WINDOW_MS = 15 * 60 * 1000;

class TooManyAttempts extends CredentialsSignin {
  code = "too_many_attempts";
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: MongoDBAdapter(clientPromise),
  session: { strategy: "jwt" },
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      authorize: async (credentials, request) => {
        const { email: rawEmail, password } = credentials;
        if (typeof rawEmail !== "string" || typeof password !== "string") return null;
        const email = rawEmail.trim().toLowerCase();
        if (!email || !password) return null;

        // Per account and address, so a stranger can't lock someone out from elsewhere
        const ip = clientIp(request.headers);
        const limited = await Promise.all([
          isRateLimited(`signin:${ip}:${email}`, 10, SIGN_IN_WINDOW_MS),
          isRateLimited(`signin:${ip}`, 50, SIGN_IN_WINDOW_MS),
        ]);
        if (limited.includes(true)) throw new TooManyAttempts();

        const db = (await clientPromise).db();
        const user = await db.collection("users").findOne({ email });
        if (!user?.password) return null;

        const valid = await bcrypt.compare(password, user.password as string);
        if (!valid) return null;

        return {
          id: user._id.toString(),
          email: user.email as string,
          name: (user.name as string) ?? null,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger }) {
      // Sign-in
      if (user?.id) {
        token.id = user.id;
        // Google accounts are created by the adapter, so add the built-in recipes here.
        // Does nothing when they already exist.
        await seedNewUser((await clientPromise).db(), user.id);
      }

      // Session refresh (client called update())
      if (trigger === "update" && token.id) {
        const db = (await clientPromise).db();
        const dbUser = await db.collection("users").findOne({ _id: new ObjectId(token.id as string) });
        if (dbUser?.name) token.name = dbUser.name as string;
      }

      return token;
    },
    session({ session, token }) {
      if (token?.id) session.user.id = token.id as string;
      return session;
    },
  },
  pages: {
    signIn: "/",
  },
});
