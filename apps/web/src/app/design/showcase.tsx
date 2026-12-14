"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input, Textarea, Select, Field } from "@/components/ui/inputs";
import { Badge, SeverityDot } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { Pagination } from "@/components/ui/Pagination";
import { Tabs } from "@/components/ui/Tabs";
import { Dialog, ConfirmDialog } from "@/components/ui/Dialog";
import { ToastProvider, useToast } from "@/components/ui/Toast";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { CodeBlock } from "@/components/ui/CodeBlock";
import { AppShell } from "@/components/ui/AppShell";

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-b border-line px-6 py-10 md:px-10">
      <h2 className="mb-6 text-[13px] font-medium text-muted">{title}</h2>
      <div className="flex flex-col gap-6">{children}</div>
    </section>
  );
}

function ToastDemo() {
  const toast = useToast();
  return (
    <div className="flex flex-wrap gap-3">
      <Button variant="secondary" size="sm" onClick={() => toast("Event ingested.", "success")}>
        Success toast
      </Button>
      <Button variant="secondary" size="sm" onClick={() => toast("Rate limit approaching.", "warning")}>
        Warning toast
      </Button>
      <Button variant="secondary" size="sm" onClick={() => toast("Failed to reach API.", "critical")}>
        Critical toast
      </Button>
    </div>
  );
}

function DialogDemo() {
  const [open, setOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        Open dialog
      </Button>
      <Button variant="danger" size="sm" onClick={() => setConfirmOpen(true)}>
        Open confirm
      </Button>
      {confirmed && <span className="text-sm text-ok">Ban confirmed (demo).</span>}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Example dialog"
        description="This is a showcase of the dialog component. Nothing here is real."
      >
        <p className="text-sm text-muted">Dialog body content.</p>
      </Dialog>
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => setConfirmed(true)}
        title="Ban this user?"
        description="Example only — this does not affect any real account."
        confirmLabel="Ban user"
      />
    </div>
  );
}

function TableDemo() {
  const [page, setPage] = useState(1);
  return (
    <div className="flex flex-col gap-4">
      <Table caption="Example events">
        <THead>
          <tr>
            <TH>Event</TH>
            <TH>User</TH>
            <TH>IP</TH>
            <TH>Status</TH>
          </tr>
        </THead>
        <TBody>
          {[
            ["auth.login_failed", "user_8f3a", "203.0.113.7", "warning"],
            ["auth.login_success", "user_21bc", "198.51.100.4", "success"],
            ["security.suspicious", "user_8f3a", "203.0.113.7", "critical"],
          ].map((row, i) => (
            <TR key={i}>
              <TD className="font-mono text-[13px]">{row[0]}</TD>
              <TD className="font-mono text-[13px]">{row[1]}</TD>
              <TD className="font-mono text-[13px]">{row[2]}</TD>
              <TD>
                <Badge tone={row[3] as "warning" | "success" | "critical"}>
                  <SeverityDot tone={row[3] as "warning" | "success" | "critical"} />
                  {row[3]}
                </Badge>
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
      <Pagination page={page} pageCount={3} onPageChange={setPage} />
    </div>
  );
}

function TabsDemo() {
  return (
    <Tabs
      label="Showcase tabs"
      idPrefix="demo"
      items={[
        { id: "one", label: "First", content: <p className="text-sm text-muted">First panel content.</p> },
        { id: "two", label: "Second", content: <p className="text-sm text-muted">Second panel content.</p> },
        { id: "three", label: "Third", content: <p className="text-sm text-muted">Third panel content.</p> },
      ]}
    />
  );
}

function AppShellPreview() {
  return (
    <div className="overflow-hidden rounded-lg border border-line">
      <AppShell
        navItems={[
          { label: "Overview", href: "/design", active: true },
          { label: "Events", href: "/design-events" },
          { label: "Users", href: "/design-users" },
          { label: "Alerts", href: "/design-alerts" },
          { label: "Audit log", href: "/design-audit" },
        ]}
        projectSwitcher={
          <span className="block truncate rounded-md border border-line bg-raised px-3 py-1.5 text-[13px] text-fg">
            Example project
          </span>
        }
        accountMenu={
          <Badge tone="neutral">
            <SeverityDot tone="info" />
            user@example.com
          </Badge>
        }
      >
        <div className="app-ui flex flex-col gap-4">
          <h3 className="text-base font-medium text-fg">App shell preview</h3>
          <p className="text-muted">
            Contained preview of the sidebar, topbar, project switcher slot and
            account menu slot. All labels are examples.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Card title="Card title" footer="Card footer">
              Card body content with muted text.
            </Card>
            <EmptyState
              title="No events yet."
              description="Send your first event to see activity here."
            />
          </div>
        </div>
      </AppShell>
    </div>
  );
}

export function Showcase() {
  return (
    <ToastProvider>
      <div className="min-h-screen bg-base text-fg">
        <header className="border-b border-line px-6 py-10 md:px-10">
          <p className="text-[13px] text-muted">Cautio</p>
          <h1 className="mt-2 text-3xl font-normal tracking-[-0.02em] text-fg">
            Design system
          </h1>
          <p className="mt-2 max-w-xl text-sm text-muted">
            Internal component showcase. Every item below is a working example —
            labels say &quot;Example&quot; where data is illustrative. This page is
            not linked publicly and is disabled in production unless
            DESIGN_PAGE_ENABLED=true.
          </p>
        </header>

        <Section title="Buttons">
          <div className="flex flex-wrap items-center gap-3">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
            <Button size="sm">Small primary</Button>
            <Button size="sm" variant="secondary">Small secondary</Button>
            <Button loading>Loading</Button>
            <Button disabled>Disabled</Button>
            <Button href="/design">Link button</Button>
          </div>
        </Section>

        <Section title="Inputs">
          <div className="grid max-w-2xl gap-5">
            <Input label="Project name" placeholder="Example project" hint="Shown to your team." />
            <Input label="API key" defaultValue="ct_sec_example" error="This key was revoked." />
            <Input label="Disabled" disabled defaultValue="example" />
            <Textarea label="Moderation note" placeholder="Optional note" />
            <Select label="Severity filter" defaultValue="all">
              <option value="all">All severities</option>
              <option value="warning">Warning</option>
              <option value="critical">Critical</option>
            </Select>
            <Field label="Standalone field" htmlFor="standalone" hint="Field wrapper demo.">
              <Input id="standalone" placeholder="Example" />
            </Field>
          </div>
        </Section>

        <Section title="Badges and severity dots">
          <div className="flex flex-wrap items-center gap-3">
            <Badge>Neutral</Badge>
            <Badge tone="success">Success</Badge>
            <Badge tone="warning">Warning</Badge>
            <Badge tone="critical">Critical</Badge>
            <Badge tone="info">Info</Badge>
            <SeverityDot tone="success" label="Success" />
            <SeverityDot tone="warning" label="Warning" />
            <SeverityDot tone="critical" label="Critical" />
            <SeverityDot tone="info" label="Info" />
          </div>
        </Section>

        <Section title="Cards">
          <div className="grid max-w-3xl gap-4 md:grid-cols-2">
            <Card title="Default card" footer="Footer slot">
              Body content in muted text.
            </Card>
            <Card title="Card with actions" actions={<Button size="sm" variant="secondary">Action</Button>}>
              Header with an action slot.
            </Card>
          </div>
        </Section>

        <Section title="Table and pagination">
          <TableDemo />
        </Section>

        <Section title="Tabs">
          <div className="max-w-xl">
            <TabsDemo />
          </div>
        </Section>

        <Section title="Dialogs">
          <DialogDemo />
        </Section>

        <Section title="Toasts">
          <ToastDemo />
        </Section>

        <Section title="Skeletons">
          <div className="grid max-w-2xl gap-6">
            <Skeleton variant="text" lines={3} />
            <Skeleton variant="block" className="h-32" />
            <div className="rounded-md border border-line">
              <Skeleton variant="table-row" />
              <Skeleton variant="table-row" />
              <Skeleton variant="table-row" />
            </div>
          </div>
        </Section>

        <Section title="Empty and error states">
          <div className="grid max-w-3xl gap-4 md:grid-cols-2">
            <EmptyState
              title="No events yet."
              description="Send your first event to see activity here."
              action={<Button size="sm">Send event</Button>}
            />
            <ErrorState
              message="We couldn't load your events. Check your connection and try again."
              errorId="evt_8f3a21"
              onRetry={() => {}}
            />
          </div>
        </Section>

        <Section title="Code block">
          <div className="max-w-2xl">
            <CodeBlock code={"curl -X POST https://cautio-web.vercel.app/v1/events \\\n  -H 'Authorization: Bearer ct_sec_…' \\\n  -d '{\"type\":\"auth.login_failed\"}'"} />
          </div>
        </Section>

        <Section title="App shell">
          <AppShellPreview />
        </Section>
      </div>
    </ToastProvider>
  );
}
