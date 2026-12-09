import { UNITS } from "./cheatsheets";

/**
 * The video gallery: one trusted place to watch for every unit we teach.
 *
 * Deliberately built out of channel-scoped searches rather than a list of
 * video ids, and the reason matters.
 *
 * A hardcoded id is a promise that a particular video still exists, is still
 * public, and still covers what we say it covers. We cannot keep that promise:
 * uploaders delete, re-cut and privatise videos, and a dead embed in a paid
 * product is worse than no gallery. Worse still, the only way to produce a
 * long list of ids quickly is to guess at them, and a plausible-looking id
 * that resolves to the wrong lecture — or to nothing — is the kind of invented
 * detail this project does not ship.
 *
 * A channel-scoped search cannot rot. It resolves when the student clicks it,
 * inside a channel we have chosen on purpose, so the worst case is a thin
 * result page rather than a broken player.
 *
 * `videoId` exists for the day someone sits down and verifies specific videos
 * one at a time. Any entry that gains one should gain a `verifiedOn` date with
 * it, so the next person knows how stale the check is. Nothing is pinned yet,
 * and nothing should be pinned on a guess.
 */
export type Channel = {
  id: string;
  name: string;
  /** Why this channel and not another. Shown to the student. */
  why: string;
  /**
   * YouTube channel id, when we actually have one. Stabler than a handle,
   * which an owner can change — but only set it if it has been seen in a
   * source, never reconstructed. A guessed id resolves to someone else's
   * channel, which is a worse failure than a handle that may one day move.
   */
  youtubeChannelId?: string;
  handle: string;
};

/**
 * Two sources, both free and both as close to the exam's authors as free
 * material gets. Khan Academy built its MCAT collection with the AAMC, which
 * is why it is the default for content; the AAMC's own channel is the better
 * place for how the exam itself works.
 *
 * Note for whoever extends this: Khan Academy's MCAT material lives on a
 * separate channel from the main Khan Academy one, and the main channel does
 * not carry it. Use the id below rather than searching for the name.
 */
export const CHANNELS: Record<string, Channel> = {
  khanMcat: {
    id: "khanMcat",
    name: "Khan Academy MCAT",
    why: "Built with the AAMC and free to watch. The deepest free library for the science sections.",
    youtubeChannelId: "UCDkK5wqSuwDlJ3_nl3rgdiQ",
    handle: "@KhanAcademyMCATprep",
  },
  aamc: {
    id: "aamc",
    name: "AAMC",
    why: "The people who write the exam, on how the exam works — format, timing and test day.",
    // Handle only: the channel is AAMCtoday, and its numeric id has not been
    // confirmed, so there is none here to be wrong.
    handle: "@AAMCtoday",
  },
};

export type VideoTopic = {
  /** Unit id from UNITS, so the gallery and the cheat sheets stay aligned. */
  unitId: number;
  /** What to search the channel for. Written in the channel's own vocabulary. */
  query: string;
  channel: keyof typeof CHANNELS;
  /** Set only after a person has watched it. Pair with verifiedOn. */
  videoId?: string;
  verifiedOn?: string;
};

/**
 * Queries are phrased the way the source channel titles its own videos, not
 * the way our units are named: searching Khan Academy for "Fluids, Waves &
 * Optics" finds nothing, while "fluids" and "sound" each find a shelf.
 */
export const TOPICS: VideoTopic[] = [
  { unitId: 1, query: "amino acids proteins biochemistry", channel: "khanMcat" },
  { unitId: 2, query: "enzyme kinetics inhibition", channel: "khanMcat" },
  { unitId: 3, query: "glycolysis citric acid cycle oxidative phosphorylation", channel: "khanMcat" },
  { unitId: 4, query: "DNA replication transcription translation", channel: "khanMcat" },
  { unitId: 5, query: "mendelian genetics inheritance", channel: "khanMcat" },
  { unitId: 6, query: "cell cycle mitosis meiosis membrane transport", channel: "khanMcat" },
  { unitId: 7, query: "cardiovascular respiratory renal physiology", channel: "khanMcat" },
  { unitId: 8, query: "immune system antibodies lymphocytes", channel: "khanMcat" },
  { unitId: 9, query: "bacteria viruses microbiology", channel: "khanMcat" },

  { unitId: 10, query: "acids bases titration buffers pH", channel: "khanMcat" },
  { unitId: 11, query: "thermodynamics enthalpy entropy reaction rate", channel: "khanMcat" },
  { unitId: 12, query: "solutions solubility equilibrium", channel: "khanMcat" },
  { unitId: 13, query: "organic chemistry functional groups reactions spectroscopy", channel: "khanMcat" },
  { unitId: 14, query: "electrochemistry redox galvanic cell", channel: "khanMcat" },
  { unitId: 15, query: "forces work energy torque mechanics", channel: "khanMcat" },
  { unitId: 16, query: "fluids sound light optics lenses", channel: "khanMcat" },
  { unitId: 17, query: "electrostatics circuits magnetism", channel: "khanMcat" },

  { unitId: 18, query: "classical operant conditioning learning", channel: "khanMcat" },
  { unitId: 19, query: "memory attention cognition language", channel: "khanMcat" },
  { unitId: 20, query: "sensation perception vision hearing", channel: "khanMcat" },
  { unitId: 21, query: "emotion motivation personality theories", channel: "khanMcat" },
  { unitId: 22, query: "psychological disorders depression schizophrenia", channel: "khanMcat" },
  { unitId: 23, query: "social psychology attitudes attribution conformity", channel: "khanMcat" },
  { unitId: 24, query: "social structure demographics inequality", channel: "khanMcat" },
  { unitId: 25, query: "research methods statistics confounding", channel: "khanMcat" },

  { unitId: 26, query: "critical analysis reasoning skills passage strategy", channel: "khanMcat" },
  { unitId: 27, query: "CARS question types reasoning beyond the text", channel: "khanMcat" },
  { unitId: 28, query: "CARS practice passage worked example", channel: "khanMcat" },
];

/**
 * Where to send a student for one topic.
 *
 * A pinned video wins when one exists; otherwise the channel's own search,
 * which is the whole point of the design above.
 */
export function watchUrl(topic: VideoTopic): string {
  if (topic.videoId) return `https://www.youtube.com/watch?v=${encodeURIComponent(topic.videoId)}`;
  return `${channelUrl(CHANNELS[topic.channel])}/search?query=${encodeURIComponent(topic.query)}`;
}

export function channelUrl(channel: Channel): string {
  return channel.youtubeChannelId
    ? `https://www.youtube.com/channel/${channel.youtubeChannelId}`
    : `https://www.youtube.com/${channel.handle}`;
}

export type GalleryEntry = VideoTopic & {
  unit: (typeof UNITS)[number];
  channelName: string;
  url: string;
  pinned: boolean;
};

/** Joined to UNITS so a unit renamed in one place cannot drift in the other. */
export function gallery(): GalleryEntry[] {
  return TOPICS.flatMap(topic => {
    const unit = UNITS.find(item => item.id === topic.unitId);
    // A topic pointing at a unit that no longer exists is dropped rather than
    // rendered half-built; the test below is what stops that reaching anyone.
    if (!unit) return [];
    return [{
      ...topic,
      unit,
      channelName: CHANNELS[topic.channel].name,
      url: watchUrl(topic),
      pinned: Boolean(topic.videoId),
    }];
  });
}
