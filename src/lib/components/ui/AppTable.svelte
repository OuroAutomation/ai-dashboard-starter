<script lang="ts" generics="Row extends Record<string, unknown>">
	// Generic glass-panel data table. Column-driven: pass a `columns` array and
	// a `rows` array; each column declares an `id`, `label`, optional `tip`
	// tooltip, alignment, and an optional `format(value, row)` renderer.
	//
	// Usage:
	//   <AppTable
	//     columns={[
	//       { id: 'name', label: 'Name' },
	//       { id: 'count', label: 'Count', align: 'right', format: (v) => String(v) }
	//     ]}
	//     {rows}
	//     getKey={(r) => r.id}
	//     emptyLabel="Kayıt yok"
	//   />

	type Align = 'left' | 'right' | 'center';

	type Column<R> = {
		id: string;
		label: string;
		/** Tooltip text shown on header hover. */
		tip?: string;
		align?: Align;
		/** Custom cell renderer. Falls back to String(row[id]). */
		format?: (value: unknown, row: R) => string;
	};

	let {
		columns,
		rows,
		getKey,
		emptyLabel = 'Veri yok'
	}: {
		columns: Column<Row>[];
		rows: Row[];
		/** Stable row key. Defaults to array index when omitted. */
		getKey?: (row: Row, index: number) => string | number;
		emptyLabel?: string;
	} = $props();

	function cellText(col: Column<Row>, row: Row): string {
		const raw = row[col.id];
		if (col.format) return col.format(raw, row);
		if (raw == null) return '—';
		return String(raw);
	}

	function alignClass(align?: Align): string {
		if (align === 'right') return 'text-right';
		if (align === 'center') return 'text-center';
		return 'text-left';
	}
</script>

<div
	class="glass-panel relative overflow-hidden rounded-3xl"
	style="background: var(--surface-card); border: 1px solid var(--border-subtle);"
>
	<div
		class="pointer-events-none absolute -top-16 -right-16 h-48 w-48 rounded-full bg-[#6dddff]/5 blur-3xl"
	></div>
	<div class="relative z-10 overflow-x-auto">
		<table class="w-full text-sm">
			<thead>
				<tr style="border-bottom: 1px solid var(--border-subtle);">
					{#each columns as col (col.id)}
						<th
							class="group relative px-4 py-3 text-[10px] font-bold tracking-widest whitespace-nowrap uppercase select-none {alignClass(
								col.align
							)}"
							style="color: var(--text-label); border-right: 1px solid var(--border-subtle);"
						>
							{col.label}
							{#if col.tip}
								<span
									class="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 -translate-x-1/2 rounded-xl px-3 py-1.5 text-[10px] leading-snug font-medium whitespace-nowrap opacity-0 shadow-lg transition-opacity group-hover:opacity-100"
									style="background: var(--surface-popup); border: 1px solid var(--border-subtle); color: var(--text-muted); min-width: 180px; text-align: center; text-transform: none; letter-spacing: 0;"
								>
									{col.tip}
								</span>
							{/if}
						</th>
					{/each}
				</tr>
			</thead>

			<tbody>
				{#each rows as row, i (getKey ? getKey(row, i) : i)}
					<tr
						class="transition-colors hover:bg-white/[0.03]"
						style="border-bottom: 1px solid var(--border-subtle);"
					>
						{#each columns as col (col.id)}
							<td
								class="px-4 py-3 text-base-content {alignClass(col.align)}"
								style="border-right: 1px solid var(--border-subtle);"
							>
								{cellText(col, row)}
							</td>
						{/each}
					</tr>
				{/each}

				{#if rows.length === 0}
					<tr>
						<td
							colspan={columns.length}
							class="py-16 text-center text-xs font-medium"
							style="color: var(--text-label);"
						>
							{emptyLabel}
						</td>
					</tr>
				{/if}
			</tbody>
		</table>
	</div>
</div>
