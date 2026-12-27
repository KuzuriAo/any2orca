// SPDX-License-Identifier: AGPL-3.0-or-later

export const VOTE_HOST = "any2orca.com";
export const VOTE_DEADLINE_UTC = Date.UTC(2027, 0, 3, 23, 59);
export const VOTE_ANY2ORCA_URL =
  "https://app.easypromosapp.com/gallery/3055899/426629/809363294?lc=eng";
export const VOTE_ANY2U1_URL =
  "https://app.easypromosapp.com/gallery/3055899/426629/809940873?lc=eng";

export function showCommunityVote(hostname: string, now: number = Date.now()): boolean {
  return hostname === VOTE_HOST && now < VOTE_DEADLINE_UTC;
}
