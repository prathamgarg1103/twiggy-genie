import { userRoute } from "@/src/http/api";
import { searchParams } from "@/src/http/schemas";
import { searchRestaurants } from "@/src/services/catalog";
import { party, searchingFor } from "@/src/services/table";

export const GET = userRoute(async ({ request, db, user }) => {
  const eater = searchingFor(user, await party(db, user));
  return Response.json(await searchRestaurants(db, eater, searchParams(new URL(request.url).searchParams)));
});
