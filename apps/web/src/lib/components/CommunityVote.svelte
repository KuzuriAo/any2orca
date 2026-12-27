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
  <aside
    class="community-vote"
    class:is-idle={variant === "idle"}
    aria-label="Snapmaker Innovation Fund community vote"
    data-testid="community-vote"
  >
    <div class="vote-body">
      <span class="vote-icon" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
        </svg>
      </span>
      <div class="vote-copy">
        <p class="vote-headline">
          {#if variant === "complete"}
            If any2orca or any2u1 helped, please consider voting in Snapmaker's Innovation Fund by January 3.
          {:else}
            If any2orca or any2u1 has helped you, please consider voting in Snapmaker's Innovation Fund by January 3.
          {/if}
        </p>
        <p class="vote-detail">
          A ballot needs 10 projects, and
          <a
            class="vote-link"
            href={VOTE_ANY2U1_URL}
            target="_blank"
            rel="noopener noreferrer"
          >any2u1</a>, the browser extension, is in the vote too.
        </p>
      </div>
    </div>
    <a
      class="vote-cta"
      href={VOTE_ANY2ORCA_URL}
      target="_blank"
      rel="noopener noreferrer"
    >
      <span>Vote for any2orca</span>
      <span aria-hidden="true">↗</span>
    </a>
  </aside>
{/if}

<style>
  .community-vote {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem 1rem;
    margin: 0.9rem 0 0;
    padding: 0.85rem 1.1rem;
    border-radius: var(--radius-md);
    background: var(--badge-accent-bg);
    border: 1.5px solid var(--accent-strong);
    box-shadow: 0 6px 20px -6px var(--accent-glow);
    color: var(--text-primary);
  }

  .vote-body {
    display: flex;
    align-items: flex-start;
    gap: 0.7rem;
    flex: 1 1 260px;
    min-width: 0;
  }

  .vote-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border-radius: var(--radius-sm);
    background: var(--bg-card);
    border: 1px solid var(--badge-accent-border);
    color: var(--accent-strong);
    flex-shrink: 0;
    margin-top: 0.05rem;
  }

  .vote-copy {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    min-width: 0;
  }

  .vote-headline {
    margin: 0;
    font-size: 0.875rem;
    font-weight: 700;
    line-height: 1.4;
    color: var(--text-primary);
  }

  .vote-detail {
    margin: 0;
    font-size: 0.8125rem;
    line-height: 1.45;
    color: var(--text-secondary);
  }

  .vote-link {
    color: var(--accent-strong);
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .vote-link:hover {
    color: var(--text-primary);
  }

  .vote-link:focus-visible {
    outline: 2px solid var(--accent-strong);
    outline-offset: 2px;
    border-radius: 2px;
  }

  .vote-cta {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.5rem 0.95rem;
    border-radius: var(--radius-btn);
    background: var(--btn-primary-bg);
    color: var(--text-on-accent);
    font-size: 0.85rem;
    font-weight: 700;
    line-height: 1.2;
    text-decoration: none;
    white-space: nowrap;
    flex-shrink: 0;
    box-shadow: 0 4px 12px -2px var(--btn-primary-glow);
    transition: background-color 0.15s ease, transform 0.15s ease;
  }

  .vote-cta:hover {
    background: var(--btn-primary-hover-bg);
    transform: translateY(-1px);
  }

  .vote-cta:focus-visible {
    outline: 2px solid var(--accent-strong);
    outline-offset: 2px;
  }

  @media (max-width: 540px) {
    .community-vote {
      padding: 0.8rem 0.9rem;
    }

    .vote-cta {
      width: 100%;
      justify-content: center;
    }
  }
</style>
