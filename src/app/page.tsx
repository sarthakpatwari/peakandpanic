import EnergySphere from "@/components/home/EnergySphere";
import Header from "@/components/common/Header";
import Footer from "@/components/common/Footer";
import HeroMarkets from "@/components/home/HeroMarkets";
import Offerings from "@/components/home/Offerings";
import ResearchBanner from "@/components/home/ResearchBanner";
import styles from "@/components/home/CinematicHero.module.css";


export default async function HomePage({ searchParams }: { searchParams: Promise<{ demo?: string | string[] }> }) {
  const params = await searchParams;
  const demo = Object.prototype.hasOwnProperty.call(params, "demo");
  return (
    <div className="page home-page">
      <Header />
      <main>
        <section className={styles.hero} id="live-intelligence" aria-labelledby="hero-title">
          <p className={styles.eyebrow} data-hero="eyebrow">FINANCIAL INTELLIGENCE</p>
          <h1 className={styles.headline} id="hero-title">
            <span className={styles.opening} data-hero="line1">The world moves markets.</span>{" "}
            <span className={styles.answer} data-hero="line2">We explain why.</span>
          </h1>
          <div className={styles.visual} data-hero="sphere"><EnergySphere /></div>
          <p className={styles.supporting} data-hero="copy">
            Global economics, Indian markets and fundamental research, built for investors who want to understand what’s happening beneath the headlines.
          </p>
        </section>
        <div className="hero-wrap">
          <HeroMarkets demo={demo} />
        </div>
        <Offerings />
        <ResearchBanner />
      </main>
      <Footer />
    </div>
  );
}
