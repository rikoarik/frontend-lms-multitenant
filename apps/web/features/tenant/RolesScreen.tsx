"use client";

import { useState } from "react";
import { Badge, Button } from "@/components/ui/controls";
import { Card, DataTable, PageHeader } from "@/components/ui/layout";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Field, Select } from "@/components/ui/forms";
import { isPortError } from "@/lib/api/errors";
import { Alert, ErrorState, LoadingState } from "@/components/ui/states";
import { usePorts, useScreenData } from "@/lib/api/context";
import { useT } from "@/lib/i18n/provider";
import type { BranchGrantMutationResult, GrantLevel, RolesPayload, TenantMutationResult } from "@/lib/api/types";
import { BulletList, ScopeBar, ScopeNotice, ScrollableRegion } from "./shared";
import styles from "./tenant.module.css";

const GRANT_TONE: Record<GrantLevel, "success" | "info" | "neutral"> = {
  full: "success",
  scoped: "info",
  none: "neutral",
};

const GRANT_LABEL: Record<GrantLevel, string> = {
  full: "Full",
  scoped: "Scoped",
  none: "No grant",
};

export function RolesScreen() {
  const { data, status, error, reload } = useScreenData("TN-04");
  const [notice, setNotice] = useState<{ slug: string; result: BranchGrantMutationResult } | null>(null);
  if (status === "loading") return <LoadingState label="Loading roles" />;
  if (status === "error" || !data) {
    return <ErrorState code={error?.code ?? "error"} message={error?.message} onRetry={reload} headingLevel="h1" />;
  }
  return (
    <RolesContent
      key={data.scope.slug}
      data={data}
      grantResult={notice?.slug === data.scope.slug ? notice.result : null}
      onGrantResult={(result) => {
        setNotice(result ? { slug: data.scope.slug, result } : null);
        if (result?.status === "saved") reload();
      }}
    />
  );
}

function RolesContent({
  data,
  grantResult,
  onGrantResult,
}: {
  data: RolesPayload;
  grantResult: BranchGrantMutationResult | null;
  onGrantResult: (result: BranchGrantMutationResult | null) => void;
}) {
  const t = useT();
  const ports = usePorts();
  const [highRiskOpen, setHighRiskOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<TenantMutationResult | null>(null);
  const [grantMemberId, setGrantMemberId] = useState("");
  const [grantBranchId, setGrantBranchId] = useState("");
  const [grantPending, setGrantPending] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const selectedMember = data.members.find(({ membershipId }) => membershipId === grantMemberId);
  const selectedBranch = data.branches.find(({ id }) => id === grantBranchId);
  const selectedGrant = data.grants.some(({ membershipId, branchId }) =>
    membershipId === grantMemberId && branchId === grantBranchId,
  );
  const canGrant = selectedMember?.status === "active"
    && selectedMember.role !== "owner" && selectedMember.role !== "admin";
  const selectableMembers = data.members.filter(({ membershipId, role, status }) =>
    (status === "active" && role !== "owner" && role !== "admin")
    || data.grants.some((grant) => grant.membershipId === membershipId),
  );

  const applyGrant = async (granted: boolean) => {
    if (!data.canManageGrants || !selectedMember || !selectedBranch || grantPending) return;
    if (granted ? selectedGrant || !canGrant : !selectedGrant) return;
    setGrantPending(true);
    onGrantResult(null);
    try {
      onGrantResult(await ports.actions.setBranchGrant({
        tenantSlug: data.scope.slug,
        membershipId: selectedMember.membershipId,
        branchId: selectedBranch.id,
        granted,
      }));
    } catch (error) {
      onGrantResult({
        status: "blocked",
        message: isPortError(error) ? error.message : "The branch grant could not be saved.",
      });
    } finally {
      setConfirmRevoke(false);
      setGrantPending(false);
    }
  };

  const reviewHighRisk = () => {
    setResult(null);
    setHighRiskOpen(true);
  };

  const continueTransfer = async () => {
    setPending(true);
    try {
      const response = await ports.actions.requestTenantChange({
        kind: "owner_transfer",
        recipientEmail: data.highRisk.recipientEmail,
        reason: "Role and ownership review started from the permissions page.",
      });
      setResult(response);
      setHighRiskOpen(false);
    } catch {
      setResult({ status: "blocked", message: "The ownership review could not be started." });
    } finally {
      setPending(false);
    }
  };

  return (
    <div className={styles.page}>
      <PageHeader
        eyebrow="Organization"
        title="Roles & permissions"
        description="Roles combine a set of grants with a branch scope. This page previews the effective matrix; the server remains the only authority."
        actions={
          <Button
            variant="primary"
            onClick={reviewHighRisk}
            disabledReason={
              data.scope.grants.roles ? undefined : "Changing grants requires organization administration."
            }
          >
            Review high-risk change
          </Button>
        }
        meta={
          <>
            <span>{t("{count} roles", { count: data.roles.length })}</span>
            <span>{t("{count} permission areas", { count: data.matrix.areas.length })}</span>
            <Badge tone="neutral">Preview only</Badge>
          </>
        }
      />

      <ScopeBar scope={data.scope} />
      <ScopeNotice scope={data.scope} />
      <Alert tone="warning" title="Client-side preview is not security">
        {data.disclaimer}
      </Alert>
      {result ? (
        <Alert tone={result.status === "requires_reauth" ? "warning" : "info"} title="Ownership review">
          {result.message}
        </Alert>
      ) : null}

      <section aria-labelledby="tn-role-cards">
        <h2 className="visually-hidden" id="tn-role-cards">
          {t("Roles")}
        </h2>
        <div className={styles.roleGrid}>
          {data.roles.map((role) => (
            <div key={role.id} className={styles.roleCard}>
              <div className={styles.roleHead}>
                <div>
                  <h3 className={styles.roleName}>{t(role.name)}</h3>
                  <p className={styles.roleSummary}>{t(role.summary)}</p>
                </div>
                <div className={styles.cardActions}>
                  {role.system ? <Badge tone="neutral">{t("System")}</Badge> : null}
                  {role.highRisk ? <Badge tone="warning">{t("High risk")}</Badge> : null}
                </div>
              </div>
              <div className={styles.roleMeta}>
                <span>{role.members} {t("members")}</span>
                <span>{t("Scope")}: {t(role.scopeLabel)}</span>
                <span>{t(role.grantSummary)}</span>
              </div>
              <div className={styles.cardActions}>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setEditingRole(role.id)}
                  disabled={!data.scope.grants.roles}
                  disabledReason={
                    data.scope.grants.roles
                      ? undefined
                      : "Changing grants requires organization administration."
                  }
                >
                  {t("Preview grant change")}
                </Button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <Card
        title="Permission matrix preview"
        description="Effective grants after role and branch scope intersect. Scoped means the grant is limited to assigned branches or offerings."
      >
        {data.matrix.areas.length === 0 ? (
          <Alert tone="info" title="Permission matrix not provided">
            {data.disclaimer}
          </Alert>
        ) : (
        <ScrollableRegion label="Permission matrix, scrollable" className={styles.matrixWrap}>
          <table className={styles.matrix}>
            <caption>{t("Permission area by role")}</caption>
            <thead>
              <tr>
                <th scope="col" className={styles.matrixArea}>
                  {t("Area")}
                </th>
                {data.matrix.columns.map((column) => (
                  <th key={column.id} scope="col">
                    {t(column.label)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.matrix.areas.map((area) => (
                <tr key={area.id}>
                  <th scope="row" className={styles.matrixArea}>
                    <span className={styles.cellPrimary}>{t(area.label)}</span>
                    <span className={styles.cellSub}>{t(area.description)}</span>
                  </th>
                  {data.matrix.columns.map((column) => {
                    const level = area.grants[column.id] ?? "none";
                    return (
                      <td key={column.id}>
                        <Badge tone={GRANT_TONE[level]}>{t(GRANT_LABEL[level])}</Badge>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollableRegion>
        )}
        <div className={styles.legend}>
          {data.matrix.legend.map((item) => (
            <span key={item.level} className={styles.queueMeta}>
              <Badge tone={GRANT_TONE[item.level]}>{item.label}</Badge>
            </span>
          ))}
        </div>
      </Card>

      <Card title="Branch grants" description="Owners and admins retain access to every branch.">
        <DataTable table={data.branchGrants} />
        {data.canManageGrants ? (
          <div className={styles.dialogForm}>
            <div className={styles.formGrid}>
              <Field label="Member" htmlFor="branch-grant-member">
                <Select id="branch-grant-member" value={grantMemberId} disabled={grantPending}
                  onChange={(event) => setGrantMemberId(event.target.value)}>
                  <option value="" disabled>{t("Select a member")}</option>
                  {selectableMembers.map((member) => (
                    <option key={member.membershipId} value={member.membershipId}>
                      {member.displayName ? `${member.displayName} (${member.email})` : member.email}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Branch" htmlFor="branch-grant-branch">
                <Select id="branch-grant-branch" value={grantBranchId} disabled={grantPending}
                  onChange={(event) => setGrantBranchId(event.target.value)}>
                  <option value="" disabled>{t("Select a branch")}</option>
                  {data.branches.map(({ id, name, code }) => (
                    <option key={id} value={id}>{`${name} (${code})`}</option>
                  ))}
                </Select>
              </Field>
            </div>
            {selectableMembers.length === 0 ? (
              <p className={styles.fieldNote}>{t("No members are available for branch grants.")}</p>
            ) : null}
            <div className={styles.cardActions}>
              {selectedGrant ? (
                <Button variant="secondary" onClick={() => setConfirmRevoke(true)} disabled={grantPending}>
                  Revoke branch access
                </Button>
              ) : (
                <Button onClick={() => void applyGrant(true)} disabled={!canGrant || !selectedBranch}
                  loading={grantPending}>
                  Grant branch access
                </Button>
              )}
            </div>
          </div>
        ) : null}
        {grantResult ? (
          <Alert tone={grantResult.status === "saved" ? "success" : "danger"} title="Branch access">
            {grantResult.message}
          </Alert>
        ) : null}
      </Card>

      <ConfirmDialog
        open={confirmRevoke}
        title="Revoke branch access?"
        confirmLabel="Revoke access"
        onCancel={() => { if (!grantPending) setConfirmRevoke(false); }}
        onConfirm={() => void applyGrant(false)}
        pending={grantPending}
        destructive
      >
        {t("Remove access to {branch} for {member}?", {
          branch: selectedBranch?.name ?? "",
          member: selectedMember?.displayName || selectedMember?.email || "",
        })}
      </ConfirmDialog>

      <Card
        title="High-risk change requirements"
        description="Owner changes affect billing, export and recovery authority."
        action={
          <Button size="sm" variant="secondary" disabledReason={data.highRisk.disabledReason}>
            {data.highRisk.confirmLabel}
          </Button>
        }
      >
        <BulletList label="High-risk requirements" items={data.highRisk.requirements} />
        <p className={styles.fieldNote}>{t(data.highRisk.disabledReason)}</p>
      </Card>

      <ConfirmDialog
        open={highRiskOpen}
        title={data.highRisk.title}
        confirmLabel={data.highRisk.confirmLabel}
        onCancel={() => setHighRiskOpen(false)}
        onConfirm={() => void continueTransfer()}
        pending={pending}
        destructive
      >
        <div className={styles.dialogForm}>
          <p>{t(data.highRisk.description)}</p>
          <BulletList label="Requirements" items={data.highRisk.requirements} />
          <Alert tone="warning" title="Before you continue">
            {data.highRisk.warning}
          </Alert>
          <p className={styles.dialogNote}>
            {t(
              "This demo cannot re-authenticate or execute the transfer. Confirming records the intent only and shows the server requirement.",
            )}
          </p>
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={editingRole !== null}
        title="Grant change preview"
        confirmLabel="Close preview"
        onCancel={() => setEditingRole(null)}
        onConfirm={() => setEditingRole(null)}
      >
        <div className={styles.dialogForm}>
          <p>
            {t(
              "A production grant change previews the added and removed capabilities, checks the delegator ceiling, and writes an audit entry. The last owner can never be removed.",
            )}
          </p>
          <Alert tone="info" title="Not executed">
            No role, branch scope or grant is changed by this demo.
          </Alert>
        </div>
      </ConfirmDialog>
    </div>
  );
}
