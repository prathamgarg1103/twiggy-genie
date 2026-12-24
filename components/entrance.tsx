"use client";

import { useRouter } from "next/navigation";
import { Door } from "./door/door";

/** Once someone is seated the cookie is set, so the server can render the cafe instead. */
export function Entrance() {
  const router = useRouter();
  return <Door onSeated={() => router.refresh()} />;
}
