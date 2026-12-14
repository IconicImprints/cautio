import { AnnouncementBar } from "@/components/AnnouncementBar";
import { Nav } from "@/components/Nav";
import { Hero } from "@/components/Hero";
import { Integration } from "@/components/Integration";
import { ProductWindow } from "@/components/ProductWindow";
import { Features } from "@/components/Features";
import { HowItWorks } from "@/components/HowItWorks";
import { Limits } from "@/components/Limits";
import { Pricing } from "@/components/Pricing";
import { ClosingCta } from "@/components/ClosingCta";
import { Footer } from "@/components/Footer";

export default function Home() {
  return (
    <>
      <AnnouncementBar />
      <Nav />
      <main id="main" className="flex-1">
        <Hero />
        <Integration />
        <ProductWindow />
        <Features />
        <HowItWorks />
        <Limits />
        <Pricing />
        <ClosingCta />
      </main>
      <Footer />
    </>
  );
}
