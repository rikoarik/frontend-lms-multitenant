"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useApp, usePorts, useScreenData } from "@/lib/api/context";
import type { InvitationVM, MembershipVM, WorkspacesPayload } from "@/lib/api/types";
import { Badge, Button, ButtonLink } from "@/components/ui/controls";
import { Card, PageHeader } from "@/components/ui/layout";
import { Alert, ErrorState, LoadingState } from "@/components/ui/states";
import { formatDate, formatDateTime, plural } from "@/lib/format";
import { actionErrorMessage } from "@/lib/api/action-error";
import styles from "./account.module.css";

function lifecycleTone(
  lifecycle: MembershipVM["lifecycle"],
): "success" | "warning" | "danger" | "neutral" | "info" {
  if (lifecycle === "active") return "success";
  if (lifecycle === "trial") return "info";
  if (lifecycle === "past_due" || lifecycle === "restricted") return "warning";
  if (lifecycle === "suspended" || lifecycle === "archived") return "danger";
  return "neutral";
}

export function WorkspacesScreen() {
  const { data, status, error, reload } = useScreenData("AU-03");
  const [notice, setNotice] = useState<{ tone: "success" | "danger" | "info"; text: string } | null>(null);
  return (
    <div>
      {notice ? (
        <div style={{ marginBottom: "var(--space-4)" }}>
          <Alert tone={notice.tone}>{notice.text}</Alert>
        </div>
      ) : null}
      {status === "loading" ? (
        <LoadingState label="Loading workspaces" />
      ) : status === "error" || !data ? (
        <ErrorState code={error?.code ?? "error"} message={error?.message} onRetry={reload} />
      ) : (
        <WorkspacesContent data={data} reload={reload} onNotice={setNotice} />
      )}
    </div>
  );
}

function WorkspacesContent({ data, reload, onNotice }: { data: WorkspacesPayload; reload: () => void; onNotice: (notice: { tone: "success" | "danger" | "info"; text: string }) => void }) {
  const ports = usePorts();
  const router = useRouter();
  const { activeMembership, switchTenant, busy } = useApp();
  const [pendingInvite, setPendingInvite] = useState<string | null>(null);

  const openWorkspace = async (membership: MembershipVM) => {
    onNotice({ tone: "info", text: "Opening workspace…" });
    try {
      await switchTenant(membership.tenantId);
      const route = membership.modes.includes("manage")
        ? "overview"
        : membership.modes.includes("teach")
          ? "teach"
          : "learn";
      router.push(`/t/${membership.slug}/${route}`);
    } catch (error) {
      onNotice({
        tone: "danger",
        text: actionErrorMessage(error, "The workspace could not be opened. Your current scope is unchanged."),
      });
    }
  };

  const respond = async (invitation: InvitationVM, accept: boolean) => {
    setPendingInvite(invitation.id);
    onNotice({ tone: "info", text: "Opening workspace…" });
    try {
      const result = accept
        ? await ports.actions.acceptInvitation(invitation.id)
        : await ports.actions.declineInvitation(invitation.id);
      onNotice({ tone: result.status === "expired" ? "danger" : "success", text: result.message });
      reload();
    } catch (error) {
      onNotice({ tone: "danger", text: actionErrorMessage(error, "The invitation response could not be recorded.") });
    } finally {
      setPendingInvite(null);
    }
  };

  const pendingCount = data.invitations.filter((item) => item.status === "pending").length;

  return (
    <div className={styles.page}>
      <PageHeader
        title="Workspaces & invitations"
        description={`${data.memberships.length} ${plural("en", data.memberships.length, "membership", "memberships")} · ${pendingCount} pending ${plural("en", pendingCount, "invitation", "invitations")}`}
        actions={
          <ButtonLink href="/onboarding/setup" variant="primary" icon="plus">
            Create workspace
          </ButtonLink>
        }
      />

      <section aria-labelledby="memberships-title">
        <h2 id="memberships-title" className={styles.sectionTitle}>
          Your memberships
        </h2>
        <div className={styles.membershipGrid}>
          {data.memberships.map((membership) => {
            const current = membership.tenantId === activeMembership?.tenantId;
            return (
              <article key={membership.tenantId} className={current ? styles.membershipCurrent : styles.membership}>
                <div className={styles.membershipHead}>
                  <span className={styles.memberLogo} style={{ background: membership.brand.accent ?? undefined, color: membership.brand.foreground }}>
                    {membership.brand.logoInitials}
                  </span>
                  <div>
                    <h3 className={styles.membershipName}>{membership.tenantName}</h3>
                    <p className={styles.membershipMeta}>
                      {membership.planName} · {membership.branches.length} branch
                      {membership.branches.length === 1 ? "" : "es"}
                    </p>
                  </div>
                  {current ? <Badge tone="accent">Current</Badge> : null}
                </div>
                <div className={styles.badgeRow}>
                  <Badge tone={lifecycleTone(membership.lifecycle)}>{membership.lifecycle.replaceAll("_", " ")}</Badge>
                  <Badge tone="neutral">{membership.preset.replaceAll("_", " ")}</Badge>
                </div>
                <p className={styles.membershipMeta}>
                  Roles: {membership.roles.join(", ")} · Modes: {membership.modes.join(", ")}
                </p>
                {membership.trialEndsAt ? (
                  <p className={styles.membershipMeta}>Trial ends {formatDate(membership.trialEndsAt)}</p>
                ) : null}
                <div className={styles.actions}>
                  <Button
                    variant={current ? "secondary" : "primary"}
                    size="sm"
                    loading={busy}
                    onClick={() => void openWorkspace(membership)}
                  >
                    {current ? "Go to workspace" : "Open workspace"}
                  </Button>
                </div>
              </article>
            );
          })}
          {data.memberships.length === 0 ? (
            <Card title="No memberships">
              <p className={styles.dataText}>
                Your account exists globally but has no active organization membership. Use an invitation or create a
                workspace.
              </p>
            </Card>
          ) : null}
        </div>
      </section>

      <section aria-labelledby="invitations-title">
        <h2 id="invitations-title" className={styles.sectionTitle}>
          Invitations
        </h2>
        <div className={styles.stack}>
          {data.invitations.map((invitation) => (
            <Card key={invitation.id} className={styles.invitation}>
              <div className={styles.invitationRow}>
                <div>
                  <p className={styles.membershipName}>{invitation.tenantName}</p>
                  <p className={styles.membershipMeta}>
                    Invited by {invitation.invitedBy} as {invitation.role} · expires {formatDateTime(invitation.expiresAt)}
                  </p>
                </div>
                <Badge tone={invitation.status === "accepted" ? "success" : invitation.status === "pending" ? "warning" : "neutral"}>
                  {invitation.status}
                </Badge>
                <div className={styles.actions}>
                  <Button
                    size="sm"
                    variant="primary"
                    loading={pendingInvite === invitation.id}
                    disabled={invitation.status !== "pending"}
                    disabledReason={
                      invitation.status === "expired"
                        ? "This invitation expired; ask for a new one."
                        : invitation.status === "accepted"
                          ? "This invitation was already accepted."
                          : undefined
                    }
                    onClick={() => void respond(invitation, true)}
                  >
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={invitation.status !== "pending" || pendingInvite === invitation.id}
                    onClick={() => void respond(invitation, false)}
                  >
                    Decline
                  </Button>
                </div>
              </div>
            </Card>
          ))}
          {data.invitations.length === 0 ? (
            <p className={styles.dataText}>No invitations. New invitations appear after an administrator verifies your email.</p>
          ) : null}
        </div>
      </section>

      <section aria-labelledby="recent-title">
        <h2 id="recent-title" className={styles.sectionTitle}>
          Recently used
        </h2>
        <Card title="Recent workspaces">
          <ul className={styles.recentList}>
            {data.recentTenants.map((tenant) => (
              <li key={tenant.tenantId} className={styles.recentItem}>
                <span>{tenant.name}</span>
                <span className={styles.recentMeta}>Last used {formatDateTime(tenant.lastUsedAt)}</span>
                <Button
                  size="sm"
                  variant="tertiary"
                  disabled={!data.memberships.some((membership) => membership.slug === tenant.slug)}
                  disabledReason="This recent workspace is not an active membership."
                  onClick={() => {
                    const membership = data.memberships.find((item) => item.slug === tenant.slug);
                    if (membership) void openWorkspace(membership);
                  }}
                >
                  Open
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      </section>
    </div>
  );
}
