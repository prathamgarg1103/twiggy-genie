import { cookies } from "next/headers";
import { Cafe } from "@/components/cafe";
import { Entrance } from "@/components/entrance";
import { getDb } from "@/src/db/client";
import { AppError } from "@/src/domain/errors";
import { loadMessages } from "@/src/genie/history";
import { SESSION_COOKIE } from "@/src/http/api";
import { tableView } from "@/src/services/table-view";
import { userForToken } from "@/src/services/users";

async function signedInUser() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    return await userForToken(getDb(), token);
  } catch (error) {
    if (error instanceof AppError && error.code === "UNAUTHENTICATED") return null;
    throw error;
  }
}

/** Signed out you see the door. Signed in the page arrives complete, with your table and conversation. */
export default async function Home() {
  const user = await signedInUser();
  if (!user) return <Entrance />;
  const [table, messages] = await Promise.all([tableView(getDb(), user), loadMessages(getDb(), user.id)]);
  const { name, email, diet, allergens, city, address, budget } = user;
  return <Cafe me={{ name, email, diet, allergens, city, address, budget }} table={table} messages={messages} />;
}
