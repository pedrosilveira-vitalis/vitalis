"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import MainNav from "@/components/MainNav";
import { SECTIONS } from "@/lib/cheatsheets";
import { CHANNELS, channelUrl, gallery } from "@/lib/videos";

/**
 * A watch-list for every unit we teach, pointing at free sources worth the time.
 *
 * No data fetching: the gallery is a static map from our units to channel
 * searches, so it renders instantly and works signed out. The links leave the
 * site rather than embedding a player, which keeps a deleted or privatised
 * video from showing up inside a paid product as a broken frame.
 */
export default function VideosPage() {
  const [tab, setTab] = useState<string>("all");
  const [query, setQuery] = useState("");
  const entries = useMemo(() => gallery(), []);

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return entries.filter(entry => {
      if (tab !== "all" && entry.unit.section !== tab) return false;
      if (!needle) return true;
      return `${entry.unit.title} ${entry.query}`.toLowerCase().includes(needle);
    });
  }, [entries, tab, query]);

  const tabs = [{ id: "all", label: "Everything" }, ...SECTIONS.map(section => ({ id: section.id, label: section.short }))];

  return (
    <div className="min-h-screen bg-[#f5f1ea] text-[#0c1a2e] font-sans relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-0 right-0 w-[900px] h-[500px] bg-[#245574] opacity-[0.05] blur-[120px] rounded-full -translate-y-1/3 translate-x-1/4" />
      </div>
      <div className="relative z-10">
        <MainNav badge="Video gallery" />

        <section className="px-10 pt-14 pb-8 border-b border-[#0c1a2e15]">
          <div className="font-sans text-[11px] tracking-[0.18em] uppercase opacity-60 mb-4 flex items-center gap-3">
            <span className="w-10 h-px bg-[#0c1a2e] opacity-40" />
            Video gallery
          </div>
          <h1 className="font-sans font-normal leading-[0.95] tracking-[-0.03em] text-[clamp(44px,5.5vw,80px)] max-w-4xl">
            Watch it <span className="italic font-light text-[#245574]">explained.</span>
          </h1>
          <p className="text-[15px] opacity-70 mt-4 max-w-xl leading-relaxed">
            Every unit in your plan, matched to a free video source worth your time. Nothing here costs anything,
            and the links open on YouTube.
          </p>
          <p className="font-sans text-[11px] tracking-[0.12em] uppercase opacity-50 mt-5">
            {entries.length} units covered
          </p>
        </section>

        <section className="px-10 py-10 grid sm:grid-cols-2 gap-5 max-w-4xl" aria-label="Where these come from">
          {Object.values(CHANNELS).map(channel => (
            <a
              key={channel.id}
              href={channelUrl(channel)}
              target="_blank"
              rel="noopener noreferrer"
              className="block bg-[#fcfaf6] border border-[#e0d9ce] rounded-xl p-6 hover:border-[#b9a592] transition-colors"
            >
              <p className="font-sans text-[11px] tracking-[0.14em] uppercase text-[#245574]">{channel.name}</p>
              <p className="text-[13px] opacity-70 mt-3 leading-relaxed">{channel.why}</p>
              <p className="font-sans text-[11px] tracking-[0.1em] uppercase opacity-50 mt-4">
                {channel.handle} <span aria-hidden="true">↗</span>
              </p>
            </a>
          ))}
        </section>

        <div className="px-10 pb-6 flex flex-wrap items-center gap-3 justify-between">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter by section">
            {tabs.map(item => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={
                  tab === item.id
                    ? "font-sans text-[11px] tracking-[0.1em] uppercase px-4 py-2.5 rounded-lg bg-[#245574] text-white border border-[#245574]"
                    : "font-sans text-[11px] tracking-[0.1em] uppercase px-4 py-2.5 rounded-lg bg-[#fcfaf6] border border-[#d5cec3] hover:bg-[#ece5da]"
                }
              >
                {item.label}
              </button>
            ))}
          </div>
          <label className="flex-1 min-w-[240px] max-w-sm">
            <span className="sr-only">Search topics</span>
            <input
              type="search"
              value={query}
              placeholder="Search a topic — enzymes, optics, memory…"
              onChange={event => setQuery(event.target.value)}
              className="w-full bg-white border border-[#d5cec3] rounded-lg px-4 py-2.5 text-[13px] text-[#0c1a2e] placeholder:opacity-50"
            />
          </label>
        </div>

        {shown.length === 0 ? (
          <p className="px-10 pb-16 text-[14px] opacity-70">
            Nothing matches &ldquo;{query}&rdquo;. Try a broader word, or browse a section above.
          </p>
        ) : (
          <ul className="px-10 pb-12 grid sm:grid-cols-2 lg:grid-cols-3 gap-4 max-w-6xl list-none">
            {shown.map(entry => (
              <li key={entry.unitId} className="bg-[#fcfaf6] border border-[#e0d9ce] rounded-xl p-5 flex flex-col">
                <p className="font-sans text-[10px] tracking-[0.14em] uppercase opacity-50">
                  Unit {entry.unit.number} · {SECTIONS.find(section => section.id === entry.unit.section)?.short}
                </p>
                <h2 className="text-[15px] font-semibold mt-2 leading-snug">{entry.unit.title}</h2>
                <p className="text-[12px] opacity-60 mt-2 leading-relaxed flex-1">{entry.query}</p>
                <div className="flex items-center justify-between gap-3 mt-4 pt-3 border-t border-[#e9e3d9]">
                  <a
                    href={entry.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-sans text-[11px] font-semibold text-[#245574] hover:underline"
                  >
                    Watch <span aria-hidden="true">↗</span>
                  </a>
                  <Link href={`/cheatsheets/${entry.unit.section}`} className="font-sans text-[11px] opacity-60 hover:underline">
                    Cheat sheet
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}

        <footer className="px-10 py-10 border-t border-[#0c1a2e15] max-w-3xl">
          <p className="text-[12px] opacity-60 leading-relaxed">
            Each link opens a search inside the channel rather than one fixed video, on purpose: uploaders delete
            and re-cut videos, and a link that still works is worth more than one that pointed at a particular
            upload last year.
          </p>
          <p className="text-[12px] opacity-60 leading-relaxed mt-3">
            Vitalis is not affiliated with Khan Academy or the AAMC, and we neither host nor control what is on
            their channels. MCAT is a programme of the AAMC.
          </p>
        </footer>
      </div>
    </div>
  );
}
