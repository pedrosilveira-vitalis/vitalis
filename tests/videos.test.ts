import test from "node:test";
import assert from "node:assert/strict";
import { UNITS } from "../lib/cheatsheets";
import { CHANNELS, TOPICS, channelUrl, gallery, watchUrl } from "../lib/videos";

test("every unit we teach has somewhere to watch", () => {
  const covered = new Set(TOPICS.map(topic => topic.unitId));
  const uncovered = UNITS.filter(unit => !covered.has(unit.id));
  assert.deepEqual(
    uncovered.map(unit => `${unit.id} ${unit.title}`),
    [],
    "a unit with no video topic shows a student a gap in the plan",
  );
});

test("no topic points at a unit that does not exist", () => {
  // gallery() drops an orphan rather than rendering half a card, so without
  // this the symptom would be a card quietly missing from the page.
  assert.equal(gallery().length, TOPICS.length);
  for (const topic of TOPICS) {
    assert.ok(UNITS.some(unit => unit.id === topic.unitId), `topic for unit ${topic.unitId} has no unit`);
  }
});

test("each unit appears once, so the gallery has no duplicate cards", () => {
  const ids = TOPICS.map(topic => topic.unitId);
  assert.equal(new Set(ids).size, ids.length);
});

test("every topic names a channel we have described", () => {
  for (const topic of TOPICS) {
    assert.ok(CHANNELS[topic.channel], `unknown channel ${topic.channel}`);
  }
});

/**
 * The whole design rests on not inventing video ids. A plausible-looking id
 * resolves to someone else's video or to nothing at all, and either is worse
 * than a search link — so a pinned id has to come with the date a person
 * actually watched it.
 */
test("a pinned video carries the date it was verified", () => {
  for (const topic of TOPICS.filter(item => item.videoId)) {
    assert.match(
      topic.verifiedOn ?? "",
      /^\d{4}-\d{2}-\d{2}$/,
      `unit ${topic.unitId} pins a video id but records no verification date`,
    );
  }
});

test("links are https and stay on youtube", () => {
  for (const topic of TOPICS) {
    const url = new URL(watchUrl(topic));
    assert.equal(url.protocol, "https:");
    assert.equal(url.hostname, "www.youtube.com");
  }
  for (const channel of Object.values(CHANNELS)) {
    const url = new URL(channelUrl(channel));
    assert.equal(url.protocol, "https:");
    assert.equal(url.hostname, "www.youtube.com");
  }
});

/**
 * A channel id is only ever set from a source that stated it. A handle is the
 * honest fallback, so the one thing to rule out is a placeholder that looks
 * like an id.
 */
test("a channel id looks like a real one, and a handle like a real handle", () => {
  for (const channel of Object.values(CHANNELS)) {
    if (channel.youtubeChannelId) {
      assert.match(channel.youtubeChannelId, /^UC[A-Za-z0-9_-]{22}$/, `${channel.name} has a malformed channel id`);
    }
    assert.match(channel.handle, /^@[A-Za-z0-9._-]+$/, `${channel.name} has a malformed handle`);
  }
});

test("search queries are written for the channel, not copied from our unit names", () => {
  for (const topic of TOPICS) {
    const unit = UNITS.find(item => item.id === topic.unitId)!;
    assert.ok(topic.query.trim().length >= 10, `unit ${unit.id} has too thin a query to find anything`);
    // Our unit titles use ampersands and commas that no channel titles a video
    // with; a query equal to the title is a sign nobody thought about it.
    assert.notEqual(topic.query.toLowerCase(), unit.title.toLowerCase());
  }
});
