// The words of the handoff format before the rename, in Turkish. Plan files written then are still read; nothing writes these
// words. Each export is a regex alternation, old and new word together, so a reader takes either form. This is the only file
// with the old words: the plugin, its scripts and the tests take them from here.
export const HEAD = 'DEVİR|HANDOFF'
export const WHERE = 'Nerede|Where'
export const NEXT = 'Sıradaki|Next'
export const PITFALL = 'Tuzak|Pitfall'
export const QUESTION = 'Açık soru|Open question'
// a question field that says there is none
export const NO_ASK = 'yok|none'
export const GOAL = 'Hedef|Goal'
export const DECISION = 'Karar|Decision'
export const NOW = 'Şu an[^:]{0,40}|Now'
export const ORDER = 'Sıra|Sira|Order'
export const FINDINGS = 'findings|bulgular|kusurlar'
export const ARCHIVE = 'arsiv|archive'
// the word before a step's number in an answer's Next
export const STEP = 'adım|step'
export const RESUME = 'continue|resume|devam'
// the comment that carries a block at the end of an answer, and the script that writes one
export const TAG = 'devir|handoff'
// the months as a day names them, January first, "at the latest", and the word before a day
export const MONTHS = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık']
export const LATEST = 'en geç'
export const DAY_WORD = 'tarih|date'
// a step that goes live, in the old plans' language; the English words sit with their readers. It ends on a lookahead: \b is
// ASCII-only and never matches after ı
export const LIVE = 'canl[ıi](?:ya)?(?![a-zçğıöşü0-9_])'
// the same word where it only says that something is live
export const LIVE_NOW = 'canl[ıi](?!ya)'
// "carry it out" and "read or edit it", said after a document's name; the English words sit with their reader
export const DOC_RUN = 'uygula|çalıştır|yürüt|gerçekleştir|tamamla|yap'
export const DOC_READ = 'oku|incele|güncelle|düzelt|yaz|ekle|bak'
// field names as the writer turns them into the present ones
export const OLD_FIELDS = { Nerede: 'Where', Sıradaki: 'Next', Tuzak: 'Pitfall', 'Açık soru': 'Open question' }
// samples for the tests
export const OLD_BLOCK = (next, question = '-') =>
  ['## DEVİR 2026-10-30T10:00Z · x', 'Nerede: a', `Sıradaki: ${next}`, 'Tuzak: -', `Açık soru: ${question}`].join('\n')
export const OLD_NO_ASK = ['yok', 'yok.', 'yok (prod onayı sonra)', 'yok; yeni iş açılmadı.']
export const OLD_LINE = '<!-- devir .task/w.md Nerede: a  b Sıradaki: c, first ls Tuzak: - Açık soru: - -->'
export const OLD_ORDER = ['Sıra: P1.5, P1.4', '- Sıra: P1.5 then P1.4', '  > Sira P1.5 -> P1.4', '**Sıra**: P1.5, P1.4']
export const OLD_FINDINGS = ['### BULGULAR', '#### Kusurlar', '## Bulgular:']
export const OLD_ARCHIVE = 'devir-arsiv.md'
export const OLD_WRITER = 'devir-write.mjs'
export const OLD_GOAL = 'Hedef: all tests pass'
export const OLD_DECISION = 'Karar: tabs, not spaces'
export const OLD_NOW = 'Şu an buradayız: step 2.'
export const OLD_RESUME = 'devam et'
export const OLD_STEP = 'adım'
export const OLD_DOC_RUN = 'uygula'
export const OLD_DOC_RUNS = ["'yi uygula", ' dosyasını uygula', ' adımlarını uygula', "'deki adımları çalıştır", ' dosyasını oku ve uygula']
export const OLD_DOC_READS = ["'yi oku", ' dosyasını güncelle']
export const OLD_LIVE = ['canlı', 'canliya']
