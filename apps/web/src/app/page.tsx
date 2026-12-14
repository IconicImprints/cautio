import { Nav } from "@/components/Nav";
import { Hero } from "@/components/Hero";
import { Integrate } from "@/components/Integrate";
import { Features } from "@/components/Features";
import { HowItWorks } from "@/components/HowItWorks";
import { Limits } from "@/components/Limits";
import { Pricing } from "@/components/Pricing";
import { ClosingCta } from "@/components/ClosingCta";
import { Footer } from "@/components/Footer";

export default function Home() {
  return (
    <>
      <Nav />
      <main id="main" className="flex-1">
        <Hero />
        <Integrate />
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
