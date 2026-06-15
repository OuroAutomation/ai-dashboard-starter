# Serialization Deep Dive

## Neden Önemli?

Workflow SDK her step'i ayrı bir serverless function olarak çalıştırır. Step'e giren parametreler ve dönen değerler JSON olarak serialize/deserialize edilir. Bu yüzden:

1. Step parametreleri JSON-serializable olmalı
2. Step return değerleri JSON-serializable olmalı
3. Step'ler arası veri akışı sadece serialize edilebilir tiplerle olur

## Tip Uyumluluk Tablosu

| Tip            | Serialize | Parametre | Return | Notlar                         |
| -------------- | --------- | --------- | ------ | ------------------------------ |
| string         | ✅        | ✅        | ✅     |                                |
| number         | ✅        | ✅        | ✅     | NaN, Infinity → null           |
| boolean        | ✅        | ✅        | ✅     |                                |
| null           | ✅        | ✅        | ✅     |                                |
| undefined      | ⚠️        | ❌        | ❌     | JSON'da yok, siliniyor         |
| Plain Object   | ✅        | ✅        | ✅     | Nested OK                      |
| Array          | ✅        | ✅        | ✅     |                                |
| Date           | ✅        | ✅        | ✅     | ISO string'e dönüşür           |
| RegExp         | ❌        | ❌        | ❌     |                                |
| Map            | ❌        | ❌        | ❌     | Object.fromEntries() ile çevir |
| Set            | ❌        | ❌        | ❌     | [...set] ile çevir             |
| Class Instance | ❌        | ❌        | ❌     | Plain object'e spread et       |
| Function       | ❌        | ❌        | ❌     |                                |
| SupabaseClient | ❌        | ❌        | ❌     | Step içinde oluştur            |
| ReadableStream | ✅        | ✅        | ✅     | Özel workflow desteği          |
| Buffer         | ❌        | ❌        | ❌     | base64 string olarak geçir     |
| Error          | ⚠️        | ❌        | ❌     | message/stack kaybolur         |

## Yaygın Hatalar ve Çözümleri

### Hata: SupabaseClient Geçirme

```typescript
// ❌ ÇALIŞMAZ
const supabase = createClient(url, key);
await myStep(supabase); // SerializationError!

// ✅ ÇÖZÜM
await myStep(url, key); // Primitives geç
// Step içinde: const supabase = createClient(url, key);
```

### Hata: Class Instance Return

```typescript
// ❌ ÇALIŞMAZ
async function getUser() {
	'use step';
	return new User({ name: 'test' }); // Class instance!
}

// ✅ ÇÖZÜM
async function getUser() {
	'use step';
	const user = new User({ name: 'test' });
	return { name: user.name, id: user.id }; // Plain object
}
```

### Hata: Map/Set Kullanma

```typescript
// ❌ ÇALIŞMAZ
async function aggregate() {
	'use step';
	const counts = new Map();
	// ... doldur
	return counts; // Map serialize edilemez!
}

// ✅ ÇÖZÜM
async function aggregate() {
	'use step';
	const counts: Record<string, number> = {};
	// ... doldur
	return counts; // Plain object OK
}
```

## Büyük Veri Geçirme

Step'ler arası veri miktarı makul olmalı. Çok büyük veriler için:

- Veriyi DB'ye yaz, step'e sadece ID geçir
- Veriyi storage'a yükle, URL geçir
- Chunk'lara böl, batch pattern kullan
