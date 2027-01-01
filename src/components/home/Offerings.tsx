import Link from "next/link";

const offerings = [
  { title: "The world doesn’t trade in isolation", description: "Understand the global forces shaping investment markets, from interest rates and inflation to currencies, commodities, geopolitics and global capital flows.", image: "/images/torn-dollar-bill-cool-cyan.png", alt: "Torn pieces of a US dollar bill in cool cyan tones", available: false },
  { title: "India Beyond the Index", description: "Track the trends shaping Indian equities, from earnings and valuations to sectors, liquidity, FII flows and the economic forces driving the market.", href: "/india-markets", image: "/images/cyan-india-waterfront-gateway.png", alt: "Cyan India poster showing the Gateway of India, Mumbai waterfront and boats", available: true },
  { title: "Spot the move before it becomes the story.", description: "A systematic watchlist tracking stocks showing unusual price, volume and relative-strength signals, helping you identify emerging momentum across Indian markets.", href: "/momentum-watchlist", image: "/images/white-queen-shattered-king.png", alt: "White chess queen beside a shattered black king on a chessboard", available: true, cta: "Explore Momentum Watchlist" },
];

export default function Offerings() {
  return <><h2 className="section-title" id="offerings">{offerings.length === 3 ? "Three" : offerings.length} ways to understand Markets</h2><p className="offerings-caption">Section artwork is illustrative and does not show live market data.</p>
    {offerings.map((item, index) => <section key={item.title} className={`offer ${index === 1 ? "offer--2" : `offer--${index + 1}`}`}>
      {item.available && item.href
        ? <Link href={item.href} className="offer__link" aria-label={item.title}><img src={item.image} alt={item.alt} className={index === 1 ? "offer__india-image" : undefined} loading={index === 1 ? "lazy" : undefined} decoding={index === 1 ? "async" : undefined} /></Link>
        : <div className="offer__img"><img src={item.image} alt={item.alt} /></div>}
      <div className="offer__copy"><h3>{item.title}</h3><p>{item.description}</p>{item.cta && item.href && <Link href={item.href} className="offer__status">{item.cta}</Link>}{!item.available && <span className="offer__status">Coming soon</span>}</div>
    </section>)}
  </>;
}
