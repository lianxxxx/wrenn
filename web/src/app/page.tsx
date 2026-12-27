import { MarkerFilters } from "@/components/blob-words";
import { Demo } from "@/components/demo";
import { Faq, faqs } from "@/components/faq";
import { DownloadCta } from "@/components/download-cta";
import { Hero } from "@/components/hero";
import { HowItWorks } from "@/components/how-it-works";
import { RevealOnScroll } from "@/components/reveal-on-scroll";
import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import { Templates } from "@/components/templates";
import { REPO_URL, SITE_URL } from "@/lib/links";

// Structured data (JSON-LD): tells Google this is a free Windows app and lists the FAQ,
// so search results can show "Free", "Windows" and the answers. Built from the same
// faqs list the page shows, so the two never drift apart.
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      name: "Wrenn",
      applicationCategory: "MultimediaApplication",
      operatingSystem: "Windows 10, Windows 11",
      description:
        "Free Windows app that turns app screenshots, logos and screen recordings into motion graphics promo videos, using a free AI or your own Claude or ChatGPT plan.",
      url: SITE_URL,
      downloadUrl: `${REPO_URL}/releases/latest`,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      license: "https://opensource.org/licenses/MIT",
    },
    {
      "@type": "Organization",
      name: "Wrenn",
      url: SITE_URL,
      logo: `${SITE_URL}/wrenn-logo.png`,
      sameAs: [REPO_URL],
    },
    {
      "@type": "FAQPage",
      mainEntity: faqs.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a || (item.steps ?? []).join(" ") },
      })),
    },
  ],
};

export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        // "<" is escaped so no text in the data can close the script tag early
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <MarkerFilters />
      <main className="p-sm md:p-md">
        {/* Hero card (inspo: Little Bloom): nav cloud and hero inside one rounded box.
            Only the hero gets a card; other sections sit on the page background. */}
        <div className="relative overflow-hidden rounded-[28px]">
          <SiteNav />
          <Hero />
        </div>
        <HowItWorks />
        <Demo />
        <Templates />
        <Faq />
        <DownloadCta />
      </main>
      <SiteFooter />
      <RevealOnScroll />
    </>
  );
}
