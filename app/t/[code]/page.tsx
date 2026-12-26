import type { Metadata } from "next";
import { cookies } from "next/headers";
import { cache } from "react";
import type { Me } from "@/components/contract";
import { Join } from "@/components/door/join";
import { getDb } from "@/src/db/client";
import { AppError } from "@/src/domain/errors";
import { SESSION_COOKIE } from "@/src/http/api";
import { inviteView, sitsAt } from "@/src/services/table";
import { userForToken } from "@/src/services/users";

type Props = { params: Promise<{ code: string }> };

/** Cached for one request, because the title and the page both need it. Null when the table has closed. */
const findInvite = cache(async (code: string) => {
  try {
    return await inviteView(getDb(), code);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") return null;
    throw error;
  }
});

/** Who opens the link, and whether they already sit at this table. */
async function visitor(code: string): Promise<{ me: Me | null; seated: boolean }> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return { me: null, seated: false };
  try {
    const { id, name, email, diet, allergens, city, address, budget } = await userForToken(getDb(), token);
    const me = { name, email, diet, allergens, city, address, budget };
    return { me, seated: await sitsAt(getDb(), id, code) };
  } catch (error) {
    if (error instanceof AppError && error.code === "UNAUTHENTICATED") return { me: null, seated: false };
    throw error;
  }
}

/** This is what WhatsApp shows under the link. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const invite = await findInvite((await params).code);
  const title = invite ? `${invite.host} invited you to dinner` : "This table has closed";
  const description = invite
    ? `Take a seat, write your own food rules, and eat together${invite.restaurant ? ` from ${invite.restaurant}` : ""}.`
    : "Ask for a new link, or start your own table.";
  return { title, description, openGraph: { title, description }, robots: { index: false } };
}

export default async function InvitePage({ params }: Props) {
  const { code } = await params;
  const [invite, { me, seated }] = await Promise.all([findInvite(code), visitor(code)]);
  return <Join code={code} invite={invite} me={me} seated={seated} />;
}
