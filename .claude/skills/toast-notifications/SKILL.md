---
name: toast-notifications
description: Marketing OS UI bildirim altyapısı — svelte-sonner üzeri global toast wrapper + Promise-based ConfirmModal/PromptModal. Kullanıcıya success/error/warning feedback, silme/güncelleme onayı, text/numeric input modal, retry button helper. Yeni button onclick handler, async fetch, form submit, silme operasyonu, validation feedback eklerken MUTLAKA kullan. window.alert/confirm/prompt YASAK — hepsi bu skill'in API'siyle değiştirildi. Tetikleyici keywords/syntax: `alert(`, `confirm(`, `prompt(`, `setTimeout.*toast`, `let toastMsg`, kullanıcıya bildirim/onay göstermek istediğin her durum.
---

# Toast Notifications + Dialogs — Marketing OS

## Neden var

Native `window.alert/confirm/prompt` browser dialog'ları UX'i bozar ("localhost says…"). Custom DaisyUI `.toast` blok blok yazılırsa tutarsızlık olur (z-index çakışması, farklı timeout'lar, tek slot). Bu skill **tek wrapper API**'yi anlatır.

## Mimari

| Katman     | Yer                                                                                                        |
| ---------- | ---------------------------------------------------------------------------------------------------------- |
| Sunucu     | `svelte-sonner` Toaster mount → `src/routes/+layout.svelte` (tüm app + login)                              |
| Wrapper    | `$lib/utils/toast.ts` — public API tek nokta                                                               |
| Dialog'lar | `$lib/components/ui/ConfirmModal.svelte` + `PromptModal.svelte` (mount: `src/routes/(app)/+layout.svelte`) |

**Doğrudan `svelte-sonner` import ETME** — wrapper Türkçe defaults + Marketing OS pattern'lerini garantiler.

## Toast API

```ts
import { toast } from '$lib/utils/toast';

toast.success('Kaydedildi');                        // yeşil, 3sn
toast.error('Silinemedi', { retry: handleDelete }); // kırmızı, 6sn, "Tekrar dene" button
toast.warning('Maksimum 100 dosya');                // sarı, 4sn
toast.info('Yakında');                              // mavi, 4sn
toast.loading('Yükleniyor…');                       // sonsuz, manuel dismiss
toast.dismiss(id?);                                 // belirli toast veya tümü

// Async helper — loading→success/error swap tek satır
await toast.promise(
  fetch('/api/x', { method: 'DELETE' }),
  { loading: 'Siliniyor…', success: 'Silindi', error: 'Silinemedi' }
);

// Catch içinde tek satır — Error.message / string / { message } shape destekler
toast.fromError(err, 'İşlem başarısız');
```

### `opts.silent` — error-monitoring opt-out

`toast.error` ve `toast.warning` **otomatik error-monitor**'a düşer (Slack alert tetikleyebilir). Validation/quota uyarıları gibi spam yapanlar için:

```ts
toast.error('Email geçersiz', { silent: true }); // UI gösterir, error_logs'a YAZMAZ
toast.warning('Quota aşıldı', { silent: true });
```

`silent` kullan: kullanıcı input hatası, validation, transient quota uyarıları.
`silent` KULLANMA: gerçek bug, server fail, network drop.

## Dialog API — Native confirm/prompt YASAK

### Confirm

```ts
import { askConfirm } from '$lib/components/ui/ConfirmModal.svelte';

async function deleteThing() {
	const ok = await askConfirm({
		title: 'Sil?',
		body: '"X" silinecek. Geri alınamaz.',
		confirmLabel: 'Sil',
		cancelLabel: 'İptal', // varsayılan
		danger: true // kırmızı confirm button
	});
	if (!ok) return;
	// ... delete logic
}
```

### Prompt

```ts
import { askPrompt } from '$lib/components/ui/PromptModal.svelte';

const name = await askPrompt({
	title: 'Template adı',
	placeholder: 'Örn. Default UA Test',
	confirmLabel: 'Devam',
	minLength: 3 // inline validation
});
if (!name) return; // user cancelled (null)

// Multiline (textarea)
const reason = await askPrompt({
	title: 'Değişiklik nedeni',
	body: 'En az 10 karakter — audit kaydına yazılacak.',
	multiline: true,
	minLength: 10
});

// Numeric
const count = await askPrompt({
	title: 'Adet',
	numeric: true,
	min: 1,
	max: 100,
	step: 1
});
```

### Mount

Dialog component'leri **zaten** `(app)/+layout.svelte`'te tek mount. Sayfada `<ConfirmModal />` veya `<PromptModal />` EKLEMEK YASAK — module-scope singleton'a 2x subscribe = duplicate render bug.

## Standart Pattern'ler

### Save handler

```ts
async function handleSave() {
	try {
		const res = await fetch('/api/x', { method: 'POST', body });
		if (!res.ok) throw new Error('Save failed');
		toast.success('Kaydedildi');
		await invalidateAll();
	} catch (e) {
		toast.error('Kaydedilemedi', { retry: handleSave });
	}
}
```

### Delete + Confirm

```ts
async function handleDelete(id: string, label: string) {
	const ok = await askConfirm({
		title: 'Sil?',
		body: `"${label}" silinecek. Geri alınamaz.`,
		confirmLabel: 'Sil',
		danger: true
	});
	if (!ok) return;
	try {
		const res = await fetch(`/api/x/${id}`, { method: 'DELETE' });
		if (!res.ok) throw new Error('Delete failed');
		toast.success('Silindi');
		await invalidateAll();
	} catch (e) {
		toast.fromError(e, 'Silinemedi');
	}
}
```

### Validation hatası

```ts
if (!email.match(EMAIL_REGEX)) {
	toast.warning('Email geçersiz', { silent: true });
	return;
}
```

### Async promise tek satır

```ts
await toast.promise(fetch('/api/x', { method: 'POST', body }), {
	loading: 'Kaydediliyor…',
	success: 'Kaydedildi',
	error: (err) => `Kaydedilemedi: ${(err as Error).message}`
});
```

## Sık Yapılan Hatalar

| Hata                                              | Doğrusu                                              |
| ------------------------------------------------- | ---------------------------------------------------- |
| `window.alert('...')`                             | `toast.error('...')` veya `toast.warning('...')`     |
| `confirm('...')`                                  | `await askConfirm({ title, body, danger })`          |
| `prompt('...')`                                   | `await askPrompt({ title, placeholder, minLength })` |
| `let toastMsg = $state(''); setTimeout(...)`      | `toast.success/error/...`                            |
| `import { toast as sonner } from 'svelte-sonner'` | `import { toast } from '$lib/utils/toast'`           |
| Sayfaya `<ConfirmModal />` mount eklemek          | Layout'ta zaten var — eklenmez                       |
| Her hata için `{ silent: true }`                  | Sadece validation/kullanıcı input için silent        |

## Setup gerekli mi?

**Yeni sayfa/component için HİÇBİR setup gerek yok.** Toaster + dialog mount'ları root layout'larda. Sadece import et + kullan.

## Bağlantılı skill

- **`error-monitoring`** — `toast.error/warning` otomatik error_logs'a düşer. Slack/GH issue ile entegrasyon o skill'de.
