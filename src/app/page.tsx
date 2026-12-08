import Header from "@/components/common/Header";
import Footer from "@/components/common/Footer";
import ParticleCanvas from "@/components/home/ParticleCanvas";
import HeroMarkets from "@/components/home/HeroMarkets";
import Offerings from "@/components/home/Offerings";
import ResearchBanner from "@/components/home/ResearchBanner";
import CinematicIntro from "@/components/home/CinematicIntro";
import SmoothScroll from "@/components/home/SmoothScroll";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ demo?: string | string[] }> }) {
  const params = await searchParams;
  const demo = Object.prototype.hasOwnProperty.call(params, "demo");
  return (
    <SmoothScroll>
      <div className="page home-page">
        <Header />
        <main>
          <CinematicIntro />
          <div className="hero-wrap" id="live-intelligence">
            <ParticleCanvas />
            <section className="hero-copy">
              <h2>
                The world moves markets.
                <br />
                We explain why.
              </h2>
              <p>
                Global economics, Indian markets and fundamental research, built for investors who want to understand what&apos;s happening beneath the headlines.
              </p>
            </section>
            <HeroMarkets demo={demo} />
          </div>
          <Offerings />
          <ResearchBanner />
        </main>
        <Footer />
      </div>
    </SmoothScroll>
  );
}
