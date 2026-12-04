"use client";

import { useEffect, useState } from "react";
import type {
  PlatformAccessVM,
  PlatformChangeResult,
  PlatformConfigVM,
  PlatformServiceVM,
  SupportAccessPanelVM,
  SupportGrantVM,
  SupportScope,
} from "@/lib/api/types";
import type { ScreenId, ScreenPayloads, ScreenQuery } from "@/lib/api/ports";
import { Alert } from "@/components/ui/states";
import { Badge, Button, Progress } from "@/components/ui/controls";
import { Card, DefinitionList } from "@/components/ui/layout";
import { Field, Input, Select } from "@/components/ui/forms";
import { usePorts, useScreenData } from "@/lib/api/context";
import styles from "./platform.module.css";

/**
 * Platform screens keep the last payload while a reload is in flight. A support action reloads the
 * grant list, and unmounting the panel would discard the action result the operator needs to read.
 */
export function usePlatformScreen<K extends ScreenId>(screen: K, query: ScreenQuery = {}) {
  const state = useScreenData(screen, query);
  const [last, setLast] = useState<ScreenPayloads[K] | null>(state.data);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- cache the last payload so a reload keeps the panel mounted
    if (state.data) setLast(state.data);
  }, [state.data]);
  return { ...state, data: state.data ?? last };
}

export function AccessNotice({ access }: { access: PlatformAccessVM }) {
  if (!access.readOnlyReason) return null;
  return (
    <Alert tone="info" title={access.roleLabel}>
      {access.readOnlyReason}
    </Alert>
  );
}

/** Persistent banner shown while a scoped support grant is active; exit is audited. */
export function SupportBanner({ grant, reload }: { grant?: SupportGrantVM; reload: () => void }) {
  const ports = usePorts();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  if (!grant) return null;
  const exit = async () => {
    setPending(true);
    setMessage(null);
    try {
      const response = await ports.actions.requestPlatformChange({
        kind: "support_access",
        intent: "exit",
        caseId: grant.caseId,
        reason: "",
        scope: grant.scope,
        expiryHours: 4,
      });
      setMessage(response.message);
      reload();
    } catch {
      setMessage("The exit could not be recorded. The grant may still be active.");
    } finally {
      setPending(false);
    }
  };
  return (
    <Alert
      tone="warning"
      title={`Support access active · ${grant.caseId} · ${grant.tenantName}`}
      action={
        <Button variant="danger" size="sm" loading={pending} onClick={() => void exit()}>
          Exit support mode
        </Button>
      }
    >
      <p>
        {grant.scopeLabel} · expires {grant.expiresAt.slice(0, 16).replace("T", " ")} · requested by the case
        assignee{grant.approvedBy ? ` · approved by ${grant.approvedBy}` : " · pending approval"}.
      </p>
      <p className={styles.muted}>
        This banner stays visible for the whole session. Support access never grants impersonation, grading, payment
        or content editing.
      </p>
      {message ? <p className={styles.muted}>{message}</p> : null}
    </Alert>
  );
}

export function ServiceList({ services }: { services: PlatformServiceVM[] }) {
  return (
    <ul className={styles.serviceList}>
      {services.map((service) => (
        <li key={service.id} className={styles.serviceRow}>
          <span className={styles.serviceName}>{service.name}</span>
          <Badge
            tone={service.status === "operational" ? "success" : service.status === "degraded" ? "warning" : "danger"}
          >
            {service.statusLabel}
          </Badge>
          <span className={styles.serviceMeta}>
            Checked {service.checkedAt.slice(0, 16).replace("T", " ")}
            {service.scopeNote ? ` · ${service.scopeNote}` : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function GrantList({ grants }: { grants: SupportGrantVM[] }) {
  if (grants.length === 0) {
    return <p className={styles.muted}>No support grants recorded. Requests stay pending until approved.</p>;
  }
  return (
    <ul className={styles.grantList} aria-label="Support grants">
      {grants.map((grant) => (
        <li key={grant.id} className={styles.grantRow}>
          <div className={styles.grantBody}>
            <p className={styles.grantTitle}>
              {grant.caseId} · {grant.tenantName}{" "}
              <Badge tone={grant.active ? "warning" : grant.state === "denied" ? "danger" : "neutral"}>
                {grant.stateLabel}
              </Badge>
            </p>
            <p className={styles.muted}>
              {grant.scopeLabel} · requested {grant.requestedAt.slice(0, 16).replace("T", " ")} · expires{" "}
              {grant.expiresAt.slice(0, 16).replace("T", " ")}
              {grant.approvedBy ? ` · approved by ${grant.approvedBy}` : ""}
            </p>
            <p className={styles.muted}>Reason: {grant.reason}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function SupportAccessPanel({
  panel,
  access,
  reload,
  onNotice,
  selectedCase,
  onSelectCase,
}: {
  panel: SupportAccessPanelVM;
  access: PlatformAccessVM;
  reload: () => void;
  onNotice?: (message: string, tone: "success" | "danger" | "info") => void;
  selectedCase?: string;
  onSelectCase?: (caseId: string) => void;
}) {
  const ports = usePorts();
  const [internalCase, setInternalCase] = useState(panel.caseOptions[0]?.id ?? "");
  const caseId = selectedCase ?? internalCase;
  const setCaseId = (next: string) => {
    setInternalCase(next);
    onSelectCase?.(next);
  };
  const [scope, setScope] = useState<SupportScope>(panel.scopeOptions[0]?.value ?? "settings_read");
  const [expiry, setExpiry] = useState(panel.expiryOptions[1]?.value ?? "4");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<PlatformChangeResult | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);

  const run = async (intent: "request" | "approve" | "exit") => {
    if (intent === "request" && !reason.trim()) {
      setReasonError("A reason is required for scoped support access.");
      return;
    }
    setReasonError(null);
    setPending(true);
    setResult(null);
    try {
      const response = await ports.actions.requestPlatformChange({
        kind: "support_access",
        intent,
        caseId,
        reason: reason.trim(),
        scope,
        expiryHours: Number(expiry),
      });
      setResult(response);
      onNotice?.(
        response.message,
        response.status === "validation_error" || response.status === "blocked" ? "danger" : "success",
      );
      if (response.status === "recorded" || response.status === "approved" || response.status === "ended") reload();
    } catch {
      setResult({ status: "blocked", message: "The support access request could not be submitted." });
    } finally {
      setPending(false);
    }
  };

  const requested = panel.grants.find((grant) => grant.caseId === caseId && grant.state === "requested");
  const activeForCase = panel.grants.find((grant) => grant.caseId === caseId && grant.active);

  return (
    <Card
      title="Scoped support access"
      description="Case-bound, time-limited and visible. Approval never grants impersonation or payment access."
      action={
        <Badge tone={panel.current ? "warning" : "neutral"}>
          {panel.current ? "Access active" : "No active access"}
        </Badge>
      }
    >
      {panel.current ? (
        <Alert tone="warning" title="Support access is active">
          {panel.current.caseId} · {panel.current.scopeLabel} until{" "}
          {panel.current.expiresAt.slice(0, 16).replace("T", " ")}. The tenant can see this banner.
        </Alert>
      ) : null}
      <div className={styles.formGrid}>
        <Field label="Case" htmlFor="support-case">
          <Select id="support-case" value={caseId} onChange={(event) => setCaseId(event.target.value)}>
            {panel.caseOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Scope" htmlFor="support-scope">
          <Select
            id="support-scope"
            value={scope}
            onChange={(event) => setScope(event.target.value as SupportScope)}
          >
            {panel.scopeOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Expiry" htmlFor="support-expiry">
          <Select id="support-expiry" value={expiry} onChange={(event) => setExpiry(event.target.value)}>
            {panel.expiryOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Reason"
          htmlFor="support-reason"
          required
          error={reasonError ?? undefined}
          hint="Recorded in the platform audit."
        >
          <Input
            id="support-reason"
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              if (reasonError) setReasonError(null);
            }}
            placeholder="e.g. assisted onboarding review"
          />
        </Field>
      </div>
      <div className={styles.actions}>
        <Button
          variant="primary"
          size="sm"
          loading={pending}
          disabledReason={access.grants.supportCaseWrite ? undefined : "Support cannot request access."}
          onClick={() => void run("request")}
        >
          Request access
        </Button>
        <Button
          variant="secondary"
          size="sm"
          loading={pending}
          disabledReason={
            !access.grants.supportApproval
              ? panel.approvalDisabledReason ?? "Approval requires a platform administrator."
              : !requested
                ? "Request access for this case first."
                : undefined
          }
          onClick={() => void run("approve")}
        >
          Approve requested access
        </Button>
        <Button
          variant="danger"
          size="sm"
          loading={pending}
          disabledReason={activeForCase ? undefined : "No active grant for this case."}
          onClick={() => void run("exit")}
        >
          End active access
        </Button>
      </div>
      {result ? (
        <Alert tone={result.status === "validation_error" || result.status === "blocked" ? "danger" : "success"}>
          {result.message}
        </Alert>
      ) : null}
      <p className={styles.muted}>{panel.policy}</p>
      <GrantList grants={panel.grants} />
    </Card>
  );
}

export function UsageBar({ label, used, limit, unit }: { label: string; used: number; limit: number; unit: string }) {
  return (
    <div className={styles.usageRow}>
      <Progress
        label={`${label} (${unit})`}
        value={used}
        max={Math.max(limit, 1)}
        valueLabel={`${used} / ${limit}`}
        tone={used > limit ? "accent" : "accent"}
      />
    </div>
  );
}

export function ConfigRowList({ rows }: { rows: PlatformConfigVM[] }) {
  return (
    <ul className={styles.configList}>
      {rows.map((row) => (
        <li key={row.id} className={styles.configRow}>
          <div className={styles.configBody}>
            <p className={styles.configTitle}>
              {row.label}{" "}
              <Badge
                tone={
                  row.state === "configured"
                    ? "success"
                    : row.state === "missing"
                      ? "neutral"
                      : row.state === "expired"
                        ? "danger"
                        : "warning"
                }
              >
                {row.stateLabel}
              </Badge>
            </p>
            <p className={styles.muted}>{row.description}</p>
            <DefinitionList
              items={[
                { label: "Last verified", value: row.lastVerifiedLabel },
                { label: "Owner", value: row.owner },
                ...(row.secret
                  ? [
                      {
                        label: "Secret",
                        value:
                          row.secret.state === "configured"
                            ? `Configured · ${row.secret.masked ?? "••••"}`
                            : "Not configured",
                      },
                    ]
                  : []),
              ]}
            />
          </div>
          <Button size="sm" variant="secondary" disabledReason={row.actionDisabledReason}>
            {row.actionLabel}
          </Button>
        </li>
      ))}
    </ul>
  );
}
