"use client";

import { useState } from "react";
import { Badge, Button } from "@/components/ui/controls";
import { Dropdown } from "@/components/ui/dropdown";
import { Card, DefinitionList, PageHeader } from "@/components/ui/layout";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Alert, ErrorState, LoadingState } from "@/components/ui/states";
import { usePorts, useScreenData } from "@/lib/api/context";
import { useT } from "@/lib/i18n/provider";
import type { ModuleState, ModulesPayload, TenantMutationResult } from "@/lib/api/types";
import { ScopeNotice } from "./shared";
import styles from "./tenant.module.css";

const STATE_TONE: Record<ModuleState, "success" | "info" | "warning" | "neutral"> = {
  enabled: "success",
  available: "info",
  locked: "warning",
  dependency: "neutral",
};

export function ModulesScreen() {
  const { data, status, error, reload } = useScreenData("TN-06");
  if (status === "loading") return <LoadingState label="Loading module catalog" />;
  if (status === "error" || !data) {
    return <ErrorState code={error?.code ?? "error"} message={error?.message} onRetry={reload} headingLevel="h1" />;
  }
  return <ModulesContent data={data} />;
}

function ModulesContent({ data }: { data: ModulesPayload }) {
  const t = useT();
  const ports = usePorts();
  const [selected, setSelected] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<TenantMutationResult | null>(null);
  const [category, setCategory] = useState("all");
  const categories = ["all", ...new Set(data.modules.map((module) => module.category))];
  const visible = category === "all" ? data.modules : data.modules.filter((module) => module.category === category);
  const active = data.modules.find((module) => module.id === selected) ?? null;

  const requestActivation = async () => {
    if (!active) return;
    setPending(true);
    try {
      const response = await ports.actions.requestTenantChange({
        kind: "module_activation",
        moduleId: active.id,
        reason: "Module activation requested from the tenant catalog.",
      });
      setResult(response);
      setSelected(null);
    } catch {
      setResult({ status: "blocked", message: "The activation request could not be submitted." });
    } finally {
      setPending(false);
    }
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title="Modules"
        description={`${data.plan.name} · ${data.scope.branchLabel}`}
        actions={
          <Badge tone="info">
            {data.summary.enabled} {t("enabled")} · {data.summary.available} {t("available")} · {data.summary.locked} {t("locked")}
          </Badge>
        }
      />

      <ScopeNotice scope={data.scope} />
      {result ? (
        <Alert tone={result.status === "blocked" ? "warning" : "info"} title="Activation result">
          {result.message}
        </Alert>
      ) : null}

      <Card
        title="Plan entitlements"
        action={<Badge tone="accent">{data.plan.name}</Badge>}
      >
        <DefinitionList
          items={[
            { label: "Included", value: data.plan.included.join(", ") },
            { label: "Add-on required", value: data.modules.filter((module) => module.state === "locked").map((module) => module.name).join(", ") || "None" },
          ]}
        />
      </Card>

      <div className={styles.filterRow}>
        <div className={styles.filterFieldCompact}>
          <label className={styles.filterLabel} htmlFor="module-category">
            {t("Category")}
          </label>
          <Dropdown<string>
            id="module-category"
            size="sm"
            ariaLabel={t("Category")}
            value={category}
            onValueChange={setCategory}
            options={categories.map((item) => ({
              value: item,
              label: item === "all" ? t("All categories") : item,
            }))}
          />
        </div>
      </div>

      <div className={styles.moduleGrid}>
        {visible.map((module) => (
          <div key={module.id} className={styles.moduleCard} data-state={module.state}>
            <div className={styles.moduleHead}>
              <h3 className={styles.moduleName}>{module.name}</h3>
              <Badge tone={STATE_TONE[module.state]}>{module.stateLabel}</Badge>
            </div>
            <p className={styles.moduleDesc}>{module.description}</p>
            <div className={styles.moduleMeta}>
              <span>{t("Category")}: {module.category}</span>
              <span>
                {t("Requires")}: {module.dependencies.length > 0 ? module.dependencies.join(", ") : "No dependency"}
              </span>
              {module.dependents.length > 0 ? <span>{t("Enables")}: {module.dependents.join(", ")}</span> : null}
              <span>{t("Plan")}: {module.planRequirement}</span>
              {module.historyNote ? <span>{module.historyNote}</span> : null}
            </div>
            <div className={styles.cardActions}>
              {module.state === "enabled" ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabledReason="Disabling an active module requires an impact review and server confirmation; not available in this demo."
                >
                  {t("Disable module")}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant={module.state === "locked" ? "secondary" : "primary"}
                  onClick={() => {
                    setResult(null);
                    setSelected(module.id);
                  }}
                >
                  {t("Review activation")}
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>

      <Alert tone="info" title="Historical obligations">
        {data.note} Disabling a module pauses new activity but keeps purchased access, issued certificates and export
        obligations readable for the approved retention period.
      </Alert>

      <ConfirmDialog
        open={active !== null}
        title={active ? `Activate ${active.name}?` : "Activate module"}
        confirmLabel="Request activation"
        onCancel={() => setSelected(null)}
        onConfirm={() => void requestActivation()}
        pending={pending}
      >
        {active ? (
          <div className={styles.dialogForm}>
            <p>{active.description}</p>
            <DefinitionList
              items={[
                { label: "Current state", value: active.stateLabel },
                { label: "Requires", value: active.dependencies.join(", ") || "No dependency" },
                { label: "Plan", value: active.planRequirement },
                { label: "Dependents", value: active.dependents.join(", ") || "None" },
              ]}
            />
            <p className={styles.filterLabel}>Impact</p>
            <ul className={styles.bulletList} aria-label="Activation impact">
              {active.impact.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <Alert tone="warning" title="No activation in this demo">
              {data.activationDisabledReason}
            </Alert>
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
