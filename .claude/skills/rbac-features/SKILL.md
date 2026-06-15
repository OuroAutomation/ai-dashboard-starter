---
name: rbac-features
description: Marketing OS'un feature-bazlı RBAC sistemi. Yeni API endpoint, yeni sayfa, yeni feature eklerken MUTLAKA kullan. /api/ altında +server.ts açıyorsan, src/routes/(app)/ altında yeni klasör açıyorsan, src/lib/features.ts dokunuyorsan, user_features tablosuyla uğraşıyorsan, "feature eklemek istiyorum" / "bu sayfayı kim görür" / "bu endpoint'i yetkilendir" / "bu kullanıcıya yetki ver" gibi her isteği işlerken bu skill'i oku. Unutulursa sessiz güvenlik açığı oluşur: endpoint guard'sız kalır, sayfa deep-link edilebilir hale gelir.
---

# RBAC / Feature System — Marketing OS

## Neden var

Coarse `role` (admin/marketing/design) + fine `user_features` override karışımı. Admin bir kullanıcıya sayfa/modül bazında tek tek açıp kapatabilir. **Feature açıksa sayfayı tam kullanır — alt-action ayrımı yok.** Kasten basit.

## Temel Parçalar

| Parça                           | Yeri                          | Görevi                                                          |
| ------------------------------- | ----------------------------- | --------------------------------------------------------------- |
| `FEATURES` catalog              | `src/lib/features.ts`         | Tek resmi kaynak. Sidebar, admin UI, guard — hepsi buradan okur |
| `API_FEATURE_PREFIXES`          | `src/lib/features.ts`         | API path → feature slug mapping                                 |
| `user_features` tablo           | Supabase                      | Per-user override (opt-out: kayıt yok = AÇIK)                   |
| `feature_audit` tablo + trigger | Supabase                      | Her user_features yazımını otomatik loglar                      |
| `hooks.server.ts`               | `src/hooks.server.ts`         | Features'i request başına 1 kez yükler + `/api/*` guard'ı       |
| `+layout.server.ts` guards      | Her top-level feature klasörü | Page yüklemesini 403 ile keser                                  |
| Admin UI                        | `src/routes/(app)/admin/`     | User row expand → feature checkbox + save action                |

## Opt-out Modeli (KRİTİK — unutma)

- `user_features`'ta satır yok → feature **AÇIK**
- Satır `enabled=true` → açık (normalde yazılmaz, gereksiz)
- Satır `enabled=false` → admin explicit kapatmış
- Admin rolü (`role='admin'`) → resolver DB'ye bile gitmez, hepsi açık

**Sonuç:** Yeni user davet edildiğinde veya yeni feature eklendiğinde hiç kimseye dokunmaya gerek yok. Varsayılan "her şey açık".

## Yeni Feature Ekleme (3 adım)

### 1. Catalog'a ekle

```ts
// src/lib/features.ts
export type FeatureSlug =
  | 'dashboard'
  | 'creatives'
  // ...
  | 'yeni-feature';  // ← buraya ekle

export const FEATURES: readonly Feature[] = [
  // ...
  {
    slug: 'yeni-feature',
    label: 'Yeni Özellik',
    description: 'Ne yapar — admin UI'da görünür',
    href: '/yeni-feature',
    group: 'creative',  // core | creative | analytics | system
    icon: 'Sparkles'    // lucide-svelte icon adı
  }
];
```

### 2. Sidebar icon import'una ekle

```svelte
// src/lib/components/Sidebar.svelte
import {
  // ...
  Sparkles  // ← yeni icon
} from 'lucide-svelte';

const ICONS: Record<string, IconComponent> = {
  // ...
  Sparkles   // ← buraya da
};
```

### 3. Route guard ekle

Top-level klasör:

```ts
// src/routes/(app)/yeni-feature/+layout.server.ts
import type { LayoutServerLoad } from './$types';
import { requireFeature } from '$lib/features';

export const load: LayoutServerLoad = async ({ parent }) => {
	const { features } = await parent();
	requireFeature(features, 'yeni-feature');
	return {};
};
```

**Bitti.** Feature otomatik her user'da açık, sidebar'da görünür, guard'lı.

## Yeni API Endpoint Ekleme (1 adım — unutma!)

### `API_FEATURE_PREFIXES`'e ekle

```ts
// src/lib/features.ts
export const API_FEATURE_PREFIXES: ReadonlyArray<readonly [string, FeatureSlug]> = [
	['/api/creative-production', 'production'],
	// ...
	['/api/yeni-endpoint', 'yeni-feature'] // ← ekle
];
```

**Bitti.** hooks.server.ts her `/api/*` çağrısında prefix match'le guard'lar. **Prefix eklemezsen endpoint session-only, feature guard'sız kalır — sessiz güvenlik açığı!**

### Prefix eşleşme kuralı

1. `pathname === prefix` → match
2. `pathname.startsWith(prefix + '/')` → match (normal case)
3. Prefix `-` ile biterse (`/api/ua-`, `/api/funnel-`) → `pathname.startsWith(prefix)` match

Order önemli — daha spesifik prefix üstte: `/api/creative-production` önce, `/api/creatives` sonra.

### İstisna: Admin-only endpoints

`/api/admin/*` prefix'ini **EKLEME**. Bu endpoint'ler kendi `assertAdmin()` check'lerine sahip, role-bazlı. Feature flag ile gate'lenmiyorlar.

### İstisna: Public endpoints

`/api/cron/*` prefix'ini **EKLEME**. Cron CRON_SECRET ile korunuyor. Auth gerektirmiyor.

## Yeni Sayfa Ekleme (Mevcut Feature'ın Altına)

Mevcut feature'ın layout.server.ts'i zaten guard'lıyor — child sayfalara yeni dosya eklemek için extra iş yok.

```
/creatives/                    ← +layout.server.ts burada guard ediyor
├── +layout.server.ts           (requireFeature 'creatives')
├── +page.svelte
├── [uid]/                      ← child, otomatik guard'lı
│   └── +page.svelte
└── yeni-alt-sayfa/             ← yeni child, yine otomatik guard'lı
    └── +page.svelte
```

SvelteKit'te parent layout load 403 atarsa child de çalıştırılmaz.

## Feature Silme

```ts
// features.ts'ten slug'ı çıkar
```

`user_features` tablosundaki eski satırlar kalır ama resolver `isValidFeatureSlug` ile bilmediklerini ignore eder — zararı yok. Temizlemek istersen:

```sql
delete from user_features where feature_slug = 'eski-slug';
```

## Feature Slug Rename

Migration yaz — eski satırları yeni slug'a taşı:

```sql
update user_features set feature_slug = 'yeni-slug' where feature_slug = 'eski-slug';
```

Yoksa eski kapatma kayıtları silinmiş gibi davranır (resolver bilmeyen slug'ı yok sayar).

## Doğrulama / Test

### Manuel

1. Admin olarak login, test kullanıcısına feature'ı kapat
2. Test user'la login ol → sidebar'da link yok
3. URL'i elle gir → 403
4. DevTools console: `fetch('/api/X').then(r=>r.status)` → 403
5. Admin: `select * from feature_audit order by changed_at desc limit 5;` — son değişiklik görünür

### Type check

```bash
npx svelte-check --tsconfig ./tsconfig.json
```

`FeatureSlug` union'ında yoksa TypeScript seni durdurur — yeni feature eklemeyi unuttuğunda derleyici hatasıyla fark edersin.

## Yaygın Hatalar

| Hata                         | Sebep                                         | Çözüm                                                         |
| ---------------------------- | --------------------------------------------- | ------------------------------------------------------------- |
| Yeni endpoint herkese açık   | `API_FEATURE_PREFIXES`'e eklemedin            | Prefix ekle                                                   |
| Deep-link 200 dönüyor        | `+layout.server.ts` guard'ı yok               | Feature klasörüne layout ekle                                 |
| Admin UI'da yeni feature yok | `FEATURES` array'e eklemedin                  | Catalog'a ekle                                                |
| Sidebar'da icon çıkmıyor     | Sidebar ICONS map'inde yok veya import'ta yok | İkisine de ekle                                               |
| User override kaydedilmiyor  | `isValidFeatureSlug` false dönüyor            | `FeatureSlug` union'unda slug var mı kontrol et               |
| Audit dolmuyor               | Trigger siliniş/eksik                         | `drop trigger if exists user_features_audit` + yeniden create |

## Güvenlik Katmanları (çok kıymetli — hepsini koru)

```
Request → hooks.server.ts
         ├─ session check (auth)
         ├─ featureLoadHandle (locals.features)
         └─ apiFeatureGuardHandle (/api/* için)

Page Load → +layout.server.ts
            └─ requireFeature(features, slug)

DB Write → RLS policies
           ├─ cp_runs: user_id=auth.uid() OR is_admin()
           ├─ creative_artifacts: user_id=auth.uid() OR is_admin()
           └─ user_features: is_admin() (sadece admin değiştirir)
```

**Her katman ayrı görev yapıyor. Birini kaldırmadan önce üçünün birlikte savunduğu senaryoyu düşün.**

## Team-Visible Runs (Geçici Yama — bilinçli)

`cp_runs` + `creative_artifacts` SELECT policy'leri `to authenticated using (true)`. Yani auth'lu herkes her run'ı görür. Production feature flag'i sayfaya erişimi kısıtlıyor, DB kısıtlamıyor. **Team/product ownership modeli gelince düzeltilecek.**

Migration referansı: `20260420110000_team_visible_runs.sql`.
