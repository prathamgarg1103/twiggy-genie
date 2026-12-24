import { userRoute } from "@/src/http/api";
import { menuParams } from "@/src/http/schemas";
import { getMenu } from "@/src/services/catalog";

export const GET = userRoute<{ id: string }>(async ({ request, db, user, params }) => {
  const { exclude_allergens } = menuParams(new URL(request.url).searchParams);
  return Response.json(await getMenu(db, user, params.id, exclude_allergens));
});
