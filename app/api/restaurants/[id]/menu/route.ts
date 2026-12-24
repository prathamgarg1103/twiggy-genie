import { userRoute } from "@/src/http/api";
import { menuParams } from "@/src/http/schemas";
import { getMenu } from "@/src/services/catalog";
import { party, searchingFor } from "@/src/services/table";

export const GET = userRoute<{ id: string }>(async ({ request, db, user, params }) => {
  const { exclude_allergens } = menuParams(new URL(request.url).searchParams);
  const eater = searchingFor(user, await party(db, user));
  return Response.json(await getMenu(db, eater, params.id, exclude_allergens));
});
