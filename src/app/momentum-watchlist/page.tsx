import type { Metadata } from "next";
import Link from "next/link";
import Header from "@/components/common/Header";
import Footer from "@/components/common/Footer";
import styles from "./Momentum.module.css";

export const metadata: Metadata = {
  title: "Momentum Watchlist | Peak and Panic",
  description: "Explore Momentum Radar and the planned Long-Term Compounders research screen.",
};

export default function MomentumWatchlistPage() {
  return <div className={`page ${styles.page}`}><Header /><main className={styles.main}>
    <Link href="/#offerings" className={styles.breadcrumb}>← All offerings</Link>
    <div className={styles.hero}><p className={styles.eyebrow}>Momentum Watchlist</p><h1 className={styles.title}>Spot the move <span className={styles.accent}>before it becomes the story.</span></h1><p className={styles.intro}>Explore unusual price, volume and relative-strength signals across Indian markets through a transparent research screen.</p></div>
    <div className={styles.choices} aria-label="Choose a research screen">
      <article className={`${styles.choice} ${styles.choiceActive}`}><span className={styles.tag}>Active feature</span><h2>Momentum Radar</h2><h3>Find stocks already proving strength.</h3><p>A systematic technical screen for Indian stocks showing price strength, trend alignment, breakout proximity and controlled volatility.</p><Link href="/momentum-watchlist/radar" className={styles.action}>Explore Momentum Radar →</Link></article>
      <article className={styles.choice}><span className={styles.tag}>Coming soon</span><h2>Long-Term Compounders</h2><h3>Find businesses built for durable wealth creation.</h3><p>A future fundamental screen for businesses with consistent growth, strong returns, sensible leverage and durable cash generation.</p><details><summary>Why it is not available yet</summary><p>A validated company-level fundamental-data contract is not connected. No businesses or financial results are shown until that source is verified.</p></details></article>
    </div>
    <p className={styles.disclaimer}>Market intelligence screen — not investment advice.</p>
  </main><Footer /></div>;
}
