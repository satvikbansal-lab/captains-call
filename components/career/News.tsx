'use client';

import { useCareer } from '@/lib/career/store';

// News & Media: what the papers say, and what the fans say back.

const HANDLES = ['@cricketcrazy_22', '@thirdmanview', '@nets_at_7', '@sixhitter', '@pitchside_pooja', '@dotballdan'];

export default function NewsScreen({ onBack }: { onBack: () => void }) {
  const { career } = useCareer();
  if (!career) return null;
  return (
    <>
      <button className="cc-back" onClick={onBack}>‹ Home</button>
      <div className="sub">
        <div className="sub-head"><div><h3>News &amp; Media</h3><h1>The Cover Drive</h1></div><span className="dim small">Fictional outlet and journalists</span></div>
        <div className="cc-panel">
          {career.news.length === 0 && <div className="cc-empty" style={{ margin: 14 }}>No stories about you yet. Play a match and the press will notice.</div>}
          {career.news.map((n) => (
            <article key={n.id} className="news-item">
              <span className={`cc-tag ${n.tone === 'positive' ? 'green' : n.tone === 'negative' ? 'red' : ''}`}>{n.tone === 'positive' ? 'Praise' : n.tone === 'negative' ? 'Criticism' : 'Report'}</span>
              <h2 style={{ marginTop: 8 }}>{n.headline}</h2>
              <div className="by">{n.outlet} · {n.author} · Day {n.day}</div>
              <p>{n.body}</p>
              {n.fans && n.fans.length > 0 && (
                <div className="fans">
                  {n.fans.map((f, i) => <div className="fan" key={i}><b>{HANDLES[(i + n.headline.length) % HANDLES.length]}</b>{f}</div>)}
                </div>
              )}
            </article>
          ))}
        </div>
      </div>
    </>
  );
}
