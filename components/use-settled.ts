import { useEffect, useState } from "react";

const READ_FIRST_MS = 1000;

/**
 * False for the first second after a new preview appears. The button that asks for a preview and the one that
 * accepts it are in the same place, so without this the second click of a double click would count as a yes.
 */
export function useSettled(confirmationId: string | undefined): boolean {
  const [settled, setSettled] = useState<string>();
  useEffect(() => {
    if (confirmationId === undefined) return;
    const timer = setTimeout(() => setSettled(confirmationId), READ_FIRST_MS);
    return () => clearTimeout(timer);
  }, [confirmationId]);
  return confirmationId !== undefined && settled === confirmationId;
}
