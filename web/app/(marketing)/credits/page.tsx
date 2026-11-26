import type { Metadata } from "next";
import Link from "next/link";
import { SiteNav } from "../../_components/sections/site-nav";
import { SiteFooter } from "../../_components/sections/site-footer";
import { Container } from "../../_components/ui/container";
import {
  CREDITS_REGISTRY,
  type CreditCategory,
} from "../../_lib/credits-registry";
import { getGitHubStars, SITE } from "../../_lib/site";

export const metadata: Metadata = {
  title: "Credits, Permissions & Licences",
  description:
    "Upstream open-source foundations, Bible translations, regional Scripture archives, audio streams, and fonts used with permission or under licence in Lifestone.",
  alternates: {
    canonical: "/credits/",
  },
};

const CATEGORY_LABELS: Record<CreditCategory, string> = {
  software: "Open-Source Software",
  "bible-translation": "Bundled Bible Translations",
  "scripture-archive": "Regional Scripture Archive",
  "audio-scripture": "Streaming Audio & Timestamps",
  "open-license-packs": "Open-Licence Regional Packs",
  typography: "Scripture Typography",
};

export default async function CreditsPage() {
  const stars = await getGitHubStars();

  return (
    <>
      <SiteNav stars={stars} />
      <main className="py-16 sm:py-24">
        <Container>
          <div className="mx-auto max-w-4xl space-y-12">
            <header className="space-y-4 border-b border-border pb-8">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
                Attribution &amp; Open Licensing
              </p>
              <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-5xl">
                Credits, Permissions &amp; Licences
              </h1>
              <p className="max-w-3xl text-base leading-7 text-muted-foreground sm:text-lg">
                {SITE.name} is free, open-source church presentation software. Every
                upstream software codebase, Bible translation, regional Scripture pack,
                streaming audio feed, and font listed below is{" "}
                <strong className="font-medium text-foreground">
                  used with permission or under licence
                </strong>{" "}
                in strict accordance with its copyright and licence terms. No third-party
                organisation listed here endorses {SITE.name}.
              </p>
              <div className="pt-2">
                <Link
                  href="/"
                  className="text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground"
                >
                  ← Back to {SITE.name} Home
                </Link>
              </div>
            </header>

            <section aria-label="Registered credits and licences" className="space-y-6">
              {CREDITS_REGISTRY.map((entry) => (
                <article
                  key={entry.id}
                  id={entry.id}
                  className="rounded-2xl border border-border bg-white/[0.02] p-6 sm:p-8 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <h2 className="text-xl font-semibold tracking-tight text-foreground">
                        {entry.name}
                      </h2>
                      <p className="text-sm text-muted-foreground">{entry.whatWeUse}</p>
                    </div>
                    <span className="rounded-full border border-border-strong px-3 py-1 text-xs text-muted-foreground">
                      {CATEGORY_LABELS[entry.category]}
                    </span>
                  </div>

                  <p className="text-sm leading-6 text-foreground/90">{entry.creditText}</p>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs text-muted-foreground">
                    <span>
                      <strong className="font-medium text-foreground">
                        Licence / Permission:
                      </strong>{" "}
                      {entry.howLicensedOrPermitted}
                    </span>

                    <div className="flex flex-wrap items-center gap-4">
                      {entry.licenseUrl && entry.licenseUrl !== entry.url && (
                        <a
                          href={entry.licenseUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline underline-offset-4 transition-colors hover:text-foreground"
                        >
                          {entry.licenseName} ↗
                        </a>
                      )}
                      <a
                        href={entry.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline underline-offset-4 transition-colors hover:text-foreground"
                      >
                        Official Source ↗
                      </a>
                      {entry.secondaryUrl && (
                        <a
                          href={entry.secondaryUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline underline-offset-4 transition-colors hover:text-foreground"
                        >
                          {entry.secondaryUrlLabel ?? "Additional Source"} ↗
                        </a>
                      )}
                    </div>
                  </div>

                  {entry.fullNoticeText && (
                    <div className="rounded-xl border border-border bg-black/40 p-4">
                      <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Verbatim Licence &amp; Copyright Notice
                      </p>
                      <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-muted-foreground">
                        {entry.fullNoticeText}
                      </pre>
                    </div>
                  )}
                </article>
              ))}
            </section>
          </div>
        </Container>
      </main>
      <SiteFooter />
    </>
  );
}
