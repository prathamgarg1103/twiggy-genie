"use client";

import { useState, type ReactNode } from "react";
import { api } from "../api";
import { Button } from "../ui";
import { Dialog } from "./dialog";
import css from "./door.module.css";
import { explain } from "./use-rules-form";

const APPS = ["Claude Code", "Cursor", "Claude Desktop", "MCP Inspector"] as const;
type App = (typeof APPS)[number];

export function Connect({ onClose }: { onClose(): void }) {
  const [token, setToken] = useState<string | null>(null);
  const [app, setApp] = useState<App>("Claude Code");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setNote(null);
    try {
      await action();
    } catch (error) {
      setNote(explain(error));
    } finally {
      setBusy(false);
    }
  }
  const makeToken = () => run(async () => setToken((await api.createMcpToken()).token));
  const disconnectAll = () =>
    run(async () => {
      await api.revokeMcpTokens();
      setToken(null);
      setNote("Disconnected. The old tokens no longer work anywhere.");
    });

  return (
    <Dialog title="Order from another app" onClose={onClose}>
      <div className={css.connect}>
        <p>
          Use Claude, Cursor or MCP Inspector with this same account: your rules, your cart, your table. The app needs a
          token, which works like a key.
        </p>
        <p className={css.warning}>
          Anyone with the token can order as you, so keep it private. It can never loosen your rules.
        </p>

        {token === null ? (
          <Button look="main" disabled={busy} onClick={makeToken}>
            Make a token
          </Button>
        ) : (
          <>
            <Snippet label="Your token, shown only this once" text={token} />
            <div className={css.apps} role="group" aria-label="Which app">
              {APPS.map((name) => (
                <button key={name} type="button" aria-pressed={app === name} onClick={() => setApp(name)}>
                  {name}
                </button>
              ))}
            </div>
            <Steps app={app} url={`${window.location.origin}/mcp`} token={token} />
          </>
        )}

        <p role="status">{note}</p>
        <div className={css.disconnect}>
          <p>Lost a token, or finished with an app?</p>
          <Button disabled={busy} onClick={disconnectAll}>
            Disconnect all
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function Steps({ app, url, token }: { app: App; url: string; token: string }) {
  const steps: Record<App, ReactNode> = {
    "Claude Code": (
      <Snippet
        label="Run this in a terminal"
        text={`claude mcp add --transport http twiggy ${url} --header "Authorization: Bearer ${token}"`}
      />
    ),
    Cursor: (
      <Snippet
        label="Put this in ~/.cursor/mcp.json"
        text={JSON.stringify(
          { mcpServers: { twiggy: { url, headers: { Authorization: `Bearer ${token}` } } } },
          null,
          2,
        )}
      />
    ),
    "Claude Desktop": (
      <>
        <p>Open Settings, then Connectors, then Add custom connector.</p>
        <Snippet label="Paste this address" text={url} />
        <p>
          Under Request headers choose “Authorization: Bearer” and paste the token alone. Claude adds the word Bearer
          itself.
        </p>
        <p>Claude connects from the internet, so this needs the public site. An address with localhost will not work.</p>
      </>
    ),
    "MCP Inspector": (
      <>
        <Snippet label="Run this in a terminal. It opens in the browser" text="npx @modelcontextprotocol/inspector" />
        <p>Choose Streamable HTTP as the transport.</p>
        <Snippet label="URL" text={url} />
        <Snippet label="Authorization header" text={`Bearer ${token}`} />
      </>
    ),
  };
  return <div className={css.steps}>{steps[app]}</div>;
}

function Snippet({ label, text }: { label: string; text: string }) {
  const [result, setResult] = useState("Copy");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult("Copied");
    } catch (error) {
      console.error(error);
      setResult("Select it by hand");
    }
  }
  return (
    <div className={css.snippet}>
      <span>{label}</span>
      <Button look="quiet" onClick={copy} aria-label={result === "Copy" ? `Copy: ${label}` : undefined}>
        <span aria-live="polite">{result}</span>
      </Button>
      <pre tabIndex={0}>{text}</pre>
    </div>
  );
}
