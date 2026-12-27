import Root from "@/components/Root";
import { DESCRIPTION, FAQ, SITE_URL } from "@/lib/front";

const data = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", name: "SoundSea", url: SITE_URL },
    {
      "@type": "WebApplication",
      name: "SoundSea",
      url: SITE_URL,
      description: DESCRIPTION,
      applicationCategory: "MultimediaApplication",
      operatingSystem: "Any",
      image: `${SITE_URL}/logo.png`,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ],
};

export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }} />
      <Root />
    </>
  );
}
