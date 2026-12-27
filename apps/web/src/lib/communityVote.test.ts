// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  VOTE_ANY2ORCA_URL,
  VOTE_ANY2U1_URL,
  VOTE_DEADLINE_UTC,
  showCommunityVote,
} from "./communityVote";

describe("showCommunityVote", () => {
  it("returns true one minute before the close on any2orca.com", () => {
    assert.equal(showCommunityVote("any2orca.com", VOTE_DEADLINE_UTC - 60_000), true);
  });

  it("returns false at the close and after it", () => {
    assert.equal(showCommunityVote("any2orca.com", VOTE_DEADLINE_UTC), false);
    assert.equal(showCommunityVote("any2orca.com", VOTE_DEADLINE_UTC + 60_000), false);
    assert.equal(showCommunityVote("any2orca.com", Date.UTC(2027, 0, 4, 0, 0)), false);
  });

  it("returns false for every other host name, even before the close", () => {
    const before = VOTE_DEADLINE_UTC - 60_000;
    assert.equal(showCommunityVote("localhost", before), false);
    assert.equal(showCommunityVote("www.any2orca.com", before), false);
    assert.equal(showCommunityVote("any2orca.com.example.org", before), false);
    assert.equal(showCommunityVote("", before), false);
  });

  it("exposes both voting gallery links", () => {
    assert.equal(
      VOTE_ANY2ORCA_URL,
      "https://app.easypromosapp.com/gallery/3055899/426629/809363294?lc=eng",
    );
    assert.equal(
      VOTE_ANY2U1_URL,
      "https://app.easypromosapp.com/gallery/3055899/426629/809940873?lc=eng",
    );
  });
});
