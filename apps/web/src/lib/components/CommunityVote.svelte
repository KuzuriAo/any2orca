<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import {
    VOTE_ANY2ORCA_URL,
    VOTE_ANY2U1_URL,
    showCommunityVote,
  } from "../communityVote";

  let {
    variant = "idle",
  }: {
    variant?: "idle" | "complete";
  } = $props();

  const visible =
    typeof window !== "undefined" && showCommunityVote(window.location.hostname, Date.now());
</script>

{#if visible}
  <p class="community-vote" class:is-idle={variant === "idle"} data-testid="community-vote">
    {#if variant === "complete"}
      If any2orca helped, vote for it in Snapmaker's Innovation Fund by January 3.
    {:else}
      any2orca is in Snapmaker's Innovation Fund vote until January 3.
    {/if}
    <a
      class="vote-link vote-link-primary"
      href={VOTE_ANY2ORCA_URL}
      target="_blank"
      rel="noopener noreferrer"
    >Vote for any2orca <span aria-hidden="true">↗</span></a>
    A ballot needs 10 projects, and
    <a
      class="vote-link"
      href={VOTE_ANY2U1_URL}
      target="_blank"
      rel="noopener noreferrer"
    >any2u1</a>, the browser extension, is in the vote too.
  </p>
{/if}

<style>
  .community-vote {
    margin: 0.55rem 0 0;
    padding: 0 0.25rem;
    font-size: 0.8125rem;
    line-height: 1.5;
    color: var(--text-secondary);
  }

  .community-vote.is-idle {
    text-align: center;
  }

  .vote-link {
    color: var(--accent-strong);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .vote-link-primary {
    font-weight: 700;
  }

  .vote-link:hover {
    color: var(--text-primary);
  }

  .vote-link:focus-visible {
    outline: 2px solid var(--accent-strong);
    outline-offset: 2px;
    border-radius: 2px;
  }
</style>
