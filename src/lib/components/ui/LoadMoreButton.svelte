<script lang="ts">
	// Shared "Daha fazla göster" button. Used by Winner Calendar and —
	// as other surfaces adopt PaginatedList — My Library and All Creatives
	// next. Keeps a single visual contract so all paginated lists feel
	// the same: chevron + label + optional chip + optional counter line.
	//
	// Usage:
	//   <LoadMoreButton
	//     hasMore={list.hasMore}
	//     isLoading={list.isLoading}
	//     onLoadMore={() => list.loadMore()}
	//     appendLabel="+4 hafta"
	//     totals={{ loaded: list.items.length, total: list.total ?? 0, unit: 'hafta' }}
	//   />

	import { ChevronDown, Loader } from 'lucide-svelte';

	let {
		hasMore,
		isLoading,
		onLoadMore,
		label = 'Daha fazla göster',
		loadingLabel = 'Yükleniyor…',
		appendLabel,
		totals
	}: {
		hasMore: boolean;
		isLoading: boolean;
		onLoadMore: () => void;
		/** Primary button text. Defaults to Turkish "Daha fazla göster". */
		label?: string;
		/** Text shown while fetching. Defaults to "Yükleniyor…". */
		loadingLabel?: string;
		/** Small chip next to the label, e.g. "+4 hafta" or "+30 creative". */
		appendLabel?: string;
		/** Optional "N / M unit yüklü" counter rendered below the button. */
		totals?: { loaded: number; total: number; unit: string };
	} = $props();
</script>

{#if hasMore}
	<div class="flex flex-col items-center gap-2 pt-4">
		<button
			type="button"
			onclick={onLoadMore}
			disabled={isLoading}
			class="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold transition-all hover:-translate-y-0.5 disabled:translate-y-0 disabled:opacity-50"
			style="background: var(--surface-card); color: var(--text-base-content); border: 1px solid var(--border-subtle); box-shadow: 0 4px 12px -4px rgba(0,0,0,0.15);"
		>
			{#if isLoading}
				<Loader size={13} class="animate-spin" />
				{loadingLabel}
			{:else}
				<ChevronDown size={13} />
				{label}
				{#if appendLabel}
					<span
						class="rounded-full px-1.5 py-0.5 text-[9px]"
						style="background: var(--accent-pink-bg); color: var(--accent-pink-text);"
					>
						{appendLabel}
					</span>
				{/if}
			{/if}
		</button>
		{#if totals}
			<p class="text-[10px]" style="color: var(--text-muted);">
				{totals.loaded} / {totals.total}
				{totals.unit} yüklü
			</p>
		{/if}
	</div>
{/if}
