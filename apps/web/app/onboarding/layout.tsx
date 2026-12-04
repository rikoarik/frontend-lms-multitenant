import { MinimalShell } from "@/components/shell/PublicShell";

export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return (
    <MinimalShell title="Dexotic setup" exitHref="/" exitLabel="Exit setup">
      {children}
    </MinimalShell>
  );
}
