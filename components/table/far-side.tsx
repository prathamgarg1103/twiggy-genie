import { useEffect, useState, type ReactNode } from "react";
import type { TableSideProps } from "@/components/contract";
import { SeatSomeone } from "@/components/door/seat-someone";
import { Button } from "@/components/ui";
import { explain } from "./dishes";
import { Chair } from "./drawings";
import css from "./far-side.module.css";

/** Six people fit around the table. The server enforces it, this only hides the chair. */
const MAX_SEATS = 6;

type FarSideProps = Pick<TableSideProps, "table" | "onInvite" | "onSeat" | "onLeave" | "onRemoveGuest"> & {
  children: ReactNode;
};

/**
 * The far edge of the table: the empty chair for one more friend, and the way out. Then the cloth, with the invite link
 * lying on it when it is open. `children` is everything else on the cloth.
 */
export function FarSide({ table, onInvite, onSeat, onLeave, onRemoveGuest, children }: FarSideProps) {
  const isAlone = table.seats.length === 1;
  const [open, setOpen] = useState<"invite" | "leave" | null>(table.invite_code && isAlone ? "invite" : null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seated, setSeated] = useState(table.seats.length);
  const [seating, setSeating] = useState(false);

  // Somebody used the link, so the note can leave the table. The empty chair brings it back.
  if (seated !== table.seats.length) {
    setSeated(table.seats.length);
    if (table.seats.length > seated && open === "invite") setOpen(null);
  }

  async function run(action: () => Promise<void>, then: "invite" | null) {
    setWorking(true);
    setError(null);
    try {
      await action();
      setOpen(then);
    } catch (failure) {
      setError(explain(failure));
    } finally {
      setWorking(false);
    }
  }
  const toggle = (panel: "invite" | "leave") => setOpen(open === panel ? null : panel);
  const leave = table.is_host ? "Close table" : "Leave table";

  return (
    <>
      <div className={css.floor}>
        {table.seats.length < MAX_SEATS && (
          <button
            type="button"
            className={css.chair}
            disabled={working}
            aria-expanded={table.invite_code ? open === "invite" : undefined}
            onClick={() => (table.invite_code ? toggle("invite") : run(onInvite, "invite"))}
          >
            <Chair />
            <span>{isAlone ? "Invite a friend" : "One more friend"}</span>
          </button>
        )}
        {table.invite_code && (
          <Button look="quiet" className={css.leave} aria-expanded={open === "leave"} onClick={() => toggle("leave")}>
            {leave}
          </Button>
        )}
      </div>
      <div className={`cloth ${css.cloth}`}>
        {error && (
          <p className={css.error} role="alert">
            {error}
          </p>
        )}
        {open === "invite" && table.invite_code && (
          <Invitation
            code={table.invite_code}
            onSeat={table.is_host ? () => setSeating(true) : undefined}
            onClose={() => setOpen(null)}
          />
        )}
        {seating && (
          <SeatSomeone
            diet={table.seats.find((seat) => seat.is_you)!.diet}
            onSeat={onSeat}
            onClose={() => setSeating(false)}
          />
        )}
        {open === "leave" && table.invite_code && (
          <section className={css.note} aria-label={leave}>
            <p>
              {table.is_host
                ? "Close the table for everyone? Shared dishes are removed, and so are the dishes of people you seated yourself. Friends who used the link keep theirs."
                : "Leave this table? Your own dishes come with you."}
            </p>
            <div className={css.actions}>
              <Button disabled={working} onClick={() => run(onLeave, null)}>
                {leave}
              </Button>
              <Button look="quiet" onClick={() => setOpen(null)}>
                Stay
              </Button>
            </div>
            {table.is_host && !isAlone && (
              <>
                <p>Or free one seat. That person’s dishes go with them, and the link still works.</p>
                <div className={css.actions}>
                  {table.seats
                    .filter((seat) => !seat.is_host)
                    .map((seat) => (
                      <Button key={seat.name} disabled={working} onClick={() => run(() => onRemoveGuest(seat.name), null)}>
                        Free {seat.name}’s seat
                      </Button>
                    ))}
                </div>
              </>
            )}
          </section>
        )}
        {children}
      </div>
    </>
  );
}

/** `onSeat` opens the form to seat somebody by hand. Only the host has it. */
function Invitation({ code, onSeat, onClose }: { code: string; onSeat?(): void; onClose(): void }) {
  // The server cannot know the address in the address bar or whether this browser can share, so ask after loading.
  const [browser, setBrowser] = useState({ origin: "", canShare: false });
  useEffect(() => setBrowser({ origin: location.origin, canShare: "share" in navigator }), []);
  const [said, setSaid] = useState("");
  const link = `${browser.origin}/t/${code}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setSaid("Copied. Paste it to your friend.");
    } catch {
      setSaid("This browser did not allow copying. Select the link and copy it yourself.");
    }
  }
  async function share() {
    try {
      await navigator.share({ title: "Join my table on Twiggy", url: link });
    } catch (failure) {
      // Closing the share sheet is also reported as an error, but nothing went wrong.
      if ((failure as Error).name !== "AbortError") setSaid("Sharing did not work. Copy the link instead.");
    }
  }

  return (
    <section className={css.note} aria-label="Invite a friend">
      <p>
        <strong>Send this link.</strong> Each friend sits down with their own diet and allergies, and every dish is checked
        against the person who eats it.
      </p>
      <input className={css.link} readOnly value={link} aria-label="Invite link" onFocus={(e) => e.target.select()} />
      <div className={css.actions}>
        <Button onClick={copy}>Copy link</Button>
        {browser.canShare && <Button onClick={share}>Share</Button>}
        <Button look="quiet" onClick={onClose}>
          Done
        </Button>
      </div>
      <p role="status">{said}</p>
      {onSeat && (
        <>
          <p>
            <strong>Or seat someone yourself,</strong> such as a parent or a child. You choose for them and pay for them.
          </p>
          <div className={css.actions}>
            <Button onClick={onSeat}>Seat someone</Button>
          </div>
        </>
      )}
    </section>
  );
}
