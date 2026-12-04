"use client";

import Link from "next/link";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { useScreenData } from "@/lib/api/context";
import { useT } from "@/lib/i18n/provider";
import type { MarketingPayload, PresetKey, TemplateCardVM } from "@/lib/api/types";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { Icon } from "@/components/ui/icons";
import { PROOF_ICONS, SECTOR_PREVIEW } from "./sectorPresets";
import { useMarketingMotion } from "./useMarketingMotion";
import styles from "./marketing.module.css";

const ACTIVITY_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export function MarketingScreen() {
  const { data, status, error, reload } = useScreenData("ON-01");

  if (status === "loading") {
    return (
      <div className={styles.loading}>
        <LoadingState label="Loading product overview" rows={6} />
      </div>
    );
  }

  if (status === "error" || !data) {
    return (
      <div className={styles.loading}>
        <ErrorState code={error?.code ?? "error"} message={error?.message} onRetry={reload} />
      </div>
    );
  }

  return <MarketingContent data={data} />;
}

function MarketingContent({ data }: { data: MarketingPayload }) {
  const t = useT();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const defaultSector: PresetKey = data.templates[0]?.key ?? "school";
  const [activeSector, setActiveSector] = useState<PresetKey>(defaultSector);
  const [openFaq, setOpenFaq] = useState<number>(0);

  useMarketingMotion(rootRef);

  const selectedTemplate: TemplateCardVM | undefined =
    data.templates.find((item) => item.key === activeSector) ?? data.templates[0];
  const preview = SECTOR_PREVIEW[activeSector];
  const trialDays = data.plans[0]?.trialDays ?? 14;

  const handleSectorKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number, vertical = false) => {
    const count = data.templates.length;
    if (count === 0) return;
    const prevKey = vertical ? "ArrowUp" : "ArrowLeft";
    const nextKey = vertical ? "ArrowDown" : "ArrowRight";

    let nextIndex: number | null = null;
    if (event.key === nextKey) nextIndex = (index + 1) % count;
    else if (event.key === prevKey) nextIndex = (index - 1 + count) % count;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = count - 1;

    if (nextIndex !== null) {
      event.preventDefault();
      const target = data.templates[nextIndex];
      if (target) setActiveSector(target.key);
    }
  };

  return (
    <div ref={rootRef} className={styles.page}>
      {/* SECTION 1: Poster Headline + Apple Hardware Workspace Stage + Floating Liquid Glass Sector Dock */}
      <section className={styles.heroBand} aria-labelledby="hero-title">
        <div className={styles.heroGlow} aria-hidden="true" />
        <div className={styles.container}>
          <div className={styles.heroHeader}>
            <h1 id="hero-title" className={styles.heroTitle} data-hero-settle>
              {data.headline}
            </h1>

            <div className={styles.heroMetaGrid} data-hero-settle>
              <div className={styles.heroCopyCol}>
                <p className={styles.heroSub}>{data.subhead}</p>
                <p className={styles.heroNote}>
                  {t("No card, email or real tenant is created. Every organization, user and price in this demo is synthetic.")}
                </p>
              </div>

              <div className={styles.heroActionCol}>
                <Link href="/onboarding/setup" className={styles.primaryAction}>
                  <span className={styles.actionFill} aria-hidden="true" />
                  <span className={styles.actionInner}>
                    <span>{t("Start a {days}-day demo trial", { days: trialDays })}</span>
                    <Icon name="arrow-right" size={20} className={styles.actionArrow} />
                  </span>
                </Link>

                <Link href="/auth/sign-in" className={styles.secondaryAction}>
                  <span className={styles.rollText}>
                    <span>{t("Sign in to a workspace")}</span>
                    <span aria-hidden="true">{t("Sign in to a workspace")}</span>
                  </span>
                </Link>
              </div>
            </div>
          </div>

          <div className={styles.stageCluster} data-hero-settle>
            <div
              id="hero-workspace-panel"
              role="tabpanel"
              data-hero-stage
              className={styles.stageFrame}
              aria-label={`Illustrative ${selectedTemplate?.label ?? "workspace"} preview`}
            >
              <div className={styles.stageSheen} data-stage-sheen aria-hidden="true" />

              <div className={styles.stageChrome}>
                <div className={styles.stageOrg}>
                  <span className={styles.stageMonogram}>{preview.orgInitials}</span>
                  <span className={styles.stageOrgName}>{preview.orgName}</span>
                </div>
                <span className={styles.stageDomain}>{preview.domainLabel}</span>
                <span className={styles.stageBadge}>{t("Illustrative · synthetic")}</span>
              </div>

              <div key={activeSector} className={styles.stageBody}>
                <aside className={styles.stageRail} aria-hidden="true">
                  <span className={styles.stageRailGroup}>{selectedTemplate?.label ?? "Workspace"}</span>
                  {preview.navItems.map((item) => (
                    <span
                      key={item.label}
                      className={styles.stageRailItem}
                      data-active={item.active ? "true" : "false"}
                    >
                      <Icon name={item.icon} size={16} />
                      <span>{item.label}</span>
                    </span>
                  ))}
                </aside>

                <div className={styles.stageCenter}>
                  <div className={styles.stageGreetingRow}>
                    <div>
                      <span className={styles.stageContext}>{preview.statusLabel}</span>
                      <p className={styles.stageGreeting}>{preview.greeting}</p>
                    </div>
                    <span className={styles.stageStatus}>{t("Trial once verified")}</span>
                  </div>

                  <div className={styles.stageMetrics}>
                    {preview.metrics.map((metric) => (
                      <div key={metric.label} className={styles.stageMetricCard}>
                        <span className={styles.stageMetricLabel}>{metric.label}</span>
                        <strong className={styles.stageMetricValue}>{metric.value}</strong>
                        <span className={styles.stageMetricNote}>{metric.note}</span>
                      </div>
                    ))}
                  </div>

                  <div className={styles.stageLowerSplit}>
                    <div className={styles.stageChartPanel}>
                      <div className={styles.stagePanelHead}>
                        <span className={styles.stagePanelTitle}>{preview.activityLabel}</span>
                      </div>
                      <div className={styles.stageBars} aria-hidden="true">
                        {preview.activityBars.map((bar, idx) => (
                          <div key={ACTIVITY_DAYS[idx]} className={styles.stageBarCol}>
                            <div className={styles.stageBarTrack}>
                              <span
                                className={styles.stageBarFill}
                                data-peak={idx === 4 ? "true" : "false"}
                                style={{ transform: `scaleY(${bar / 100})` }}
                              />
                            </div>
                            <span className={styles.stageBarDay}>{ACTIVITY_DAYS[idx]}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className={styles.stageAgendaPanel}>
                      <div className={styles.stagePanelHead}>
                        <span className={styles.stagePanelTitle}>Today&rsquo;s queue</span>
                      </div>
                      <div className={styles.stageAgendaList}>
                        {preview.agenda.map((row) => (
                          <div key={row.title} className={styles.stageAgendaRow}>
                            <div className={styles.stageAgendaCopy}>
                              <span className={styles.stageAgendaTitle}>{row.title}</span>
                              <span className={styles.stageAgendaMeta}>{row.meta}</span>
                            </div>
                            <span className={row.accent ? styles.stageTagAccent : styles.stageTagMuted}>
                              {row.tag}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {selectedTemplate ? (
                  <aside className={styles.stageSchemaRail} aria-label="Live canonical terminology mapping">
                    <div className={styles.stageSchemaHead}>
                      <span className={styles.stagePanelTitle}>Live vocabulary</span>
                      <span className={styles.stageSchemaCount}>{selectedTemplate.defaultModules.length} modules</span>
                    </div>
                    <dl className={styles.stageTermList}>
                      {Object.entries(selectedTemplate.terminology).map(([canonical, label]) => (
                        <div key={canonical} className={styles.stageTermRow}>
                          <dt>{canonical}</dt>
                          <dd>{label}</dd>
                        </div>
                      ))}
                    </dl>
                    <p className={styles.stageFootnote}>Illustrative values. Not real learner or institution data.</p>
                  </aside>
                ) : null}
              </div>
            </div>

            {/* Apple Liquid Glass Floating Sector Dock */}
            <div className={styles.dockWrap}>
              <div className={styles.liquidDock} role="tablist" aria-label="Switch live sector workspace preview">
                {data.templates.map((template, index) => {
                  const meta = SECTOR_PREVIEW[template.key];
                  const active = template.key === activeSector;
                  return (
                    <button
                      key={template.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      aria-controls="hero-workspace-panel"
                      className={styles.dockItem}
                      data-active={active ? "true" : "false"}
                      onClick={() => setActiveSector(template.key)}
                      onKeyDown={(event) => handleSectorKeyDown(event, index, false)}
                    >
                      <Icon name={meta.icon} size={16} />
                      <span>{meta.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: Editorial Manifesto + Ruled Proof Ledger (asymmetric, zero uniform cards) */}
      <section id="architecture" className={styles.ledgerBand} aria-labelledby="architecture-title">
        <div className={styles.container}>
          <div className={styles.ledgerGrid}>
            <div className={styles.ledgerAside} data-reveal-item>
              <h2 id="architecture-title" className={styles.statementTitle}>
                One engine underneath. Zero leakage between tenants.
              </h2>
              <p className={styles.ledgerIntro}>
                Every workspace runs on the same permission boundaries, audit trail and course engine, while adapting
                defaults and labels to the institution.
              </p>
            </div>

            <div className={styles.ledgerRows}>
              {data.proofPoints.map((point, index) => (
                <article key={point.title} className={styles.ledgerRow} data-reveal-item>
                  <span className={styles.ledgerIcon} aria-hidden="true">
                    <Icon name={PROOF_ICONS[index] ?? "shield"} size={24} />
                  </span>
                  <div className={styles.ledgerRowCopy}>
                    <h3 className={styles.ledgerRowTitle}>{point.title}</h3>
                    <p className={styles.ledgerRowDetail}>{point.detail}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: Full-Bleed Obsidian Engine Stage (Apple Pro dark architectural showcase) */}
      <section
        id="templates"
        data-obsidian-stage
        className={styles.obsidianBand}
        aria-labelledby="templates-title"
      >
        <div className={styles.obsidianSheen} data-obsidian-sheen aria-hidden="true" />
        <div className={styles.container}>
          <div className={styles.obsidianHead} data-reveal-item>
            <h2 id="templates-title" className={styles.obsidianTitle}>
              Six sectors, one product, no forks.
            </h2>
            <p className={styles.obsidianLead}>
              Templates change defaults, terminology and enabled modules. Canonical IDs, permissions and the data model
              stay identical across every workspace.
            </p>
          </div>

          <div className={styles.obsidianGrid} data-reveal-item>
            <div
              className={styles.sectorIndex}
              role="tablist"
              aria-label="Inspect organization sector blueprints"
              aria-orientation="vertical"
            >
              {data.templates.map((template, index) => {
                const active = template.key === selectedTemplate?.key;
                const meta = SECTOR_PREVIEW[template.key];
                return (
                  <button
                    key={template.key}
                    type="button"
                    role="tab"
                    id={`sector-tab-${template.key}`}
                    aria-selected={active}
                    aria-controls="sector-detail-panel"
                    className={styles.indexRow}
                    data-active={active ? "true" : "false"}
                    onClick={() => setActiveSector(template.key)}
                    onKeyDown={(event) => handleSectorKeyDown(event, index, true)}
                  >
                    <span className={styles.indexIcon} aria-hidden="true">
                      <Icon name={meta.icon} size={20} />
                    </span>
                    <span className={styles.indexCopy}>
                      <span className={styles.indexTitle}>{template.label}</span>
                      <span className={styles.indexBest}>{template.bestFor}</span>
                    </span>
                    <span className={styles.indexCount}>{template.defaultModules.length} modules</span>
                  </button>
                );
              })}
            </div>

            {selectedTemplate ? (
              <article
                key={selectedTemplate.key}
                id="sector-detail-panel"
                role="tabpanel"
                aria-labelledby={`sector-tab-${selectedTemplate.key}`}
                className={styles.specimenCard}
              >
                <div className={styles.specimenTop}>
                  <div>
                    <p className={styles.specimenBest}>Designed for {selectedTemplate.bestFor.toLowerCase()}</p>
                    <h3 className={styles.specimenTitle}>{selectedTemplate.label}</h3>
                  </div>
                  <span className={styles.specimenPill}>{selectedTemplate.defaultModules.length} active defaults</span>
                </div>

                <p className={styles.specimenDesc}>{selectedTemplate.description}</p>

                <div className={styles.specimenBlock}>
                  <h4 className={styles.specimenLabel}>Canonical ID to sector vocabulary</h4>
                  <dl className={styles.specimenTerms}>
                    {Object.entries(selectedTemplate.terminology).map(([canonical, label]) => (
                      <div key={canonical} className={styles.specimenTermCell}>
                        <dt>{canonical}</dt>
                        <dd>{label}</dd>
                      </div>
                    ))}
                  </dl>
                </div>

                <div className={styles.specimenBlock}>
                  <h4 className={styles.specimenLabel}>Default module stack</h4>
                  <ul className={styles.specimenModules} aria-label={`${selectedTemplate.label} default modules`}>
                    {selectedTemplate.defaultModules.map((mod) => (
                      <li key={mod} className={styles.specimenModuleChip}>
                        <Icon name="check" size={16} />
                        <span>{mod}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className={styles.specimenFooter}>
                  <Link href="/onboarding/setup" className={styles.obsidianAction}>
                    <span className={styles.obsidianActionFill} aria-hidden="true" />
                    <span className={styles.actionInner}>
                      <span>Configure a {selectedTemplate.label.toLowerCase()} workspace</span>
                      <Icon name="arrow-right" size={20} className={styles.actionArrow} />
                    </span>
                  </Link>
                </div>
              </article>
            ) : null}
          </div>
        </div>
      </section>

      {/* SECTION 4: Architectural Plans Comparison (porcelain flanks + Obsidian Pro centerpiece) */}
      <section id="plans" className={styles.plansBand} aria-labelledby="plans-title">
        <div className={styles.container}>
          <div className={styles.plansHead} data-reveal-item>
            <h2 id="plans-title" className={styles.statementTitle}>
              Start small, add branches and modules later.
            </h2>
            <p className={styles.pricingNote}>{data.pricingNote}</p>
          </div>

          <div className={styles.planGrid}>
            {data.plans.map((plan) => (
              <article
                key={plan.id}
                data-reveal-item
                className={plan.highlighted ? styles.planFeatured : styles.planStandard}
              >
                <div className={styles.planTop}>
                  <div className={styles.planTitleRow}>
                    <h3 className={styles.planName}>{plan.name}</h3>
                    {plan.highlighted ? <span className={styles.planTag}>Most evaluated</span> : null}
                  </div>
                  <p className={styles.planAudience}>{plan.audience}</p>
                  <p className={styles.planPrice}>
                    {plan.priceLabel}
                    <span>{plan.priceNote}</span>
                  </p>
                </div>

                <div className={styles.planBody}>
                  <ul className={styles.planFeatures}>
                    {plan.features.map((feature) => (
                      <li key={feature}>
                        <Icon name="check" size={16} />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                  <ul className={styles.planLimits}>
                    {plan.limits.map((limit) => (
                      <li key={limit}>{limit}</li>
                    ))}
                  </ul>
                </div>

                <div className={styles.planFooter}>
                  <Link
                    href="/onboarding/setup"
                    className={plan.highlighted ? styles.planCtaFeatured : styles.planCtaStandard}
                  >
                    <span className={plan.highlighted ? styles.obsidianActionFill : styles.actionFill} aria-hidden="true" />
                    <span className={styles.actionInner}>
                      <span>{plan.ctaLabel}</span>
                      <Icon name="arrow-right" size={16} className={styles.actionArrow} />
                    </span>
                  </Link>
                  <p className={styles.planTrial}>Trial length shown: {plan.trialDays} days · example terms</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 5: Sticky Editorial Split FAQ (pure hairline list, zero box-in-box) */}
      <section id="faq" className={styles.faqBand} aria-labelledby="faq-title">
        <div className={styles.container}>
          <div className={styles.faqGrid}>
            <div className={styles.faqAside} data-reveal-item>
              <h2 id="faq-title" className={styles.statementTitle}>
                What this demonstration does, and does not, do.
              </h2>
              <p className={styles.faqLead}>
                Every screen runs on deterministic synthetic data so teams can verify roles, workflows and system
                states before provisioning backend services.
              </p>
              <p className={styles.faqInlineLinks}>
                Inspect deterministic states:{" "}
                <Link href="/status/access" className={styles.inlineLink}>
                  Access states
                </Link>{" "}
                and{" "}
                <Link href="/status/recovery" className={styles.inlineLink}>
                  recovery states
                </Link>
                .
              </p>
            </div>

            <div className={styles.faqList} data-reveal-item>
              {data.faqs.map((faq, index) => (
                <FaqRow
                  key={faq.question}
                  question={faq.question}
                  answer={faq.answer}
                  open={openFaq === index}
                  onToggle={() => setOpenFaq((current) => (current === index ? -1 : index))}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 6: Focused Finale CTA Band */}
      <section className={styles.finaleBand} aria-labelledby="closing-title">
        <div className={styles.container}>
          <div className={styles.finaleCard} data-reveal-item>
            <div className={styles.finaleCopy}>
              <h2 id="closing-title" className={styles.finaleTitle}>
                Walk through workspace setup locally.
              </h2>
              <p className={styles.finaleDesc}>
                Choose a sector preset, configure branches and review trial terms in the interactive setup flow, or sign
                in with a seeded demo persona.
              </p>
            </div>
            <div className={styles.finaleActions}>
              <Link href="/onboarding/setup" className={styles.primaryAction}>
                <span className={styles.actionFill} aria-hidden="true" />
                <span className={styles.actionInner}>
                  <span>Start a {trialDays}-day demo trial</span>
                  <Icon name="arrow-right" size={20} className={styles.actionArrow} />
                </span>
              </Link>
              <Link href="/auth/sign-in" className={styles.secondaryAction}>
                <span className={styles.rollText}>
                  <span>Sign in with demo persona</span>
                  <span aria-hidden="true">Sign in with demo persona</span>
                </span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function FaqRow({
  question,
  answer,
  open,
  onToggle,
}: {
  question: string;
  answer: string;
  open: boolean;
  onToggle: () => void;
}) {
  const panelId = useId();
  const buttonId = useId();

  return (
    <div className={styles.faqItem} data-open={open ? "true" : "false"}>
      <h3 className={styles.faqHeading}>
        <button
          id={buttonId}
          type="button"
          className={styles.faqTrigger}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
        >
          <span>{question}</span>
          <span className={styles.faqPlus} aria-hidden="true">
            <Icon name="plus" size={20} />
          </span>
        </button>
      </h3>
      <div id={panelId} role="region" aria-labelledby={buttonId} className={styles.faqPanelWrap}>
        <div className={styles.faqPanelInner}>
          <p className={styles.faqAnswer}>{answer}</p>
        </div>
      </div>
    </div>
  );
}
